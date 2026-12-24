import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { Note, NotesSet } from '@/models';
import {
  invalidIdResponse,
  notFoundResponse,
  missingFieldsResponse,
  isValidObjectId,
  serverErrorResponse,
} from '@/lib/api-utils';
import { Types } from 'mongoose';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface NoteFileInput {
  title: string;
  r2StorageKey: string;
  file_url?: string;
  file_type: 'pdf' | 'ppt' | 'pptx';
  content_type: 'teacher-material' | 'student-handwritten' | 'student-typed';
  chapter?: string;
  description?: string;
  file_size_bytes?: number;
}

interface AddNotesBody {
  notes_set_id: string;
  notes: NoteFileInput[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const VALID_FILE_TYPES = new Set(['pdf', 'ppt', 'pptx']);
const VALID_CONTENT_TYPES = new Set([
  'teacher-material',
  'student-handwritten',
  'student-typed',
]);

// ============================================================
// GET /api/admin/notes
// Returns all Note documents with their parent NotesSet name
// populated. Intended for admin list/audit views.
// ============================================================

export async function GET(request: NextRequest) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const notes = await Note.find()
      .populate('notes_set_id', 'display_name subject_id')
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ success: true, data: notes });
  } catch (error: any) {
    return serverErrorResponse('fetch notes', error);
  }
}

// ============================================================
// POST /api/admin/notes
// SECONDARY "Add more files" action (used from the edit modal).
// Appends new Note documents to an existing NotesSet.
//
// Body:
//   notes_set_id: string          — required, must be an existing set
//   notes:        NoteFileInput[] — required, min 1
// ============================================================

export async function POST(request: NextRequest) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const body: AddNotesBody = await request.json();
    const { notes_set_id, notes: noteFiles } = body;

    // ── Validate required fields ──────────────────────────────────────────────
    if (!notes_set_id || !noteFiles?.length) {
      return missingFieldsResponse(['notes_set_id', 'notes (min 1)']);
    }

    if (!isValidObjectId(notes_set_id)) {
      return invalidIdResponse('notes_set_id');
    }

    // ── Validate each note in the array ──────────────────────────────────────
    for (let i = 0; i < noteFiles.length; i++) {
      const n = noteFiles[i];
      if (!n.title?.trim()) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].title is required` },
          { status: 400 }
        );
      }
      if (!n.r2StorageKey?.trim()) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].r2StorageKey is required` },
          { status: 400 }
        );
      }
      if (!VALID_FILE_TYPES.has(n.file_type)) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].file_type must be pdf, ppt, or pptx` },
          { status: 400 }
        );
      }
      if (!VALID_CONTENT_TYPES.has(n.content_type)) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].content_type must be teacher-material, student-handwritten, or student-typed` },
          { status: 400 }
        );
      }
      if (
        n.file_size_bytes !== undefined &&
        (!Number.isInteger(n.file_size_bytes) || n.file_size_bytes <= 0)
      ) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].file_size_bytes must be a positive integer` },
          { status: 400 }
        );
      }
    }

    // ── Verify the NotesSet exists ────────────────────────────────────────────
    const notesSet = await NotesSet.findById(notes_set_id).select('_id display_name subject_id').lean();
    if (!notesSet) {
      return notFoundResponse('NotesSet');
    }

    // ── Resolve uploader identity ─────────────────────────────────────────────
    const uploadedBy = new Types.ObjectId('000000000000000000000001');

    // ── Create Note documents ─────────────────────────────────────────────────
    const noteDocs = noteFiles.map((n) => ({
      notes_set_id: new Types.ObjectId(notes_set_id),
      content_type: n.content_type,
      file_type: n.file_type,
      title: n.title.trim(),
      chapter: n.chapter?.trim() ?? '',
      description: n.description?.trim() ?? '',
      file_url: n.file_url ?? '',
      r2StorageKey: n.r2StorageKey.trim(),
      file_size_bytes: n.file_size_bytes ?? null,
      drive_file_id: '',
      drive_view_url: '',
      upvote_count: 0,
      uploaded_by: uploadedBy,
      status: 'approved' as const,
      is_active: true,
    }));

    const created = await Note.insertMany(noteDocs);
    const createdIds = created.map((n) => n._id);

    // ── Push new note IDs into the NotesSet ───────────────────────────────────
    await NotesSet.findByIdAndUpdate(notes_set_id, {
      $push: { notes: { $each: createdIds } },
    });

    // ── Recompute content_types aggregate on the NotesSet ─────────────────────
    // Use $addToSet for the new types — avoids a full DB round-trip read
    const newContentTypes = [...new Set(noteFiles.map((n) => n.content_type))];
    await NotesSet.findByIdAndUpdate(notes_set_id, {
      $addToSet: { content_types: { $each: newContentTypes } },
    });

    const subjectIdStr = (notesSet as any).subject_id?.toString();
    revalidateTag(`notes-set-${notes_set_id}`, 'max');
    if (subjectIdStr) {
      revalidateTag(`subject-notes-${subjectIdStr}`, 'max');
      revalidateTag(`subject-notes-sets-${subjectIdStr}`, 'max');
    }

    return NextResponse.json(
      {
        success: true,
        message: `${created.length} note(s) added to set "${notesSet.display_name}"`,
        data: created,
      },
      { status: 201 }
    );
  } catch (error: any) {
    return serverErrorResponse('add notes to set', error);
  }
}