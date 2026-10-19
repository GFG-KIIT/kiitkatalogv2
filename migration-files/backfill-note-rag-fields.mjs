// ============================================================
// Note RAG Field Backfill Migration Script
// ============================================================
// Run with: node migration-files/backfill-note-rag-fields.mjs [--dry-run]
//
// Prerequisites:
//   1. The Note Mongoose schema must already have the rag_* and
//      file_size_bytes fields added (models/notes.model.ts) before
//      running this — this script only backfills existing documents
//      in MongoDB, it does not touch the schema.
//   2. Direct MongoDB credentials configured in .env.local.
//
// What it does:
//   - Finds every Note document missing rag_processing_status and sets
//     the FULL default set on it explicitly (not just the status field —
//     a missing rag_attempts would silently fail to match the pipeline's
//     { $lt: cap } claim-query filter later):
//       rag_processing_status : 'unmarked'
//       rag_attempts          : 0
//       rag_last_error        : ''
//       rag_claimed_at        : null
//       rag_claimed_by        : ''
//       rag_processed_at      : null
//       rag_marked_by         : null
//       rag_marked_at         : null
//
// Scope:
//   - Status fields ONLY. This script makes zero network calls to R2 and
//     does not touch file_size_bytes — that's a separate migration.
//   - Backfills ALL notes missing the field, regardless of their existing
//     `status` (pending/approved/rejected) or `is_active` value. Rejected
//     and inactive notes are excluded from the RAG pipeline at the API
//     layer, not here — this script just reports their counts so you can
//     see the breakdown before deciding anything.
//
// Flags:
//   --dry-run   Report exactly what would change. Writes nothing.
//
// After this migration:
//   1. Confirm no documents still lack rag_processing_status (Step 2
//      count should read 0 on a re-run).
// ============================================================

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// ── Config ──────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });

const MONGODB_URI = process.env.MONGODB_URI || process.env.DATABASE_URL || 'mongodb://localhost:27017/kiitkatalog';

const isDryRun = process.argv.slice(2).includes('--dry-run');

// The full default set applied to every backfilled document.
// Kept as one object so "set all of them" can't drift out of sync.
const RAG_DEFAULTS = {
  rag_processing_status: 'unmarked',
  rag_attempts: 0,
  rag_last_error: '',
  rag_claimed_at: null,
  rag_claimed_by: '',
  rag_processed_at: null,
  rag_marked_by: null,
  rag_marked_at: null,
};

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
  console.log(`\n📦 Note RAG Field Backfill${isDryRun ? '  [DRY RUN — no writes]' : ''}\n`);

  // ── Connect ───────────────────────────────────────────────────────────────
  log.section('Step 1: Connecting to MongoDB');
  await mongoose.connect(MONGODB_URI);
  log.ok('Connected');

  const db = mongoose.connection.db;
  const notes = db.collection('notes');

  // ── Find affected documents ──────────────────────────────────────────────
  log.section('Step 2: Finding Note documents missing rag_processing_status');

  const filter = { rag_processing_status: { $exists: false } };

  const totalCount = await notes.countDocuments({});
  const missingCount = await notes.countDocuments(filter);
  const alreadyHasCount = totalCount - missingCount;

  log.info(`${totalCount} total note(s)`);
  log.info(`${alreadyHasCount} already have rag_processing_status`);
  log.info(`${missingCount} missing rag_processing_status`);

  // ── Breakdown by existing status / is_active (informational only) ───────
  log.section('Step 3: Breakdown of affected notes by status / is_active');

  const breakdown = await notes
    .aggregate([
      { $match: filter },
      {
        $group: {
          _id: { status: '$status', is_active: '$is_active' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.status': 1, '_id.is_active': 1 } },
    ])
    .toArray();

  if (breakdown.length === 0) {
    log.info('(nothing to break down — no affected notes)');
  } else {
    for (const row of breakdown) {
      const status = row._id.status ?? '(no status field)';
      const isActive = row._id.is_active ?? '(no is_active field)';
      log.info(`status=${status}, is_active=${isActive} → ${row.count} note(s)`);
    }
  }

  if (missingCount === 0) {
    log.warn('Nothing to migrate.');
    await mongoose.disconnect();
    console.log('\n  ✅  Nothing to do. Exiting.\n');
    return;
  }

  // ── Apply (or preview) the backfill ──────────────────────────────────────
  log.section(`Step 4: ${isDryRun ? 'Previewing' : 'Applying'} backfill`);

  if (isDryRun) {
    log.info(`Would set the following on all ${missingCount} matched document(s):`);
    for (const [key, value] of Object.entries(RAG_DEFAULTS)) {
      log.info(`  ${key} = ${JSON.stringify(value)}`);
    }
    log.warn('Dry run — no documents were modified.');
  } else {
    const result = await notes.updateMany(filter, { $set: RAG_DEFAULTS });
    log.ok(`Matched ${result.matchedCount}, modified ${result.modifiedCount}`);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  log.section('Migration Complete');
  console.log(`  Total notes           : ${totalCount}`);
  console.log(`  Already had the field  : ${alreadyHasCount}`);
  console.log(`  ${isDryRun ? 'Would update' : 'Updated'}           : ${missingCount}`);
  console.log('');

  await mongoose.disconnect();
  console.log(`\n  ✅  ${isDryRun ? 'Dry run' : 'Migration script'} finished.\n`);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
