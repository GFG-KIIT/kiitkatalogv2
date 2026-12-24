// ============================================================
// NOTE COLLECTION
// ============================================================
// A single document file (PDF / PPT / PPTX) uploaded by an
// admin or contributor. Each Note belongs to exactly one
// NotesSet; subject and semester context is derived from the
// NotesSet → Subject → Semester chain, never stored here.
// Upvote system surfaces best content naturally.
// ============================================================

import mongoose, { Schema, model, Types, Document } from 'mongoose';

// ============================================================
// INTERFACE
// ============================================================

export interface INote extends Document {
  _id: Types.ObjectId;

  // Parent set — every Note must belong to a NotesSet
  notes_set_id: Types.ObjectId;

  content_type:
    | 'teacher-material'
    | 'student-handwritten'
    | 'student-typed';

  file_type:
    | 'pdf'
    | 'ppt'
    | 'pptx';

  title: string;

  // Chapter or unit this note covers
  // e.g. "Unit 3 — Search Algorithms" or "Chapter 5"
  chapter: string;

  // Short description shown in the notes browser (optional)
  description: string;

  // For Google Drive hosted files (legacy / optional)
  drive_file_id: string;
  drive_view_url: string;

  // Public CDN URL used by the frontend viewer
  file_url: string;

  // Internal R2/S3 object key for storage management
  // (delete, replace, migration, signed URLs)
  r2StorageKey: string;

  // Upvote count — denormalized for fast sorting.
  // Actual voter IDs stored on User.upvoted_note_ids.
  upvote_count: number;

  uploaded_by: Types.ObjectId;

  // Default state is "pending".
  // Admin uploads are explicitly set to "approved" at creation.
  status:
    | 'pending'
    | 'approved'
    | 'rejected';

  is_active: boolean;

  // ── RAG ingestion pipeline ──────────────────────────────────────────────
  // Three-value contract with the ingestion pipeline — do not add values.
  // 'processing' and 'failed' are deliberately absent: in-flight is derived
  // from status='pending' + a fresh rag_claimed_at lease, and permanent
  // failure is derived from status='pending' + rag_attempts at the retry cap.
  rag_processing_status:
    | 'unmarked'
    | 'pending'
    | 'done';

  rag_attempts: number;
  rag_last_error: string;

  // Claim lease — set together when the pipeline picks up a document
  rag_claimed_at: Date | null;
  rag_claimed_by: string;

  rag_processed_at: Date | null;

  // Who/when an admin marked this note for (re-)processing
  rag_marked_by: Types.ObjectId | null;
  rag_marked_at: Date | null;

  // File size in bytes, from R2 object metadata. null = unknown
  // (never assume 0 — 0 would mean "known empty file").
  file_size_bytes: number | null;

  createdAt: Date;
  updatedAt: Date;
}

// ============================================================
// SCHEMA
// ============================================================

const NoteSchema = new Schema<INote>(
  {
    _id: { type: Types.ObjectId, auto: true },

    notes_set_id: {
      type: Types.ObjectId,
      ref: 'NotesSet',
      required: true,
    },

    content_type: {
      type: String,
      enum: [
        'teacher-material',
        'student-handwritten',
        'student-typed',
      ],
      required: true,
    },

    file_type: {
      type: String,
      enum: ['pdf', 'ppt', 'pptx'],
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    chapter: {
      type: String,
      trim: true,
      default: '',
    },

    description: {
      type: String,
      trim: true,
      default: '',
    },

    // For Google Drive hosted files
    drive_file_id: {
      type: String,
      default: '',
    },

    drive_view_url: {
      type: String,
      default: '',
    },

    // Public CDN URL used by frontend
    file_url: {
      type: String,
      default: '',
    },

    // Internal R2/S3 object key
    r2StorageKey: {
      type: String,
      default: '',
    },

    upvote_count: {
      type: Number,
      default: 0,
      min: 0,
    },

    uploaded_by: {
      type: Types.ObjectId,
      ref: 'User',
      required: true,
    },

    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },

    is_active: {
      type: Boolean,
      default: true,
    },

    // ── RAG ingestion pipeline ────────────────────────────────────────────
    rag_processing_status: {
      type: String,
      enum: ['unmarked', 'pending', 'done'],
      default: 'unmarked',
      required: true,
    },

    rag_attempts: {
      type: Number,
      default: 0,
    },

    rag_last_error: {
      type: String,
      default: '',
    },

    rag_claimed_at: {
      type: Date,
      default: null,
    },

    rag_claimed_by: {
      type: String,
      default: '',
    },

    rag_processed_at: {
      type: Date,
      default: null,
    },

    rag_marked_by: {
      type: Types.ObjectId,
      ref: 'User',
      default: null,
    },

    rag_marked_at: {
      type: Date,
      default: null,
    },

    // File size in bytes from R2 object metadata — nullable, see interface
    file_size_bytes: {
      type: Number,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'notes',
  }
);

// ============================================================
// INDEXES
// ============================================================

// Primary access pattern: all active notes in a set
NoteSchema.index({ notes_set_id: 1, is_active: 1 });

// Sorting within a set by upvotes
NoteSchema.index({ notes_set_id: 1, upvote_count: -1 });

// Filter by note categories
NoteSchema.index({ content_type: 1, file_type: 1 });

// Claim query for the RAG ingestion pipeline:
//   { rag_processing_status: 'pending', rag_attempts: { $lt: cap },
//     $or: [{ rag_claimed_at: null }, { rag_claimed_at: { $lt: staleCutoff } }] }
// Equality on status first, then the attempts range (small cardinality —
// 0..cap), then claimed_at for the lease check. Mongo can only use index
// bounds up to the first range field, so rag_claimed_at is filtered rather
// than bound — but status + attempts alone already narrow to a tiny subset
// of the collection, so this stays index-covered without a full scan.
//
// This same index also covers plain admin filtering by rag_processing_status
// alone (as a prefix match) — no separate single-field index needed.
NoteSchema.index({ rag_processing_status: 1, rag_attempts: 1, rag_claimed_at: 1 });

// ============================================================
// MODEL EXPORT
// ============================================================

export const Note =
  mongoose.models.Note ||
  model<INote>('Note', NoteSchema);