import { NextRequest } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note } from '@/models';
import { isValidObjectId } from '@/lib/api-utils';
import { RAG_LEASE_STALE_MS } from '@/lib/rag-constants';
import { ragOk, ragError, resolveTargetNoteIds } from '../../_shared';

// ── Per-document result shape ────────────────────────────────────────────────

interface UnmarkResult {
  noteId: string;
  from: string | null;
  to: string | null;
  ok: boolean;
  reason: string | null;
}

// ============================================================
// PATCH /api/admin/rag/notes/unmark
// 'pending' -> 'unmarked'.
//
// Body: exactly one of { noteIds: string[] } or { notesSetId: string }
// (same resolution as PATCH /api/admin/rag/notes).
//
// Only permitted when the note is NOT currently leased — rag_claimed_at
// is null, or older than RAG_LEASE_STALE_MS (stale). A note with an
// active lease is presumed to have a worker in flight on it right now;
// unmarking it out from under that worker is rejected, not overridden.
//
// Atomic conditional update: the filter requires
// rag_processing_status: 'pending' AND (no lease OR a stale lease) —
// never read-then-write. A failed update triggers a diagnostic-only
// follow-up read to explain why, which never gates the mutation.
//
// Only rag_processing_status is touched. rag_claimed_at/by,
// rag_attempts, rag_last_error, rag_marked_by/at are left as-is —
// not part of what was asked for this transition.
// ============================================================

export async function PATCH(request: NextRequest) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const body = await request.json().catch(() => ({}));
    const resolved = await resolveTargetNoteIds(body);
    if ('error' in resolved) return resolved.error;
    const { ids } = resolved;

    const staleCutoff = new Date(Date.now() - RAG_LEASE_STALE_MS);

    const results: UnmarkResult[] = [];
    let unmarked = 0;
    let rejected = 0;
    let totalBytes = 0;

    for (const noteId of ids) {
      if (!isValidObjectId(noteId)) {
        results.push({ noteId, from: null, to: null, ok: false, reason: 'invalid note id' });
        rejected++;
        continue;
      }

      const updated = await Note.findOneAndUpdate(
        {
          _id: noteId,
          rag_processing_status: 'pending',
          $or: [{ rag_claimed_at: null }, { rag_claimed_at: { $lt: staleCutoff } }],
        },
        { $set: { rag_processing_status: 'unmarked' } },
        { new: false }
      )
        .select('rag_processing_status file_size_bytes')
        .lean();

      if (updated) {
        results.push({ noteId, from: 'pending', to: 'unmarked', ok: true, reason: null });
        unmarked++;
        totalBytes += updated.file_size_bytes ?? 0;
        continue;
      }

      const current = await Note.findById(noteId)
        .select('rag_processing_status rag_claimed_at')
        .lean();

      if (!current) {
        results.push({ noteId, from: null, to: null, ok: false, reason: 'note not found' });
      } else if (current.rag_processing_status !== 'pending') {
        results.push({
          noteId,
          from: current.rag_processing_status,
          to: null,
          ok: false,
          reason: `note is not pending (currently '${current.rag_processing_status}')`,
        });
      } else {
        results.push({
          noteId,
          from: 'pending',
          to: null,
          ok: false,
          reason: `note is currently leased (claimed_at=${current.rag_claimed_at?.toISOString()}, not yet stale)`,
        });
      }
      rejected++;
    }

    return ragOk({ results, summary: { unmarked, rejected, totalBytes } });
  } catch (error: any) {
    console.error('Error unmarking RAG notes:', error);
    return ragError('Failed to unmark notes', 500);
  }
}
