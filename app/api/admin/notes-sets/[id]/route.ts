import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { NotesSet, Note } from '@/models';
import {
  invalidIdResponse,
  notFoundResponse,
  serverErrorResponse,
  isValidObjectId,
} from '@/lib/api-utils';
import { Types } from 'mongoose';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Recomputes the aggregated content_types[] on a NotesSet by looking at all
 * currently active notes that belong to it. Called after any note mutation
 * (add, remove, content_type update).
 */
async function recomputeContentTypes(notesSetId: string | Types.ObjectId) {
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
// GET /api/admin/notes-sets/:id
// Returns the full NotesSet with all `notes` populated.
// ============================================================

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    const { id } = await params;
    if (!isValidObjectId(id)) {
      return invalidIdResponse('notesSetId');
    }

    await dbConnect();

    const set = await NotesSet.findById(id)
      .populate('subject_id', 'admin_name display_name')
      .populate({
        path: 'notes',
        select:
          'title chapter description content_type file_type file_url r2StorageKey upvote_count status is_active createdAt updatedAt',
      })
      .lean();

    if (!set) {
      return notFoundResponse('NotesSet');
    }

    return NextResponse.json({ success: true, data: set });
  } catch (error: any) {
    return serverErrorResponse('fetch notes set', error);
  }
}

// ============================================================
// PATCH /api/admin/notes-sets/:id
//
// Accepts a body with either or both of:
//   - display_name: string        → renames the NotesSet
//   - updates: [{ note_id, fields_to_update }]  → per-note field updates
//
// Per-note updates that change content_type will trigger a
// recompute of the parent set's content_types[] aggregate.
// ============================================================

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    const { id } = await params;
    if (!isValidObjectId(id)) {
      return invalidIdResponse('notesSetId');
    }

    await dbConnect();

    // Verify the set exists
    const set = await NotesSet.findById(id).select('notes display_name').lean();
    if (!set) {
      return notFoundResponse('NotesSet');
    }

    const body = await request.json();
    const { updates, display_name }: {
      updates?: Array<{ note_id: string; fields_to_update: Record<string, any> }>;
      display_name?: string;
    } = body;

    // Track what happened
    let setNameUpdated = false;
    let needsContentTypeRecompute = false;
    const results: Array<{ note_id: string; success: boolean; error?: string }> = [];
    const messages: string[] = [];

    // ── Update NotesSet display_name (if provided) ────────────────────────────
    if (typeof display_name === 'string') {
      const trimmed = display_name.trim();
      if (trimmed.length > 0 && trimmed !== set.display_name) {
        await NotesSet.findByIdAndUpdate(id, { display_name: trimmed });
        setNameUpdated = true;
        messages.push('set renamed');
      }
    }

    // ── Per-note updates (if provided) ────────────────────────────────────────
    if (Array.isArray(updates) && updates.length > 0) {
      const validNoteIds = new Set(set.notes.map((n: any) => n.toString()));

      const allowedFields = new Set([
        'title',
        'chapter',
        'description',
        'content_type',
        'file_type',
        'file_url',
        'r2StorageKey',
        'status',
        'is_active',
        'drive_file_id',
        'drive_view_url',
      ]);

      for (const update of updates) {
        if (!update.note_id || !update.fields_to_update) {
          results.push({
            note_id: update.note_id || '(missing)',
            success: false,
            error: 'Missing note_id or fields_to_update',
          });
          continue;
        }

        if (!validNoteIds.has(update.note_id)) {
          results.push({
            note_id: update.note_id,
            success: false,
            error: 'Note does not belong to this set',
          });
          continue;
        }

        // Filter to only editable fields
        const sanitized: Record<string, any> = {};
        for (const [key, value] of Object.entries(update.fields_to_update)) {
          if (allowedFields.has(key)) {
            sanitized[key] = value;
          }
        }

        if (Object.keys(sanitized).length === 0) {
          results.push({
            note_id: update.note_id,
            success: false,
            error: 'No valid fields to update',
          });
          continue;
        }

        // If content_type is changing, schedule a recompute
        if ('content_type' in sanitized) {
          needsContentTypeRecompute = true;
        }

        await Note.findByIdAndUpdate(update.note_id, sanitized);

        results.push({ note_id: update.note_id, success: true });
      }

      const okCount = results.filter((r) => r.success).length;
      if (okCount > 0) messages.push(`${okCount} note(s) updated`);
      const failedCount = results.filter((r) => !r.success).length;
      if (failedCount > 0) messages.push(`${failedCount} failed`);
    }

    // ── Recompute content_types if any note's content_type changed ────────────
    if (needsContentTypeRecompute) {
      await recomputeContentTypes(id);
    }

    if (messages.length === 0) {
      return NextResponse.json({ success: true, message: 'No changes applied' });
    }

    return NextResponse.json({
      success: true,
      message: messages.join('; '),
      ...(results.length > 0 ? { results } : {}),
    });
  } catch (error: any) {
    return serverErrorResponse('update notes set', error);
  }
}

// ============================================================
// DELETE /api/admin/notes-sets/:id
// Hard-deletes the NotesSet and ALL member Note documents.
// Notes have no meaning outside a set.
// ============================================================

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    const { id } = await params;
    if (!isValidObjectId(id)) {
      return invalidIdResponse('notesSetId');
    }

    await dbConnect();

    const set = await NotesSet.findById(id).select('notes display_name').lean();
    if (!set) {
      return notFoundResponse('NotesSet');
    }

    // Delete all member notes first
    const noteDeleteResult = await Note.deleteMany({ notes_set_id: id });

    // Delete the set itself
    await NotesSet.findByIdAndDelete(id);

    return NextResponse.json({
      success: true,
      message: `Notes set "${set.display_name}" and ${noteDeleteResult.deletedCount} note(s) deleted`,
    });
  } catch (error: any) {
    return serverErrorResponse('delete notes set', error);
  }
}
