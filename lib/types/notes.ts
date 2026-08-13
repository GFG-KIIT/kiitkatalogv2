// ── Notes types ───────────────────────────────────────────────────────────────
// Types for notes management including file types and note metadata.
// Used by notes components and material sharing functionality.

export type NoteFileType = 'PDF' | 'PPT' | 'HANDWRITTEN'

export interface INote {
  id: string
  title: string
  description: string
  fileType: NoteFileType
  fileUrl: string           // Cloudflare R2 public URL (mock)
  r2StorageKey?: string     // For presigned URLs
  subjectId: string
  uploader: string
  uploaderEmail: string
  uploadedAt: string
  upvotes: number
  isChapterWise: boolean
  unit?: number
  tags: string[]
}

export interface INotesSetClient {
  id: string
  subjectId: string
  displayName: string
  contentTypes: string[]
  noteCount: number
  createdAt: string
  updatedAt: string
}