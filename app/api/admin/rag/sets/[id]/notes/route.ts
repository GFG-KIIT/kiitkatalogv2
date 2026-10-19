import { NextRequest } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note, NotesSet } from '@/models';
import { isValidObjectId } from '@/lib/api-utils';
import { getLeaseState, RAG_RETRY_CAP } from '@/lib/rag-constants';
import { ragOk, ragError } from '../../../_shared';

// ============================================================
// GET /api/admin/rag/sets/:id/notes
// Individual notes in one set, with their RAG processing state:
// rag_processing_status, file_size_bytes, rag_attempts,
// rag_last_error, rag_processed_at, and a derived lease_state
// ('none' | 'active' | 'stale', see lib/rag-constants.ts).
//
// Also derives `eligible` (status === 'approved' && is_active === true —
// keep in sync with the aggregation in sets/route.ts) and, when false,
// a short `ineligible_reason` so the UI can explain a disabled row
// instead of just hiding it.
// ============================================================

function getIneligibleReason(status: string, isActive: boolean): string | null {
  if (status === 'approved' && isActive) return null;
  if (!isActive) return 'inactive';
  if (status === 'rejected') return 'rejected';
  if (status === 'pending') return 'unapproved';
  return 'ineligible';
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    const { id } = await params;
    if (!isValidObjectId(id)) {
      return ragError('Invalid id');
    }

    await dbConnect();

    const set = await NotesSet.findById(id).select('_id display_name').lean();
    if (!set) {
      return ragError('NotesSet not found', 404);
    }

    const notes = await Note.find({ notes_set_id: id })
      .select(
        'title chapter file_type content_type status is_active ' +
          'rag_processing_status file_size_bytes rag_attempts rag_last_error ' +
          'rag_claimed_at rag_claimed_by rag_processed_at rag_marked_by rag_marked_at'
      )
      .sort({ title: 1 })
      .lean();

    const data = notes.map((n) => {
      const eligible = n.status === 'approved' && n.is_active === true;
      return {
        id: n._id,
        title: n.title,
        chapter: n.chapter,
        file_type: n.file_type,
        content_type: n.content_type,
        status: n.status,
        is_active: n.is_active,
        eligible,
        ineligible_reason: eligible ? null : getIneligibleReason(n.status, n.is_active),
        rag_processing_status: n.rag_processing_status,
        file_size_bytes: n.file_size_bytes,
        rag_attempts: n.rag_attempts,
        rag_last_error: n.rag_last_error,
        rag_claimed_at: n.rag_claimed_at,
        rag_claimed_by: n.rag_claimed_by,
        rag_processed_at: n.rag_processed_at,
        rag_marked_by: n.rag_marked_by,
        rag_marked_at: n.rag_marked_at,
        lease_state: getLeaseState(n.rag_claimed_at),
        needs_attention: n.rag_processing_status === 'pending' && n.rag_attempts >= RAG_RETRY_CAP,
      };
    });

    return ragOk({
      notes_set: { id: set._id, display_name: set.display_name },
      notes: data,
    });
  } catch (error: any) {
    console.error('Error fetching RAG notes for set:', error);
    return ragError('Failed to fetch notes', 500);
  }
}
