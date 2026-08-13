// ── API response and database document types ──────────────────────────────────
// These are the raw shapes returned by the Next.js API routes / MongoDB queries.
// Domain UI types (INote, IQuestion, etc.) live in their own files under lib/types/.

import type { ExamType } from './subjects'
import type { ParseStatus } from './papers'

export interface ApiResponse<T> {
  success: boolean
  data?: T
  message?: string
}

export interface ApiSemester {
  _id: string
  semester_number: number
  branch: string
  school: string
  subject_ids?: unknown[]
  is_active: boolean
}

export interface ApiSubject {
  _id: string
  admin_name: string
  display_name: string
  description?: string
}

export interface ApiSemesterSubjectSummary {
  subjectId: string
  adminName: string
  name: string
  paperCount: number
  minYear: number | null
  maxYear: number | null
  examTypes: ExamType[]
}

export interface ApiPaper {
  _id: string
  subject_id: string | ApiSubject
  subject_name_on_paper?: string
  subject_code_on_paper?: string
  display_name: string
  year: number
  exam_type: ExamType
  parse_status: ParseStatus
  original_file_url?: string
  r2StorageKey?: string
  thumbnail_url?: string
  question_ids?: ApiQuestion[]
  createdAt?: string
}

export interface ApiQuestion {
  _id: string
  question_number: number
  body_md: string
  marks: number
  topics?: string[]
  solution_id?: string | null
}

export interface ApiNote {
  _id: string
  subject_id: string
  content_type: 'teacher-material' | 'student-handwritten' | 'student-typed'
  file_type: 'pdf' | 'ppt' | 'pptx'
  title: string
  chapter?: string
  drive_view_url?: string
  file_url?: string
  upvote_count?: number
  uploaded_by?: unknown
  createdAt?: string
}

export interface ApiNotesSet {
  _id: string
  subject_id: string
  notes?: string[] | unknown[]
  display_name: string
  content_types?: string[]
  created_by?: unknown
  createdAt?: string
  updatedAt?: string
}
