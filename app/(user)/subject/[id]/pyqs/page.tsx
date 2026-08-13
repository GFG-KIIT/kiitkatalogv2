'use client'

import { use, useState, useCallback, useEffect } from 'react'
import { Filter, BookOpen, Sparkles, ThumbsUp, ChevronDown } from 'lucide-react'
import { Separator } from '@/components/ui/separator'
import { ExamBadge } from '@/components/shared/exam-badge'
import { SolutionPanel } from '@/components/subject/solution-panel'
import { cn } from '@/lib/utils'
import { EXAM_TYPES, EXAM_TYPE_LABELS, type ExamType } from '@/lib/utils'
import type { IQuestion } from '@/lib/types/questions'
import { fetchSubjectQuestions } from '@/lib/api-client'

// ── PYQsPage ──────────────────────────────────────────────────────────────────
// Filterable PYQ table + side solution panel for a single subject.
// Header and tabs are provided by the parent SubjectLayout.
// Data is mocked until GET /api/subjects/:id/papers is wired to MongoDB.

// ── Sub-components ────────────────────────────────────────────────────────────

function TopicTag({ label }: { label: string }) {
  return (
    <span className="rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
      {label}
    </span>
  )
}

// ── MobileQuestionRow — accordion item for small screens ─────────────────────

function MobileQuestionRow({
  question: q,
  upvoted,
  onOpen,
  onUpvote,
}: {
  question: IQuestion
  upvoted: boolean
  onOpen: () => void
  onUpvote: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="bg-background">
      {/* Collapsed header — always visible */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-75 hover:bg-muted/30"
      >
        <span className="mt-0.5 shrink-0 font-mono text-xs text-muted-foreground">{q.number}</span>
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-sm leading-snug text-foreground line-clamp-2">{q.body}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <ExamBadge type={q.examType} />
            <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
              {q.year}
            </span>
            <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
              {q.marks}m
            </span>
            {q.hasSolution && (
              <span className="flex items-center gap-1 text-[10px] font-medium text-primary">
                <Sparkles className="size-2.5" /> Solution
              </span>
            )}
          </div>
        </div>
        <ChevronDown className={cn(
          'mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-100',
          expanded && 'rotate-180'
        )} />
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-border bg-muted/20 px-4 py-3">
          {/* Topics */}
          {q.topics.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1">
              {q.topics.map((t) => <TopicTag key={t} label={t} />)}
            </div>
          )}
          {/* Full question text */}
          <p className="mb-3 text-sm leading-relaxed text-foreground">{q.body}</p>
          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={(e) => { e.stopPropagation(); onOpen() }}
              className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors duration-75 hover:bg-[var(--primary-hover)]"
            >
              <Sparkles className="size-3" />
              View solution
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onUpvote() }}
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-75',
                upvoted
                  ? 'border-accent-border bg-accent text-primary'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              )}
            >
              <ThumbsUp className={cn('size-3', upvoted && 'fill-current')} />
              {q.upvotes + (upvoted ? 1 : 0)}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function PYQsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)

  const [allQuestions, setAllQuestions] = useState<IQuestion[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setIsLoading(true)

    fetchSubjectQuestions(id)
      .then((data) => {
        if (!alive) return
        setAllQuestions(data)
        setError(null)
      })
      .catch((error: any) => {
        if (!alive) return
        setAllQuestions([])
        setError(error.message ?? 'Failed to load questions')
      })
      .finally(() => {
        if (alive) setIsLoading(false)
      })

    return () => { alive = false }
  }, [id])

  const allYears     = [...new Set(allQuestions.map((q) => q.year))].sort((a, b) => b - a)

  // ── Filter state ─────────────────────────────────────────────────────────────
  const [activeYears, setActiveYears] = useState<number[]>([])
  const [activeTypes, setActiveTypes] = useState<ExamType[]>([])

  const toggleYear = useCallback((y: number) => {
    setActiveYears((prev) => prev.includes(y) ? prev.filter((x) => x !== y) : [...prev, y])
  }, [])

  const toggleType = useCallback((t: ExamType) => {
    setActiveTypes((prev) => prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t])
  }, [])

  const filtered = allQuestions.filter((q) => {
    const yearOk = activeYears.length === 0 || activeYears.includes(q.year)
    const typeOk = activeTypes.length === 0 || activeTypes.includes(q.examType)
    return yearOk && typeOk
  })

  // ── Solution panel state ──────────────────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [upvoted, setUpvoted]       = useState<Set<string>>(new Set())

  const selectedQuestion = filtered.find((q) => q.id === selectedId) ?? null
  const solution = null

  const handleRowClick = useCallback((q: IQuestion) => {
    setSelectedId((prev) => (prev === q.id ? null : q.id))
  }, [])

  const handleUpvote = useCallback((qId: string) => {
    setUpvoted((prev) => {
      const next = new Set(prev)
      next.has(qId) ? next.delete(qId) : next.add(qId)
      return next
    })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedId(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const panelOpen         = selectedQuestion !== null
  const activeFilterCount = activeYears.length + activeTypes.length


  return (
    <div className="flex flex-1 flex-col">

      {/* ── Filter bar — sticky below nav + tabs ─────────────────────────── */}
      <div className="sticky top-[104px] z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <Filter className="size-3" />
            Filter
          </div>
          <Separator orientation="vertical" className="h-4" />

          {EXAM_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => toggleType(t)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-75',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                activeTypes.includes(t)
                  ? 'bg-foreground text-background'
                  : 'bg-muted text-muted-foreground border border-border hover:bg-muted/80 hover:text-foreground'
              )}
            >
              {EXAM_TYPE_LABELS[t]}
            </button>
          ))}

          <Separator orientation="vertical" className="h-4" />

          {allYears.map((y) => (
            <button
              key={y}
              onClick={() => toggleYear(y)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-75',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                activeYears.includes(y)
                  ? 'bg-foreground text-background'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground'
              )}
            >
              {y}
            </button>
          ))}

          {activeFilterCount > 0 && (
            <>
              <Separator orientation="vertical" className="h-4" />
              <button
                onClick={() => { setActiveYears([]); setActiveTypes([]) }}
                className="text-xs font-medium text-primary transition-colors duration-75 hover:underline"
              >
                Clear ({activeFilterCount})
              </button>
            </>
          )}

          <div className="ml-auto text-xs text-muted-foreground">
            {filtered.length} of {allQuestions.length} questions
          </div>
        </div>
      </div>

      {/* ── Main content ─────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center py-20 text-sm text-muted-foreground">
          Loading questions...
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center py-20 text-sm text-destructive">
          {error}
        </div>
      ) : (
      <div className="flex flex-1">

        {/* ── Mobile accordion (hidden sm+) ──────────────────────────────── */}
        {!panelOpen && (
          <div className="flex-1 divide-y divide-border sm:hidden">
            {filtered.map((q) => (
              <MobileQuestionRow
                key={q.id}
                question={q}
                upvoted={upvoted.has(q.id)}
                onOpen={() => handleRowClick(q)}
                onUpvote={() => handleUpvote(q.id)}
              />
            ))}
            {filtered.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <BookOpen className="mb-3 size-7 text-muted-foreground/40" />
                <p className="text-sm font-medium text-muted-foreground">No questions match your filters</p>
                <button
                  onClick={() => { setActiveYears([]); setActiveTypes([]) }}
                  className="mt-2 text-xs font-medium text-primary hover:underline"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Desktop table (hidden on mobile) ───────────────────────────── */}
        <div className={cn(
          'flex-1 overflow-x-auto transition-colors duration-100',
          panelOpen ? 'hidden lg:block lg:w-[58%] lg:flex-none' : 'hidden sm:block w-full'
        )}>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="w-10 px-4 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Q</th>
                <th className="px-4 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Question</th>
                <th className="hidden w-40 px-4 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground md:table-cell">Topics</th>
                <th className="w-14 px-3 py-2.5 text-center font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Year</th>
                <th className="w-16 px-3 py-2.5 text-center font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Type</th>
                <th className="w-12 px-3 py-2.5 text-center font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Marks</th>
                <th className="w-16 px-3 py-2.5 text-center font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">↑</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((q) => {
                const isSelected = selectedId === q.id
                return (
                  <tr
                    key={q.id}
                    onClick={() => handleRowClick(q)}
                    className={cn(
                      'cursor-pointer transition-colors duration-75',
                      isSelected ? 'border-l-2 border-l-primary bg-accent' : 'hover:bg-muted/30'
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{q.number}</td>
                    <td className="px-4 py-3">
                      <p className="line-clamp-2 text-sm leading-snug text-foreground">{q.body}</p>
                      {q.hasSolution && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-primary">
                          <Sparkles className="size-2.5" />
                          Solution available
                        </span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {q.topics.slice(0, 2).map((t) => <TopicTag key={t} label={t} />)}
                        {q.topics.length > 2 && (
                          <span className="text-[10px] text-muted-foreground">+{q.topics.length - 2}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-xs text-muted-foreground">{q.year}</td>
                    <td className="px-3 py-3 text-center"><ExamBadge type={q.examType} /></td>
                    <td className="px-3 py-3 text-center font-mono text-xs font-medium text-foreground">{q.marks}</td>
                    <td className="px-3 py-3 text-center">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleUpvote(q.id) }}
                        aria-label="Upvote question"
                        className={cn(
                          'mx-auto flex items-center justify-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium',
                          'transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          upvoted.has(q.id) ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <ThumbsUp className={cn('size-3', upvoted.has(q.id) && 'fill-current')} />
                        <span>{q.upvotes + (upvoted.has(q.id) ? 1 : 0)}</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <BookOpen className="mb-3 size-8 text-muted-foreground/40" />
              <p className="text-sm font-medium text-muted-foreground">No questions match your filters</p>
              <button
                onClick={() => { setActiveYears([]); setActiveTypes([]) }}
                className="mt-2 text-xs font-medium text-primary hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>

        {/* Solution panel */}
        {panelOpen && selectedQuestion && (
          <div className="w-full lg:w-[42%] lg:flex-none">
            <div className="sticky top-[152px] h-[calc(100vh-152px)] overflow-hidden">
              <SolutionPanel
                question={selectedQuestion}
                solution={solution}
                upvoted={upvoted.has(selectedQuestion.id)}
                onUpvote={() => handleUpvote(selectedQuestion.id)}
                onClose={() => setSelectedId(null)}
              />
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  )
}
