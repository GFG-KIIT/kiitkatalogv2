import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { verifyAdminAuth } from '@/lib/auth';
import dbConnect from '@/lib/mongodb';
import { NotesSet, Note, Subject } from '@/models';
import {
  serverErrorResponse,
  missingFieldsResponse,
  notFoundResponse,
  isValidObjectId,
  invalidIdResponse,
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

interface CreateSetBody {
  subject_id: string;
  display_name: string;
  notes: NoteFileInput[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Derives the unique set of content_type values from an array of NoteFileInputs
 * or Note documents (any object with a content_type field).
 */
function uniqueContentTypes(notes: Array<{ content_type: string }>): string[] {
  return [...new Set(notes.map((n) => n.content_type))];
}

// ============================================================
// GET /api/admin/notes-sets
// Returns all NotesSets with subject name fields populated.
// Each entry includes note_count and content_types.
// ============================================================

export async function GET(request: NextRequest) {
  try {
    const { error } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const sets = await NotesSet.find()
      .populate('subject_id', 'admin_name display_name')
      .sort({ updatedAt: -1 })
      .lean();

    const result = sets.map((s) => ({
      id: s._id,
      subject_id: s.subject_id,
      subject_admin_name: (s.subject_id as any)?.admin_name ?? null,
      subject_display_name: (s.subject_id as any)?.display_name ?? null,
      display_name: s.display_name,
      content_types: s.content_types ?? [],
      note_count: s.notes?.length ?? 0,
      updatedAt: s.updatedAt,
    }));

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    return serverErrorResponse('fetch notes sets', error);
  }
}

// ============================================================
// POST /api/admin/notes-sets
// PRIMARY "Upload Notes" action.
// Creates a new NotesSet and all its initial Note documents
// in one atomic operation.
//
// Body:
//   subject_id:   string           — required
//   display_name: string           — required
//   notes:        NoteFileInput[]  — required, min 1
// ============================================================

export async function POST(request: NextRequest) {
  try {
    const { error, session } = await verifyAdminAuth(request);
    if (error) return error;

    await dbConnect();

    const body: CreateSetBody = await request.json();
    const { subject_id, display_name, notes: noteFiles } = body;

    // ── Validate required fields ──────────────────────────────────────────────
    if (!subject_id || !display_name?.trim() || !noteFiles?.length) {
      return missingFieldsResponse(['subject_id', 'display_name', 'notes (min 1)']);
    }

    if (!isValidObjectId(subject_id)) {
      return invalidIdResponse('subject_id');
    }

    // ── Validate each note in the array ──────────────────────────────────────
    const validFileTypes = new Set(['pdf', 'ppt', 'pptx']);
    const validContentTypes = new Set([
      'teacher-material',
      'student-handwritten',
      'student-typed',
    ]);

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
      if (!validFileTypes.has(n.file_type)) {
        return NextResponse.json(
          { success: false, error: `notes[${i}].file_type must be pdf, ppt, or pptx` },
          { status: 400 }
        );
      }
      if (!validContentTypes.has(n.content_type)) {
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

    // ── Validate subject exists ───────────────────────────────────────────────
    const subject = await Subject.findById(subject_id).select('_id').lean();
    if (!subject) {
      return notFoundResponse('Subject');
    }

    // ── Resolve uploader identity ─────────────────────────────────────────────
    // Auth.js session carries user.id — fall back to a sentinel if unavailable.
    const uploadedBy = (session?.user as any)?.id
      ? new Types.ObjectId((session.user as any).id)
      : new Types.ObjectId('000000000000000000000001');

    // ── Create the NotesSet first so we have its _id ──────────────────────────
    const notesSetId = new Types.ObjectId();

    // ── Build Note documents ──────────────────────────────────────────────────
    const noteDocs = noteFiles.map((n) => ({
      notes_set_id: notesSetId,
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
      status: 'approved' as const, // admin upload = auto-approved
      is_active: true,
    }));

    const createdNotes = await Note.insertMany(noteDocs);
    const createdIds = createdNotes.map((n) => n._id);

    // ── Create the NotesSet ───────────────────────────────────────────────────
    const contentTypes = uniqueContentTypes(noteFiles);

    const notesSet = await NotesSet.create({
      _id: notesSetId,
      subject_id: new Types.ObjectId(subject_id),
      notes: createdIds,
      display_name: display_name.trim(),
      content_types: contentTypes,
      created_by: uploadedBy,
    });

    revalidateTag(`subject-notes-sets-${subject_id}`, 'max');
    revalidateTag(`subject-notes-${subject_id}`, 'max');

    return NextResponse.json(
      {
        success: true,
        message: `Notes set "${display_name}" created with ${createdNotes.length} note(s)`,
        data: {
          notes_set: notesSet,
          notes: createdNotes,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    return serverErrorResponse('create notes set', error);
  }
}