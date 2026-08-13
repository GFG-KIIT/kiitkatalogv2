'use client'

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Trash2 } from 'lucide-react'

export interface NotesSetItem {
    id: string
    subject_id: string
    subject_admin_name: string
    subject_display_name: string
    display_name: string
    note_count: number
    updatedAt: string
}

interface NoteTableProps {
    sets: NotesSetItem[]
    onEdit: (set: NotesSetItem) => void
    onDelete: (set: NotesSetItem) => void
    onSetRenamed?: (setId: string) => void
    loading?: boolean
    deletingId?: string
}

// ── Inline rename input ──────────────────────────────────────────────────────

function RenameInput({
    value,
    onSave,
    onCancel,
}: {
    value: string
    onSave: (newName: string) => void
    onCancel: () => void
}) {
    const [draft, setDraft] = useState(value)
    const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
    }, [])

    const handleSave = () => {
        const trimmed = draft.trim()
        if (trimmed && trimmed !== value) {
            onSave(trimmed)
        } else {
            onCancel()
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') handleSave()
        if (e.key === 'Escape') onCancel()
    }

    return (
        <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={handleSave}
            onKeyDown={handleKeyDown}
            className="w-full rounded border border-primary bg-background px-2 py-1 text-sm font-medium text-foreground outline-none ring-1 ring-primary/30"
        />
    )
}

// ── Component ────────────────────────────────────────────────────────────────

export function NoteTable({ sets, onEdit, onDelete, onSetRenamed, loading, deletingId }: NoteTableProps) {
    const [renamingId, setRenamingId] = useState<string | null>(null)

    const handleRename = async (setId: string, newName: string) => {
        setRenamingId(null)
        try {
            await fetch(`/api/admin/notes-sets/${setId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ display_name: newName }),
            })
            onSetRenamed?.(setId)
        } catch {
            // Refetch on failure so the table shows the original name
            onSetRenamed?.(setId)
        }
    }

    if (loading) {
        return (
            <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                Loading notes sets...
            </div>
        )
    }

    if (sets.length === 0) {
        return (
            <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                No notes sets found.
            </div>
        )
    }

    return (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-border bg-muted/40">
                            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Subject</th>
                            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Set Name</th>
                            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Notes</th>
                            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Updated</th>
                            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Actions</th>
                            <th className="px-4 py-3"></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {sets.map((set) => (
                            <tr key={set.id} className="hover:bg-muted/20 transition-colors duration-75">
                                <td className="px-4 py-3 text-muted-foreground max-w-[260px]">
                                    <div className="truncate font-medium text-foreground">
                                        {set.subject_admin_name}
                                    </div>
                                    {set.subject_display_name && (
                                        <div className="text-xs text-muted-foreground truncate">
                                            {set.subject_display_name}
                                        </div>
                                    )}
                                </td>
                                <td className="px-4 py-3 text-foreground font-medium max-w-[220px]">
                                    {renamingId === set.id ? (
                                        <RenameInput
                                            value={set.display_name}
                                            onSave={(newName) => handleRename(set.id, newName)}
                                            onCancel={() => setRenamingId(null)}
                                        />
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setRenamingId(set.id)}
                                            className="group flex items-center gap-1.5 text-left"
                                            title="Click to rename"
                                        >
                                            <span className="truncate">{set.display_name}</span>
                                            <svg
                                                className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-75"
                                                fill="none"
                                                stroke="currentColor"
                                                viewBox="0 0 24 24"
                                                strokeWidth={2}
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                                                />
                                            </svg>
                                        </button>
                                    )}
                                </td>
                                <td className="px-4 py-3">
                                    <span className="rounded bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">
                                        {set.note_count}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-muted-foreground text-xs">
                                    {new Date(set.updatedAt).toLocaleDateString(undefined, {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                    })}
                                </td>
                                <td className="px-4 py-3">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => onEdit(set)}
                                        className="h-7 text-xs"
                                    >
                                        Edit
                                    </Button>
                                </td>
                                <td className="px-4 py-3">
                                    <button
                                        type="button"
                                        onClick={() => onDelete(set)}
                                        disabled={deletingId === set.id}
                                        title="Delete this notes set"
                                        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-75 hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                                    >
                                        {deletingId === set.id
                                            ? <span className="text-[10px]">…</span>
                                            : <Trash2 className="size-3.5" />}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}