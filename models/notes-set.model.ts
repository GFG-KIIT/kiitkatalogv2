// ============================================================
// NOTES SET COLLECTION
// ============================================================
// Groups individual Note documents into a logical collection
// (e.g. "Unit 3 Slides", "MTE 2024 Handwritten Notes").
// One NotesSet → many Notes. NotesSet belongs to a Subject.
// Semester context is derived from Subject → Semester, never
// stored here directly.
// ============================================================

import mongoose, { Schema, model, Types, Document } from 'mongoose';

// ============================================================
// INTERFACE
// ============================================================

export interface INotesSet extends Document {
  _id: Types.ObjectId;

  subject_id: Types.ObjectId;

  // Ordered list of Note ObjectIds belonging to this set
  notes: Types.ObjectId[];

  // User-typed display name — never auto-generated
  // e.g. "Unit 3 — Search Algorithms" or "MTE 2024 Handwritten"
  display_name: string;

  // Aggregated unique content_type values of all active member Notes.
  // Kept in sync whenever notes are added, removed, or updated.
  // e.g. ["teacher-material", "student-handwritten"]
  content_types: string[];

  created_by: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

// ============================================================
// SCHEMA
// ============================================================

const NotesSetSchema = new Schema<INotesSet>(
  {
    _id: { type: Types.ObjectId, auto: true },

    subject_id: {
      type: Types.ObjectId,
      ref: 'Subject',
      required: true,
    },

    // Ordered list of Note ObjectIds that belong to this set
    notes: [
      {
        type: Types.ObjectId,
        ref: 'Note',
      },
    ],

    display_name: {
      type: String,
      required: true,
      trim: true,
    },

    // Aggregated set of unique content_type values from member Notes.
    // Recomputed on note add / remove / content_type update.
    content_types: [
      {
        type: String,
        enum: [
          'teacher-material',
          'student-handwritten',
          'student-typed',
        ],
      },
    ],

    created_by: {
      type: Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'notes_sets',
  }
);

// ============================================================
// INDEXES
// ============================================================

// Fast lookup: all sets for a given subject
NotesSetSchema.index({ subject_id: 1 });

// Fast reverse-lookup: which set does this note belong to?
NotesSetSchema.index({ notes: 1 });

// Filter sets by content type (e.g. "show only teacher materials")
NotesSetSchema.index({ content_types: 1 });

// ============================================================
// MODEL EXPORT
// ============================================================

export const NotesSet =
  mongoose.models.NotesSet ||
  model<INotesSet>('NotesSet', NotesSetSchema);

// ============================================================
// EXAMPLE DOCUMENTS
// ============================================================
/*
{
  "_id": ObjectId("66a1b2c3d4e5f6a7b8c9d001"),
  "subject_id": ObjectId("665a1b2c3d4e5f6a7b8c9d01"),
  "notes": [
    ObjectId("66a1b2c3d4e5f6a7b8c9d101"),
    ObjectId("66a1b2c3d4e5f6a7b8c9d102"),
    ObjectId("66a1b2c3d4e5f6a7b8c9d103")
  ],
  "display_name": "Unit 3 — Search Algorithms",
  "content_types": ["teacher-material", "student-handwritten"],
  "created_by": ObjectId("66a1b2c3d4e5f6a7b8c9d201"),
  "createdAt": "2024-07-01T10:00:00.000Z",
  "updatedAt": "2024-07-01T10:00:00.000Z"
}
*/