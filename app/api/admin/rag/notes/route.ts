import { NextRequest } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note } from '@/models';
import { isValidObjectId } from '@/lib/api-utils';
import { Types } from 'mongoose';
import { ragOk, ragError, resolveTargetNoteIds } from '../_shared';

// ── Per-document result shape ────────────────────────────────────────────────

interface MarkResult {
  noteId: string;
  from: string | null;
  to: string | null;
  ok: boolean;
  reason: string | null;
}

// ============================================================
// PATCH /api/admin/rag/notes
// Bulk mark: 'unmarked' -> 'pending'.
//
// Body: exactly one of
//   { noteIds: string[] }
//   { notesSetId: string }   — marks every child note of the set
//
// Transition rules (enforced server-side, not by the UI):
//   - Only unmarked -> pending is permitted here.
//   - 'done' is terminal — rejected explicitly, never silently skipped.
//   - Only status === 'approved' && is_active === true notes are eligible.
//   - Each note is updated via a single atomic conditional
//     findOneAndUpdate whose filter includes the expected current
//     state (rag_processing_status: 'unmarked', status: 'approved',
//     is_active: true) — never read-then-write. A failed atomic
//     update triggers a follow-up read purely to report *why* it
//     failed; that diagnostic read never gates the mutation itself.
//   - On success, rag_marked_by/rag_marked_at are stamped from the
//     admin session.
//
// Response: { success: true, data: { results, summary } }
//   results: MarkResult[]
//   summary: { marked, rejected, totalBytes } — totalBytes sums
//            file_size_bytes across successfully marked notes only.
// ============================================================

export async function PATCH(request: NextRequest) {
  try {
    const { error, session } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const body = await request.json().catch(() => ({}));
    const resolved = await resolveTargetNoteIds(body);
    if ('error' in resolved) return resolved.error;
    const { ids } = resolved;

    const markedBy = (session?.user as any)?.id
      ? new Types.ObjectId((session.user as any).id)
      : new Types.ObjectId('000000000000000000000001');
    const markedAt = new Date();

    const results: MarkResult[] = [];
    let marked = 0;
    let rejected = 0;
    let totalBytes = 0;

    for (const noteId of ids) {
      if (!isValidObjectId(noteId)) {
        results.push({ noteId, from: null, to: null, ok: false, reason: 'invalid note id' });
        rejected++;
        continue;
      }

      // Atomic conditional update — the filter IS the eligibility check.
      const updated = await Note.findOneAndUpdate(
        {
          _id: noteId,
          rag_processing_status: 'unmarked',
          status: 'approved',
          is_active: true,
        },
        {
          $set: {
            rag_processing_status: 'pending',
            rag_marked_by: markedBy,
            rag_marked_at: markedAt,
          },
        },
        { new: false } // return the pre-update doc
      )
        .select('rag_processing_status status is_active file_size_bytes')
        .lean();

      if (updated) {
        results.push({ noteId, from: 'unmarked', to: 'pending', ok: true, reason: null });
        marked++;
        totalBytes += updated.file_size_bytes ?? 0;
        continue;
      }

      // Update didn't match — diagnostic-only read to explain why.
      // This never influenced the mutation above; it's purely for the reason string.
      const current = await Note.findById(noteId)
        .select('rag_processing_status status is_active')
        .lean();

      if (!current) {
        results.push({ noteId, from: null, to: null, ok: false, reason: 'note not found' });
      } else if (current.rag_processing_status === 'done') {
        results.push({ noteId, from: 'done', to: null, ok: false, reason: "'done' is terminal and cannot be re-marked" });
      } else if (current.rag_processing_status !== 'unmarked') {
        results.push({
          noteId,
          from: current.rag_processing_status,
          to: null,
          ok: false,
          reason: `note is not in 'unmarked' state (currently '${current.rag_processing_status}')`,
        });
      } else {
        results.push({
          noteId,
          from: current.rag_processing_status,
          to: null,
          ok: false,
          reason: `note is not eligible (status='${current.status}', is_active=${current.is_active}; requires status='approved' and is_active=true)`,
        });
      }
      rejected++;
    }

    return ragOk({ results, summary: { marked, rejected, totalBytes } });
  } catch (error: any) {
    console.error('Error marking RAG notes:', error);
    return ragError('Failed to mark notes', 500);
  }
}
