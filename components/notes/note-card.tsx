import Link from 'next/link'
import { FileText, Presentation, PenLine } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { INote, NoteFileType } from '@/lib/types/notes'

// ── NoteCard ──────────────────────────────────────────────────────────────────
// Simplified grid card for a single community note.
// Shows only title, material type badge, and view button.

// ── File type config ──────────────────────────────────────────────────────────

const FILE_TYPE_CONFIG: Record<NoteFileType, {
  icon: React.ComponentType<{ className?: string }>
  label: string
  badgeClass: string
}> = {
  PDF: {
    icon: FileText,
    label: 'PDF',
    badgeClass: 'bg-red-50 text-red-600 border-red-100 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900',
  },
  PPT: {
    icon: Presentation,
    label: 'PPT',
    badgeClass: 'bg-orange-50 text-orange-600 border-orange-100 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-900',
  },
  HANDWRITTEN: {
    icon: PenLine,
    label: 'Handwritten',
    badgeClass: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900',
  },
}

interface NoteCardProps {
  note: INote
  subjectId: string
}

export function NoteCard({ note, subjectId }: NoteCardProps) {
  const config = FILE_TYPE_CONFIG[note.fileType]

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors duration-75 hover:border-border/80">

      {/* ── Material type badge ───────────────────────────────────────────── */}
      <div className="flex items-center gap-2">
        <span className={cn(
          'rounded border px-1.5 py-px text-[10px] font-medium leading-none',
          config.badgeClass
        )}>
          {config.label}
        </span>
      </div>

      {/* ── Title ──────────────────────────────────────────────────────────── */}
      <div className="flex-1">
        <h3 className="text-sm font-semibold leading-snug text-foreground">
          {note.title}
        </h3>
      </div>

      {/* ── View button ────────────────────────────────────────────────────── */}
      <div className="flex justify-end">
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
