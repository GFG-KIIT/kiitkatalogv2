import { NextRequest } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note } from '@/models';
import { isValidObjectId } from '@/lib/api-utils';
import { RAG_RETRY_CAP } from '@/lib/rag-constants';
import { ragOk, ragError, resolveTargetNoteIds } from '../../_shared';

// ── Per-document result shape ────────────────────────────────────────────────
// from/to represent rag_attempts here, not rag_processing_status —
// this endpoint never changes status (stays 'pending' throughout).

interface ResetResult {
  noteId: string;
  from: number | null;
  to: number | null;
  ok: boolean;
  reason: string | null;
}

// ============================================================
// PATCH /api/admin/rag/notes/reset
// For notes stuck at the retry cap: resets rag_attempts to 0 and
// clears rag_last_error, leaving rag_processing_status = 'pending'
// so the note re-enters the pipeline's claim query.
//
// Body: exactly one of { noteIds: string[] } or { notesSetId: string }
// (same resolution as the other RAG mutation routes).
//
// "Stuck at the retry cap" is derived, not stored: eligible notes
// are rag_processing_status === 'pending' AND
// rag_attempts >= RAG_RETRY_CAP. Enforced via an atomic conditional
// findOneAndUpdate — never read-then-write. A failed update triggers
// a diagnostic-only follow-up read to explain why, which never gates
// the mutation.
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

    const results: ResetResult[] = [];
    let reset = 0;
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
          rag_attempts: { $gte: RAG_RETRY_CAP },
        },
        { $set: { rag_attempts: 0, rag_last_error: '' } },
        { new: false }
      )
        .select('rag_attempts file_size_bytes')
        .lean();

      if (updated) {
        results.push({ noteId, from: updated.rag_attempts, to: 0, ok: true, reason: null });
        reset++;
        totalBytes += updated.file_size_bytes ?? 0;
        continue;
      }

      const current = await Note.findById(noteId)
        .select('rag_processing_status rag_attempts')
        .lean();

      if (!current) {
        results.push({ noteId, from: null, to: null, ok: false, reason: 'note not found' });
      } else if (current.rag_processing_status !== 'pending') {
        results.push({
          noteId,
          from: current.rag_attempts,
          to: null,
          ok: false,
          reason: `note is not pending (currently '${current.rag_processing_status}')`,
        });
      } else {
        results.push({
          noteId,
          from: current.rag_attempts,
          to: null,
          ok: false,
          reason: `note has not reached the retry cap (attempts=${current.rag_attempts}, cap=${RAG_RETRY_CAP})`,
        });
      }
      rejected++;
    }

    return ragOk({ results, summary: { reset, rejected, totalBytes } });
  } catch (error: any) {
    console.error('Error resetting RAG notes:', error);
    return ragError('Failed to reset notes', 500);
  }
}
