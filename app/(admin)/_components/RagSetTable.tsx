'use client'

import React from 'react'
import { ChevronDown, ChevronUp, AlertTriangle, RotateCcw, Loader2 } from 'lucide-react'
import { formatBytes } from '@/lib/format-bytes'

// ── Types ────────────────────────────────────────────────────────────────

export interface RagSetSummary {
    id: string
    subject_id: string | null
    subject_admin_name: string | null
    subject_display_name: string | null
    semesters: Array<{ id: string; semester_number: number; branch: string; school: string }>
    display_name: string
    note_count: number
    rag: {
        unmarked: { count: number; bytes: number }
        pending: { count: number; bytes: number }
        done: { count: number; bytes: number }
        ineligible: { count: number; totalBytes: number }
        null_size_count: number
        needs_attention_count: number
    }
    updatedAt: string
}

export interface RagNoteDetail {
    id: string
    title: string
    chapter: string
    file_type: string
    content_type: string
    status: string
    is_active: boolean
    eligible: boolean
    ineligible_reason: string | null
    rag_processing_status: 'unmarked' | 'pending' | 'done'
    file_size_bytes: number | null
    rag_attempts: number
    rag_last_error: string
    rag_claimed_at: string | null
    lease_state: 'none' | 'active' | 'stale'
    needs_attention: boolean
}

interface RagSetTableProps {
    sets: RagSetSummary[]
    expandedSetIds: Set<string>
    onToggleExpand: (setId: string) => void
    notesBySetId: Map<string, RagNoteDetail[]>
    notesLoadingSetIds: Set<string>
    selectedNoteIds: Set<string>
    onToggleNote: (noteId: string) => void
    onToggleSetSelectAll: (set: RagSetSummary) => void
    settingSelectionSetIds: Set<string>
    onResetNote: (noteId: string) => void
    resettingNoteIds: Set<string>
}

// ── Status badge styling ─────────────────────────────────────────────────
// Matches the platform's semantic-color badges (DESIGN.md: badge-green /
// badge-warning / badge-error / badge-default) — GFG green for the
// "succeeded" state, amber for in-flight, red for ineligible, zinc/muted
// for the neutral default. No new accent colours introduced.

function ragStatusBadge(status: RagNoteDetail['rag_processing_status']) {
    switch (status) {
        case 'done':
            return { label: 'Done', className: 'bg-primary/10 text-primary border-primary/20' }
        case 'pending':
            return {
                label: 'Pending',
                className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900',
            }
        case 'unmarked':
        default:
            return { label: 'Unmarked', className: 'bg-muted text-muted-foreground border-border' }
    }
}

function Badge({ label, className }: { label: string; className: string }) {
    return (
        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${className}`}>
            {label}
        </span>
    )
}

function formatSemesters(semesters: RagSetSummary['semesters']) {
    if (semesters.length === 0) return '—'
    return semesters.map((s) => `${s.branch} ${s.semester_number}`).join(', ')
}

// ── Component ────────────────────────────────────────────────────────────

export function RagSetTable({
    sets,
    expandedSetIds,
    onToggleExpand,
    notesBySetId,
    notesLoadingSetIds,
    selectedNoteIds,
    onToggleNote,
    onToggleSetSelectAll,
    settingSelectionSetIds,
    onResetNote,
    resettingNoteIds,
}: RagSetTableProps) {
    if (sets.length === 0) {
        return (
            <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                No notes sets match the current filters.
            </div>
        )
    }

    return (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                            <th className="px-3 py-3 w-8"></th>
                            <th className="px-3 py-3">Subject</th>
                            <th className="px-3 py-3">Semester(s)</th>
                            <th className="px-3 py-3">Notes</th>
                            <th className="px-3 py-3">Status</th>
                            <th className="px-3 py-3">Unmarked size</th>
                            <th className="px-3 py-3 w-8"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {sets.map((set) => {
                            const expanded = expandedSetIds.has(set.id)
                            const settingSelection = settingSelectionSetIds.has(set.id)
                            const canSelectAll = set.rag.unmarked.count > 0
                            const notes = notesBySetId.get(set.id)
                            const allEligibleSelected =
                                canSelectAll &&
                                !!notes &&
                                notes
                                    .filter((n) => n.rag_processing_status === 'unmarked' && n.eligible)
                                    .every((n) => selectedNoteIds.has(n.id))

                            return (
                                <React.Fragment key={set.id}>
                                    <tr className="transition-colors duration-75 hover:bg-muted/20">
                                        <td className="px-3 py-3">
                                            <input
                                                type="checkbox"
                                                checked={allEligibleSelected}
                                                disabled={!canSelectAll || settingSelection}
                                                onChange={() => onToggleSetSelectAll(set)}
                                                title="Select all unmarked, eligible notes in this set"
                                                className="size-3.5 accent-primary disabled:opacity-40"
                                            />
                                        </td>
                                        <td className="px-3 py-3 max-w-[220px]">
                                            <div className="truncate font-medium text-foreground">
                                                {set.subject_admin_name ?? '—'}
                                            </div>
                                            <div className="truncate text-xs text-muted-foreground">
                                                {set.display_name}
                                            </div>
                                        </td>
                                        <td className="px-3 py-3 text-xs text-muted-foreground">
                                            {formatSemesters(set.semesters)}
                                        </td>
                                        <td className="px-3 py-3 text-xs text-muted-foreground">{set.note_count}</td>
                                        <td className="px-3 py-3">
                                            <div className="flex flex-wrap items-center gap-1">
                                                {set.rag.unmarked.count > 0 && (
                                                    <Badge label={`${set.rag.unmarked.count} unmarked`} className={ragStatusBadge('unmarked').className} />
                                                )}
                                                {set.rag.pending.count > 0 && (
                                                    <Badge label={`${set.rag.pending.count} pending`} className={ragStatusBadge('pending').className} />
                                                )}
                                                {set.rag.done.count > 0 && (
                                                    <Badge label={`${set.rag.done.count} done`} className={ragStatusBadge('done').className} />
                                                )}
                                                {set.rag.ineligible.count > 0 && (
                                                    <Badge
                                                        label={`${set.rag.ineligible.count} ineligible`}
                                                        className="bg-destructive/10 text-destructive border-destructive/20"
                                                    />
                                                )}
                                                {set.rag.needs_attention_count > 0 && (
                                                    <span
                                                        title={`${set.rag.needs_attention_count} note(s) stuck at the retry cap`}
                                                        className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400"
                                                    >
                                                        <AlertTriangle className="size-3" />
                                                        <span className="text-[10px] font-medium">{set.rag.needs_attention_count}</span>
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-3 py-3 text-xs text-muted-foreground">
                                            {formatBytes(set.rag.unmarked.bytes)}
                                        </td>
                                        <td className="px-3 py-3">
                                            <button
                                                type="button"
                                                onClick={() => onToggleExpand(set.id)}
                                                aria-label={expanded ? 'Collapse' : 'Expand'}
                                                className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors duration-75 hover:bg-muted hover:text-foreground"
                                            >
                                                {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                                            </button>
                                        </td>
                                    </tr>

                                    {expanded && (
                                        <tr className="bg-muted/5">
                                            <td colSpan={7} className="px-3 pb-4 pt-1">
                                                {notesLoadingSetIds.has(set.id) && (
                                                    <div className="px-2 py-3 text-xs text-muted-foreground">Loading notes…</div>
                                                )}
                                                {!notesLoadingSetIds.has(set.id) && notes && (
                                                    <ExpandedNotes
                                                        notes={notes}
                                                        selectedNoteIds={selectedNoteIds}
                                                        onToggleNote={onToggleNote}
                                                        onResetNote={onResetNote}
                                                        resettingNoteIds={resettingNoteIds}
                                                    />
                                                )}
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            )
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

// ── Expanded per-set note list ───────────────────────────────────────────

function ExpandedNotes({
    notes,
    selectedNoteIds,
    onToggleNote,
    onResetNote,
    resettingNoteIds,
}: {
    notes: RagNoteDetail[]
    selectedNoteIds: Set<string>
    onToggleNote: (noteId: string) => void
    onResetNote: (noteId: string) => void
    resettingNoteIds: Set<string>
}) {
    if (notes.length === 0) {
        return <div className="px-2 py-3 text-xs text-muted-foreground">No notes in this set.</div>
    }

    return (
        <div className="overflow-hidden rounded-md border border-border">
            <table className="w-full text-xs">
                <thead>
                    <tr className="border-b border-border bg-muted/30 text-left text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                        <th className="px-3 py-2 w-8"></th>
                        <th className="px-3 py-2">Title</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Size</th>
                        <th className="px-3 py-2">Attempts</th>
                        <th className="px-3 py-2"></th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border">
                    {notes.map((note) => {
                        // 'pending' is always selectable regardless of eligibility — the
                        // unmark route only checks lease state, not eligibility, so a note
                        // that was marked and later turned ineligible (e.g. rejected via
                        // content moderation) must still be unmarkable as a recovery path.
                        // Only 'done' (terminal) and 'unmarked' + ineligible (nothing to
                        // mark, nothing to unmark) lock the checkbox.
                        const isDone = note.rag_processing_status === 'done'
                        const isUnmarkedIneligible = note.rag_processing_status === 'unmarked' && !note.eligible
                        const isPendingIneligible = note.rag_processing_status === 'pending' && !note.eligible
                        const disabled = isDone || isUnmarkedIneligible

                        const checkboxTooltip = isDone
                            ? 'already processed'
                            : isUnmarkedIneligible
                            ? note.ineligible_reason ?? 'ineligible'
                            : undefined

                        const badge = ragStatusBadge(note.rag_processing_status)
                        const resetting = resettingNoteIds.has(note.id)

                        return (
                            <tr
                                key={note.id}
                                className={`transition-colors duration-75 ${disabled ? 'opacity-50' : 'hover:bg-muted/20'}`}
                            >
                                <td className="px-3 py-2">
                                    <input
                                        type="checkbox"
                                        checked={selectedNoteIds.has(note.id)}
                                        disabled={disabled}
                                        onChange={() => onToggleNote(note.id)}
                                        title={checkboxTooltip}
                                        className="size-3.5 accent-primary disabled:opacity-40"
                                    />
                                </td>
                                <td className="px-3 py-2 max-w-[280px]">
                                    <div className="flex items-center gap-1.5">
                                        <span className="truncate font-medium text-foreground" title={checkboxTooltip}>
                                            {note.title}
                                        </span>
                                        {isPendingIneligible && (
                                            <span
                                                title={`Pending but now ineligible: ${note.ineligible_reason ?? 'ineligible'}`}
                                                className="shrink-0 text-amber-600 dark:text-amber-400"
                                            >
                                                <AlertTriangle className="size-3" />
                                            </span>
                                        )}
                                    </div>
                                </td>
                                <td className="px-3 py-2">
                                    <div className="flex items-center gap-1.5">
                                        <Badge label={badge.label} className={badge.className} />
                                        {note.needs_attention && (
                                            <span title="Stuck at the retry cap" className="text-amber-600 dark:text-amber-400">
                                                <AlertTriangle className="size-3" />
                                            </span>
                                        )}
                                    </div>
                                </td>
                                <td className="px-3 py-2 text-muted-foreground">{formatBytes(note.file_size_bytes)}</td>
                                <td className="px-3 py-2 text-muted-foreground">{note.rag_attempts}</td>
                                <td className="px-3 py-2">
                                    {note.needs_attention && (
                                        <button
                                            type="button"
                                            onClick={() => onResetNote(note.id)}
                                            disabled={resetting}
                                            title="Reset attempts and re-queue this note"
                                            className="flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-700 transition-colors duration-75 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-400"
                                        >
                                            {resetting ? <Loader2 className="size-3 animate-spin" /> : <RotateCcw className="size-3" />}
                                            Reset
                                        </button>
                                    )}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}
