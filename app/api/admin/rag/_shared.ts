// ============================================================
// Shared helpers for app/api/admin/rag/* routes only.
// NOT a route — Next.js only treats files literally named
// route.ts as endpoints, so this file is invisible to routing.
//
// Scoped deliberately narrow: this is admin-request-shape plumbing
// (response envelope + noteIds/notesSetId body resolution), not
// RAG domain logic — that belongs in lib/rag-constants.ts, which
// the future ingestion pipeline will also import. The pipeline has
// no reason to import this file.
// ============================================================

import { NextResponse } from 'next/server';
import { Note, NotesSet } from '@/models';
import { isValidObjectId } from '@/lib/api-utils';

// ── Response envelope ────────────────────────────────────────────────────────
// Every response these routes generate uses { success, data } or
// { success: false, error } — including where a shared lib/api-utils.ts
// helper would otherwise return the bare { error } shape. Hand-rolled here
// rather than reusing those helpers, per that constraint.

export function ragOk(data: unknown, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function ragError(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status });
}

// ── Target note ID resolution ────────────────────────────────────────────────
// All three mutation routes (notes, notes/unmark, notes/reset) accept the
// same body shape: exactly one of { noteIds: string[] } or { notesSetId }.
// For notesSetId, ALL child notes are returned as candidates — including
// ineligible ones — so the caller's per-document loop can reject them
// explicitly rather than silently dropping them from the result.

interface ResolveBody {
  noteIds?: unknown;
  notesSetId?: unknown;
}

export async function resolveTargetNoteIds(
  body: ResolveBody
): Promise<{ ids: string[] } | { error: NextResponse }> {
  const hasNoteIds = body.noteIds !== undefined;
  const hasSetId = body.notesSetId !== undefined;

  if (hasNoteIds === hasSetId) {
    return { error: ragError('Provide exactly one of noteIds or notesSetId') };
  }

  if (hasSetId) {
    const notesSetId = body.notesSetId;
    if (typeof notesSetId !== 'string' || !isValidObjectId(notesSetId)) {
      return { error: ragError('Invalid notesSetId') };
    }

    const set = await NotesSet.findById(notesSetId).select('_id').lean();
    if (!set) {
      return { error: ragError('NotesSet not found', 404) };
    }

    const notes = await Note.find({ notes_set_id: notesSetId }).select('_id').lean();
    return { ids: notes.map((n) => n._id.toString()) };
  }

  if (!Array.isArray(body.noteIds) || body.noteIds.length === 0) {
    return { error: ragError('noteIds must be a non-empty array') };
  }
  if (!body.noteIds.every((id) => typeof id === 'string')) {
    return { error: ragError('noteIds must be an array of strings') };
  }

  return { ids: body.noteIds as string[] };
}
