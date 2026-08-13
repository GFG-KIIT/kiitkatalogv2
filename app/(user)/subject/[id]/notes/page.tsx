'use client'

import { use, useEffect, useState } from 'react'
import { PenLine, BookOpen, ArrowLeft, FolderOpen } from 'lucide-react'
import { NoteCard } from '@/components/notes/note-card'
import { cn } from '@/lib/utils'
import type { INote, NoteFileType } from '@/lib/types/notes'
import { fetchNotes } from '@/lib/api-client'
import { getMockNotesSets } from '@/lib/mock/notes-sets'

// ── NotesPage ─────────────────────────────────────────────────────────────────
// Community notes browser for a single subject.
// Default view: Displays a list of Note Sets for the subject.
// Detailed view: Displays the notes within a selected Note Set.

type FilterType = NoteFileType | 'ALL'
type SortOrder  = 'upvotes' | 'newest'

const FILTER_OPTIONS: { label: string; value: FilterType }[] = [
  { label: 'All',          value: 'ALL'         },
  { label: 'PDF',          value: 'PDF'         },
  { label: 'PPT / Slides', value: 'PPT'         },
  { label: 'Handwritten',  value: 'HANDWRITTEN' },
]

export default function NotesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id }    = use(params)
  const [allNotesSets, setAllNotesSets] = useState<any[]>([])
  const [selectedSet, setSelectedSet] = useState<any | null>(null)
  
  const [allNotes, setAllNotes] = useState<INote[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL')
  const [sortOrder,    setSortOrder]    = useState<SortOrder>('upvotes')

  useEffect(() => {
    // Load Note Sets (Mocked for now)
    setAllNotesSets(getMockNotesSets(id))
  }, [id])

  useEffect(() => {
    if (!selectedSet) return;
    
    let alive = true
    setIsLoading(true)

    // For now we fetch all notes for the subject and filter by the ones in the set.
    // In the future this should be `fetchNotesForSet(selectedSet._id)`
    fetchNotes(id)
      .then((data) => {
        if (!alive) return
        // Filter notes that belong to this set based on the mock IDs
        const setNotes = data.filter(n => selectedSet.notes.includes(n.id))
        setAllNotes(setNotes)
        setError(null)
      })
      .catch((error: any) => {
        if (!alive) return
        setAllNotes([])
        setError(error.message ?? 'Failed to load notes')
      })
      .finally(() => {
        if (alive) setIsLoading(false)
      })

    return () => { alive = false }
  }, [id, selectedSet])

  const filtered = (activeFilter === 'ALL' ? allNotes : allNotes.filter((n) => n.fileType === activeFilter))
    .slice()
    .sort((a, b) => sortOrder === 'upvotes' ? b.upvotes - a.upvotes : 0)

  const counts: Record<FilterType, number> = {
    ALL:         allNotes.length,
    PDF:         allNotes.filter((n) => n.fileType === 'PDF').length,
    PPT:         allNotes.filter((n) => n.fileType === 'PPT').length,
    HANDWRITTEN: allNotes.filter((n) => n.fileType === 'HANDWRITTEN').length,
  }

  // ── Render Sets View ────────────────────────────────────────────────────────
  if (!selectedSet) {
    return (
      <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8">
        <div className="mb-6">
          <h2 className="text-base font-semibold text-foreground">Note Sets</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Collections of study materials for this subject.
          </p>
        </div>

        {allNotesSets.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {allNotesSets.map(set => (
              <div 
                key={set._id}
                onClick={() => setSelectedSet(set)}
                className="flex cursor-pointer flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors duration-75 hover:border-border/80"
              >
                <div className="flex items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10">
                    <FolderOpen className="size-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground line-clamp-1">{set.display_name}</h3>
                    <p className="text-xs text-muted-foreground">{set.notes.length} notes</p>
                  </div>
                </div>
                {set.content_types && set.content_types.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {set.content_types.map((type: string) => (
                      <span key={type} className="rounded bg-muted px-1.5 py-px text-[10px] text-muted-foreground">
                        {type}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-20 text-center">
            <FolderOpen className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm font-medium text-muted-foreground">No note sets found</p>
            <p className="mt-1 text-xs text-muted-foreground/70">
              There are currently no notes available for this subject.
            </p>
          </div>
        )}
      </div>
    )
  }

  // ── Render Notes View ───────────────────────────────────────────────────────
  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8">

      {/* ── Section header + filter chips ────────────────────────────────── */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button 
            onClick={() => setSelectedSet(null)}
            className="mb-2 flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3" />
            Back to sets
          </button>
          <h2 className="text-base font-semibold text-foreground">{selectedSet.display_name}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {allNotes.length} notes in this set
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:items-end">
          {/* Sort control */}
          <div className="flex items-center gap-1 rounded-md border border-border bg-muted/50 p-0.5 self-start sm:self-auto">
            {(['upvotes', 'newest'] as SortOrder[]).map((s) => (
              <button
                key={s}
                onClick={() => setSortOrder(s)}
                className={cn(
                  'rounded px-2.5 py-1 text-xs font-medium transition-colors duration-75',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  sortOrder === s
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {s === 'upvotes' ? 'Most upvoted' : 'Newest'}
              </button>
            ))}
          </div>

          {/* Filter chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map(({ label, value }) => (
              <button
                key={value}
                onClick={() => setActiveFilter(value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium',
                  'transition-colors duration-75',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  activeFilter === value
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                )}
              >
                {label}
                <span className={cn(
                  'rounded px-1 py-px text-[10px] font-semibold',
                  activeFilter === value
                    ? 'bg-white/20 text-primary-foreground'
                    : 'bg-background text-muted-foreground'
                )}>
                  {counts[value]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Notes grid ───────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="rounded-lg border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
          Loading notes...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-dashed border-border py-20 text-center text-sm text-destructive">
          {error}
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((note) => (
            <NoteCard key={note.id} note={note} subjectId={id} />
          ))}
        </div>
      ) : (
        /* ── Empty state ─────────────────────────────────────────────────── */
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-20 text-center">
          {activeFilter === 'ALL' ? (
            <>
              <BookOpen className="mb-3 size-8 text-muted-foreground/40" />
              <p className="text-sm font-medium text-muted-foreground">No notes yet</p>
              <p className="mt-1 text-xs text-muted-foreground/70">
                Be the first to contribute notes for this subject.
              </p>
            </>
          ) : (
            <>
              <PenLine className="mb-3 size-8 text-muted-foreground/40" />
              <p className="text-sm font-medium text-muted-foreground">
                No {activeFilter.toLowerCase()} notes found
              </p>
              <button
                onClick={() => setActiveFilter('ALL')}
                className="mt-2 text-xs font-medium text-primary hover:underline"
              >
                View all types
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
