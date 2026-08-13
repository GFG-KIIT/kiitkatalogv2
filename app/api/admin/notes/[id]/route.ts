import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note, NotesSet } from '@/models';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Recomputes the aggregated content_types[] on the parent NotesSet
 * by reading all currently active notes that belong to it.
 * Called after any mutation that could affect content_type composition.
 */
async function recomputeContentTypes(notesSetId: any) {
  const activeNotes = await Note.find({
    notes_set_id: notesSetId,
    is_active: true,
  })
    .select('content_type')
    .lean();

  const unique = [...new Set(activeNotes.map((n) => n.content_type))];

  await NotesSet.findByIdAndUpdate(notesSetId, {
    $set: { content_types: unique },
  });
}

// ============================================================
// PATCH /api/admin/notes/:id
// "Edit note details" — used from the edit modal on a NotesSet.
//
// Patchable fields:
//   title, chapter, description, content_type, file_type,
//   status, is_active, file_url, r2StorageKey,
//   drive_file_id, drive_view_url
//
// If content_type is updated, the parent NotesSet's
// content_types[] aggregate is recomputed.
// ============================================================

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { error } = await verifyAdminAuth(request);
        if (error) return error;

        await dbConnect();
        const { id } = await params;
        const body = await request.json();

        const {
          title,
          chapter,
          description,
          content_type,
          file_type,
          status,
          is_active,
          file_url,
          r2StorageKey,
          drive_file_id,
          drive_view_url,
        } = body;

        const note = await Note.findById(id);
        if (!note) {
            return NextResponse.json(
              { success: false, error: 'Note not found' },
              { status: 404 }
            );
        }

        const previousContentType = note.content_type;

        if (title !== undefined) note.title = title;
        if (chapter !== undefined) note.chapter = chapter;
        if (description !== undefined) note.description = description;
        if (content_type !== undefined) note.content_type = content_type;
        if (file_type !== undefined) note.file_type = file_type;
        if (status !== undefined) note.status = status;
        if (is_active !== undefined) note.is_active = is_active;
        if (file_url !== undefined) note.file_url = file_url;
        if (r2StorageKey !== undefined) note.r2StorageKey = r2StorageKey;
        if (drive_file_id !== undefined) note.drive_file_id = drive_file_id;
        if (drive_view_url !== undefined) note.drive_view_url = drive_view_url;

        await note.save();

        // ── Recompute parent set's content_types if content_type changed ──────
        const contentTypeChanged =
          content_type !== undefined && content_type !== previousContentType;
        const isActiveChanged = is_active !== undefined;

        // Recompute when content_type or is_active changes (an inactive note
        // is excluded from the aggregate, so toggling is_active affects the set)
        if (contentTypeChanged || isActiveChanged) {
          await recomputeContentTypes(note.notes_set_id);
        }

        return NextResponse.json({ success: true, data: note });
    } catch (error) {
        return NextResponse.json(
          { success: false, error: 'Failed to update note' },
          { status: 500 }
        );
    }
}

// ============================================================
// DELETE /api/admin/notes/:id
// "Remove from set" — soft-deletes the Note (is_active = false).
// Recomputes the parent NotesSet's content_types[] so removed
// notes no longer contribute their content_type to the set.
//
// NOTE: The note ID is kept in NotesSet.notes[] (soft delete).
//       The note document itself is NOT removed from the DB.
// ============================================================

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { error } = await verifyAdminAuth(request);
        if (error) return error;

        await dbConnect();
        const { id } = await params;

        const note = await Note.findById(id);
        if (!note) {
            return NextResponse.json(
              { success: false, error: 'Note not found' },
              { status: 404 }
            );
        }

        note.is_active = false;
        await note.save();

        // Recompute parent set's content_types — this note no longer contributes
        await recomputeContentTypes(note.notes_set_id);

        return NextResponse.json({
          success: true,
          message: 'Note deactivated',
        });
    } catch (error) {
        return NextResponse.json(
          { success: false, error: 'Failed to deactivate note' },
          { status: 500 }
        );
    }
}
