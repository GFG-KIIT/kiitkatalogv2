// ============================================================
// Note file_size_bytes Backfill Migration Script
// ============================================================
// Run with: node migration-files/backfill-note-file-size.mjs [--dry-run]
//
// Prerequisites:
//   1. Note.file_size_bytes must already exist on the schema
//      (models/notes.model.ts) — this script only backfills documents,
//      it does not touch the schema.
//   2. Direct MongoDB credentials AND R2 credentials (R2_ACCOUNT_ID,
//      R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) configured
//      in .env.local.
//
// Unlike backfill-note-rag-fields.mjs, this script IS network-bound (one
// R2 HeadObjectCommand per note), so it has different properties:
//   - Sequential, rate-limited, one object at a time, with a delay between
//     requests — mirrors the deliberately sequential upload flow in
//     UploadModal.tsx ("avoids hammering R2 with concurrent requests").
//   - Writes each result immediately as it's fetched — never batches
//     updates to flush at the end. Combined with the file_size_bytes ===
//     null filter, this makes the script resumable: a crash or Ctrl-C
//     mid-run loses no progress, just re-run and it picks up where it
//     left off.
//   - Per-object failures (404, timeout, access denied, ...) are caught,
//     logged with the note _id and r2StorageKey, counted, and skipped —
//     one bad object never aborts the run. Failed notes stay at
//     file_size_bytes = null and are retried automatically on the next run.
//
// Legacy scope note:
//   Some notes are legacy Google Drive records with r2StorageKey === ''
//   and no corresponding R2 object to HEAD. These are detected up front,
//   counted separately as "skipped-legacy", and left at
//   file_size_bytes = null permanently — never set to 0, since 0 would
//   mean "known empty file" rather than "unknown".
//
// Flags:
//   --dry-run   Makes ZERO R2 calls. Reports eligible / legacy /
//               already-populated counts only. Writes nothing.
// ============================================================

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { S3Client, HeadObjectCommand } from '@aws-sdk/client-s3';

// ── Config ──────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.DATABASE_URL || 'mongodb://localhost:27017/kiitkatalog';

const isDryRun = process.argv.slice(2).includes('--dry-run');

const PROGRESS_EVERY = 25; // log a progress line every N notes processed
const DELAY_MS = 150;      // delay between sequential R2 HEAD calls

// R2 client config mirrors lib/r2.ts. This script runs standalone via plain
// `node` (like every other migration-files/*.mjs script) and can't import
// that TS module directly, so the client setup is duplicated here — keep
// the two in sync if R2 config ever changes.
const r2AccountId = process.env.R2_ACCOUNT_ID;
const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID;
const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const r2Bucket = process.env.R2_BUCKET_NAME;

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: r2AccessKeyId || '',
    secretAccessKey: r2SecretAccessKey || '',
  },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Logging ─────────────────────────────────────────────────────────────────

const log = {
  info:    (msg) => console.log(`  ℹ  ${msg}`),
  ok:      (msg) => console.log(`  ✓  ${msg}`),
  warn:    (msg) => console.log(`  ⚠  ${msg}`),
  error:   (msg) => console.log(`  ✗  ${msg}`),
  section: (msg) => console.log(`\n${'─'.repeat(60)}\n  ${msg}\n${'─'.repeat(60)}`),
};

// ── Main ────────────────────────────────────────────────────────────────────

async function migrate() {
  console.log(`\n📦 Note file_size_bytes Backfill${isDryRun ? '  [DRY RUN — zero R2 calls, no writes]' : ''}\n`);

  if (!isDryRun && (!r2AccountId || !r2AccessKeyId || !r2SecretAccessKey || !r2Bucket)) {
    log.error('R2 credentials/bucket are not fully configured — aborting before any writes.');
    process.exit(1);
  }

  // ── Connect ───────────────────────────────────────────────────────────────
  log.section('Step 1: Connecting to MongoDB');
  await mongoose.connect(MONGODB_URI);
  log.ok('Connected');

  const db = mongoose.connection.db;
  const notes = db.collection('notes');

  // ── Classify documents ───────────────────────────────────────────────────
  log.section('Step 2: Classifying Note documents');

  const totalCount = await notes.countDocuments({});
  const alreadyPopulatedCount = await notes.countDocuments({ file_size_bytes: { $ne: null } });
  const legacyCount = await notes.countDocuments({ file_size_bytes: null, r2StorageKey: '' });
  const eligibleCount = await notes.countDocuments({ file_size_bytes: null, r2StorageKey: { $ne: '' } });

  log.info(`${totalCount} total note(s)`);
  log.info(`${alreadyPopulatedCount} already have file_size_bytes populated`);
  log.info(`${legacyCount} legacy Drive note(s) (r2StorageKey === '') — will stay null, no HEAD call`);
  log.info(`${eligibleCount} eligible for an R2 HEAD lookup`);

  if (isDryRun) {
    log.warn('Dry run — zero R2 calls made, no documents were modified.');
    await mongoose.disconnect();
    console.log('\n  ✅  Dry run finished.\n');
    return;
  }

  if (eligibleCount === 0) {
    log.warn('Nothing eligible to migrate.');
    if (legacyCount > 0) {
      log.info(`(${legacyCount} legacy note(s) remain at file_size_bytes = null by design)`);
    }
    await mongoose.disconnect();
    console.log('\n  ✅  Nothing to do. Exiting.\n');
    return;
  }

  // ── Process eligible notes sequentially ──────────────────────────────────
  log.section(`Step 3: Fetching sizes from R2 (sequential, ${DELAY_MS}ms delay between requests)`);

  const cursor = notes.find(
    { file_size_bytes: null, r2StorageKey: { $ne: '' } },
    { projection: { _id: 1, r2StorageKey: 1 } }
  );

  let processed = 0;
  let populated = 0;
  let failed = 0;
  const failures = [];

  while (await cursor.hasNext()) {
    const note = await cursor.next();
    processed++;

    try {
      const command = new HeadObjectCommand({ Bucket: r2Bucket, Key: note.r2StorageKey });
      const result = await r2Client.send(command);
      const size = result.ContentLength ?? null;

      if (size === null) {
        log.warn(`No ContentLength reported for note ${note._id} (key: ${note.r2StorageKey}) — left null`);
      } else {
        // Write immediately, one at a time — never batched.
        await notes.updateOne({ _id: note._id }, { $set: { file_size_bytes: size } });
        populated++;
      }
    } catch (err) {
      failed++;
      failures.push({ noteId: note._id.toString(), key: note.r2StorageKey, error: err.message });
      log.error(`Failed for note ${note._id} (key: ${note.r2StorageKey}): ${err.message}`);
      // file_size_bytes stays null — picked up again automatically on next run.
    }

    if (processed % PROGRESS_EVERY === 0) {
      log.info(`...${processed}/${eligibleCount} processed (${populated} populated, ${failed} failed)`);
    }

    await sleep(DELAY_MS);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  log.section('Migration Complete');
  console.log(`  Total notes             : ${totalCount}`);
  console.log(`  Already populated       : ${alreadyPopulatedCount}`);
  console.log(`  Populated this run      : ${populated}`);
  console.log(`  Skipped (legacy Drive)  : ${legacyCount}`);
  console.log(`  Failed                  : ${failed}`);
  if (failures.length > 0) {
    console.log('\n  Failed notes (id, key, error):');
    for (const f of failures) {
      console.log(`    - ${f.noteId}  ${f.key}  ${f.error}`);
    }
    console.log('\n  ⚠  Re-run the script to retry failed notes — file_size_bytes is still null for them.');
  }
  console.log('');

  await mongoose.disconnect();
  console.log('\n  ✅  Migration script finished.\n');
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
