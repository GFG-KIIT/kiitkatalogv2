'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ThumbsUp, Download, FileText, Presentation, PenLine } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { INote, NoteFileType } from '@/lib/types/notes'

// ── NoteCard ──────────────────────────────────────────────────────────────────
// Grid card for a single community note.
// Shows file type, title, description, uploader, upvote count, and download CTA.
// Client component — owns local upvote toggle state.

// ── File type config ──────────────────────────────────────────────────────────

const FILE_TYPE_CONFIG: Record<NoteFileType, {
  icon: React.ComponentType<{ className?: string }>
  label: string
  badgeClass: string
  iconClass: string
}> = {
  PDF: {
    icon: FileText,
    label: 'PDF',
    badgeClass: 'bg-red-50 text-red-600 border-red-100 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900',
    iconClass:  'text-red-500',
  },
  PPT: {
    icon: Presentation,
    label: 'PPT',
    badgeClass: 'bg-orange-50 text-orange-600 border-orange-100 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-900',
    iconClass:  'text-orange-500',
  },
  HANDWRITTEN: {
    icon: PenLine,
    label: 'Handwritten',
    badgeClass: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900',
    iconClass:  'text-blue-500',
  },
}

interface NoteCardProps {
  note: INote
  subjectId: string
}

export function NoteCard({ note, subjectId }: NoteCardProps) {
  const [upvoted, setUpvoted] = useState(false)
  const config = FILE_TYPE_CONFIG[note.fileType]
  const FileIcon = config.icon

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors duration-75 hover:border-border/80">

      {/* ── Header: icon + file type badge + unit tag ────────────────────── */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
            <FileIcon className={cn('size-4', config.iconClass)} />
          </div>
          <span className={cn(
            'rounded border px-1.5 py-px text-[10px] font-medium leading-none',
            config.badgeClass
          )}>
            {config.label}
          </span>
          {note.unit && (
            <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
              Unit {note.unit}
            </span>
          )}
        </div>

        {/* Upvote */}
        <button
          onClick={() => setUpvoted((v) => !v)}
          aria-label="Upvote this note"
          className={cn(
            'flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium',
            'transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            upvoted
              ? 'bg-accent text-primary'
              : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'
          )}
        >
          <ThumbsUp
            key={String(upvoted)}
            className={cn('size-3', upvoted && 'fill-current animate-upvote-pop')}
          />
          <span>{note.upvotes + (upvoted ? 1 : 0)}</span>
        </button>
      </div>

      {/* ── Title + description ───────────────────────────────────────────── */}
      <div className="flex-1">
        <h3 className="mb-1 text-sm font-semibold leading-snug text-foreground">
          {note.title}
        </h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {note.description}
        </p>
      </div>

      {/* ── Tags ─────────────────────────────────────────────────────────── */}
      {note.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {note.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* ── Footer: uploader + download ───────────────────────────────────── */}
      <div className="flex items-center justify-between border-t border-border pt-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-foreground">{note.uploader}</p>
          <p className="text-[10px] text-muted-foreground">{note.uploadedAt}</p>
        </div>
        <Link
          href={`/subject/${subjectId}/notes/${note.id}`}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5',
            'text-xs font-medium text-foreground shadow-sm',
            'transition-colors duration-75 hover:bg-muted',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          )}
        >
          <FileText className="size-3" />
          View
        </Link>
      </div>
    </div>
  )
}
