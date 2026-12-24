'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { RagSetTable, type RagSetSummary, type RagNoteDetail } from '@/app/(admin)/_components/RagSetTable'
import { RagBulkActionBar } from '@/app/(admin)/_components/RagBulkActionBar'
import { formatBytes } from '@/lib/format-bytes'

// ── Types ────────────────────────────────────────────────────────────────

interface ApiResponse<T> {
    success: boolean
    data?: T
    error?: string
}

interface MutationResult {
    noteId: string
    ok: boolean
    reason: string | null
}

interface MutationResponse {
    results: MutationResult[]
    summary: { rejected: number; totalBytes: number; [key: string]: number }
}

type StatusFilter = '' | 'unmarked' | 'pending' | 'done'

const inputClass =
    'rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors duration-75'

// ── Component ────────────────────────────────────────────────────────────

export default function AdminRagPage() {
    const [sets, setSets] = useState<RagSetSummary[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    // ── Filters — wired to real server query params, not client-side ──────
    const [search, setSearch] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('')

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(search.trim()), 350)
        return () => clearTimeout(t)
    }, [search])

    // ── Expand/collapse + per-set notes cache ──────────────────────────────
    const [expandedSetIds, setExpandedSetIds] = useState<Set<string>>(new Set())
    const [notesBySetId, setNotesBySetId] = useState<Map<string, RagNoteDetail[]>>(new Map())
    const [notesLoadingSetIds, setNotesLoadingSetIds] = useState<Set<string>>(new Set())
    const [settingSelectionSetIds, setSettingSelectionSetIds] = useState<Set<string>>(new Set())

    // ── Selection (shared between set-level "select all" and note rows) ───
    const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set())

    // ── Bulk action / reset state ──────────────────────────────────────────
    const [marking, setMarking] = useState(false)
    const [unmarking, setUnmarking] = useState(false)
    const [resettingNoteIds, setResettingNoteIds] = useState<Set<string>>(new Set())
    const [actionNotice, setActionNotice] = useState<{
        type: 'error' | 'info'
        message: string
        rejections?: MutationResult[]
    } | null>(null)

    // ── Fetch sets ──────────────────────────────────────────────────────────
    const fetchSets = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const params = new URLSearchParams()
            if (debouncedSearch) params.set('search', debouncedSearch)
            if (statusFilter) params.set('status', statusFilter)
            const qs = params.toString()

            const response = await fetch(`/api/admin/rag/sets${qs ? `?${qs}` : ''}`)
            const result = (await response.json()) as ApiResponse<RagSetSummary[]>
            if (!response.ok || !result.success) {
                setError(result.error || 'Unable to load RAG sets')
                setSets([])
            } else {
                setSets(result.data ?? [])
            }
        } catch {
            setError('Unable to load RAG sets')
        } finally {
            setLoading(false)
        }
    }, [debouncedSearch, statusFilter])

    useEffect(() => {
        fetchSets()
    }, [fetchSets])

    // ── Fetch (or reuse cached) notes for one set ──────────────────────────
    const fetchNotesForSet = useCallback(
        async (setId: string, force = false): Promise<RagNoteDetail[]> => {
            if (!force && notesBySetId.has(setId)) return notesBySetId.get(setId)!

            setNotesLoadingSetIds((prev) => new Set(prev).add(setId))
            try {
                const res = await fetch(`/api/admin/rag/sets/${setId}/notes`)
                const result = await res.json()
                if (!res.ok || !result.success) {
                    setError(result.error || 'Unable to load notes')
                    return []
                }
                const notes: RagNoteDetail[] = result.data.notes
                setNotesBySetId((prev) => new Map(prev).set(setId, notes))
                return notes
            } catch {
                setError('Unable to load notes')
                return []
            } finally {
                setNotesLoadingSetIds((prev) => {
                    const next = new Set(prev)
                    next.delete(setId)
                    return next
                })
            }
        },
        [notesBySetId]
    )

    const toggleExpand = useCallback(
        (setId: string) => {
            setExpandedSetIds((prev) => {
                const next = new Set(prev)
                if (next.has(setId)) {
                    next.delete(setId)
                } else {
                    next.add(setId)
                    fetchNotesForSet(setId)
                }
                return next
            })
        },
        [fetchNotesForSet]
    )

    // ── Selection ────────────────────────────────────────────────────────────
    const toggleNote = useCallback((noteId: string) => {
        setSelectedNoteIds((prev) => {
            const next = new Set(prev)
            if (next.has(noteId)) next.delete(noteId)
            else next.add(noteId)
            return next
        })
    }, [])

    // Does NOT expand the row — fetches (or reuses cached) notes in the
    // background just to resolve which note IDs are unmarked + eligible.
    const toggleSetSelectAll = useCallback(
        async (set: RagSetSummary) => {
            setSettingSelectionSetIds((prev) => new Set(prev).add(set.id))
            try {
                const notes = await fetchNotesForSet(set.id)
                const eligibleUnmarkedIds = notes
                    .filter((n) => n.rag_processing_status === 'unmarked' && n.eligible)
                    .map((n) => n.id)

                setSelectedNoteIds((prev) => {
                    const allSelected =
                        eligibleUnmarkedIds.length > 0 && eligibleUnmarkedIds.every((id) => prev.has(id))
                    const next = new Set(prev)
                    if (allSelected) {
                        eligibleUnmarkedIds.forEach((id) => next.delete(id))
                    } else {
                        eligibleUnmarkedIds.forEach((id) => next.add(id))
                    }
                    return next
                })
            } finally {
                setSettingSelectionSetIds((prev) => {
                    const next = new Set(prev)
                    next.delete(set.id)
                    return next
                })
            }
        },
        [fetchNotesForSet]
    )

    const selectedBytes = useMemo(() => {
        let total = 0
        for (const notes of notesBySetId.values()) {
            for (const note of notes) {
                if (selectedNoteIds.has(note.id)) total += note.file_size_bytes ?? 0
            }
        }
        return total
    }, [notesBySetId, selectedNoteIds])

    // ── Refresh sets + any currently-expanded sets' notes after a mutation ──
    const refreshAfterMutation = useCallback(async () => {
        await fetchSets()
        await Promise.all(Array.from(expandedSetIds).map((id) => fetchNotesForSet(id, true)))
    }, [fetchSets, fetchNotesForSet, expandedSetIds])

    const reportMutationOutcome = (verb: string, data: MutationResponse, succeededKey: string) => {
        const succeeded = data.summary[succeededKey] ?? 0
        if (data.summary.rejected > 0) {
            setActionNotice({
                type: 'info',
                message: `${verb} ${succeeded} note(s). ${data.summary.rejected} rejected — see below.`,
                rejections: data.results.filter((r) => !r.ok),
            })
        } else {
            setActionNotice(null)
        }
    }

    // ── Bulk mark ────────────────────────────────────────────────────────────
    const handleMark = async () => {
        const count = selectedNoteIds.size
        if (count === 0) return
        const bytesLabel = formatBytes(selectedBytes)
        if (
            !confirm(
                `Mark ${count} note${count === 1 ? '' : 's'} for processing? This will queue ${bytesLabel} of documents.`
            )
        ) {
            return
        }

        setMarking(true)
        setActionNotice(null)
        try {
            const res = await fetch('/api/admin/rag/notes', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ noteIds: Array.from(selectedNoteIds) }),
            })
            const result = await res.json()
            if (!res.ok || !result.success) {
                setActionNotice({ type: 'error', message: result.error || 'Failed to mark notes' })
                return
            }
            reportMutationOutcome('Marked', result.data, 'marked')
            setSelectedNoteIds(new Set())
            await refreshAfterMutation()
        } catch {
            setActionNotice({ type: 'error', message: 'Network error while marking notes' })
        } finally {
            setMarking(false)
        }
    }

    // ── Bulk unmark (reversible, no confirm) ────────────────────────────────
    const handleUnmark = async () => {
        const count = selectedNoteIds.size
        if (count === 0) return

        setUnmarking(true)
        setActionNotice(null)
        try {
            const res = await fetch('/api/admin/rag/notes/unmark', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ noteIds: Array.from(selectedNoteIds) }),
            })
            const result = await res.json()
            if (!res.ok || !result.success) {
                setActionNotice({ type: 'error', message: result.error || 'Failed to unmark notes' })
                return
            }
            reportMutationOutcome('Unmarked', result.data, 'unmarked')
            setSelectedNoteIds(new Set())
            await refreshAfterMutation()
        } catch {
            setActionNotice({ type: 'error', message: 'Network error while unmarking notes' })
        } finally {
            setUnmarking(false)
        }
    }

    // ── Single-note reset (stuck at retry cap) ──────────────────────────────
    const handleResetNote = async (noteId: string) => {
        setResettingNoteIds((prev) => new Set(prev).add(noteId))
        setActionNotice(null)
        try {
            const res = await fetch('/api/admin/rag/notes/reset', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ noteIds: [noteId] }),
            })
            const result = await res.json()
            if (!res.ok || !result.success) {
                setActionNotice({ type: 'error', message: result.error || 'Failed to reset note' })
                return
            }
            reportMutationOutcome('Reset', result.data, 'reset')
            await refreshAfterMutation()
        } catch {
            setActionNotice({ type: 'error', message: 'Network error while resetting note' })
        } finally {
            setResettingNoteIds((prev) => {
                const next = new Set(prev)
                next.delete(noteId)
                return next
            })
        }
    }

    return (
        <div className="min-h-full bg-background px-6 py-6">
            {/* ── Header ────────────────────────────────────────────────────── */}
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-lg font-bold tracking-tight text-foreground">RAG Management</h1>
                    <p className="text-xs text-muted-foreground">
                        Mark notes for ingestion, review pipeline status, and recover stuck documents.
                    </p>
                </div>
                <Button onClick={fetchSets} variant="outline">
                    Refresh
                </Button>
            </div>

            {/* ── Filters ───────────────────────────────────────────────────── */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by subject or set name…"
                    className={`${inputClass} sm:w-72`}
                />
                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                    className={inputClass}
                >
                    <option value="">All statuses</option>
                    <option value="unmarked">Has unmarked</option>
                    <option value="pending">Has pending</option>
                    <option value="done">Has done</option>
                </select>
            </div>

            {/* ── Bulk action bar ───────────────────────────────────────────── */}
            <RagBulkActionBar
                selectedCount={selectedNoteIds.size}
                selectedBytes={selectedBytes}
                onMark={handleMark}
                onUnmark={handleUnmark}
                marking={marking}
                unmarking={unmarking}
            />

            {/* ── Load error ────────────────────────────────────────────────── */}
            {error && !loading && (
                <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
                    {error}
                </div>
            )}

            {/* ── Action notice (rejections / errors from mark/unmark/reset) ── */}
            {actionNotice && (
                <div
                    className={`mb-4 rounded-lg border p-4 text-sm ${
                        actionNotice.type === 'error'
                            ? 'border-destructive/30 bg-destructive/5 text-destructive'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-400'
                    }`}
                >
                    <p className="font-medium">{actionNotice.message}</p>
                    {actionNotice.rejections && actionNotice.rejections.length > 0 && (
                        <ul className="mt-2 space-y-0.5 text-xs">
                            {actionNotice.rejections.map((r) => (
                                <li key={r.noteId} className="font-mono">
                                    {r.noteId}: {r.reason}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {/* ── Loading ───────────────────────────────────────────────────── */}
            {loading && (
                <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                    Loading RAG sets...
                </div>
            )}

            {/* ── Table ─────────────────────────────────────────────────────── */}
            {!loading && !error && (
                <RagSetTable
                    sets={sets}
                    expandedSetIds={expandedSetIds}
                    onToggleExpand={toggleExpand}
                    notesBySetId={notesBySetId}
                    notesLoadingSetIds={notesLoadingSetIds}
                    selectedNoteIds={selectedNoteIds}
                    onToggleNote={toggleNote}
                    onToggleSetSelectAll={toggleSetSelectAll}
                    settingSelectionSetIds={settingSelectionSetIds}
                    onResetNote={handleResetNote}
                    resettingNoteIds={resettingNoteIds}
                />
            )}
        </div>
    )
}
