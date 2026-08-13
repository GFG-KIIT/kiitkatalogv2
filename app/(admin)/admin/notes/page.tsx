'use client'

import { useEffect, useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { NoteTable, type NotesSetItem } from '@/app/(admin)/_components/NoteTable'
import EditModal from '@/app/(admin)/_components/EditModal'
import UploadModal from '@/app/(admin)/_components/UploadModal'

// ── Types ────────────────────────────────────────────────────────────────

interface ApiResponse<T> {
    success: boolean
    data?: T
    error?: string
}

// ── Component ────────────────────────────────────────────────────────────

export default function AdminNotesPage() {
    const [sets, setSets] = useState<NotesSetItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [deletingSetId, setDeletingSetId] = useState<string | null>(null)

    // Modals
    const [uploadOpen, setUploadOpen] = useState(false)
    const [editSetId, setEditSetId] = useState<string | null>(null)

    // ── Fetch notes sets ──────────────────────────────────────────────────
    const fetchSets = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const response = await fetch('/api/admin/notes-sets')
            const result = (await response.json()) as ApiResponse<NotesSetItem[]>
            if (!response.ok || !result.success) {
                setError(result.error || 'Unable to load notes sets')
                setSets([])
            } else {
                setSets(result.data ?? [])
            }
        } catch {
            setError('Unable to load notes sets')
        } finally {
            setLoading(false)
        }
    }, [])

    const handleDelete = async (set: NotesSetItem) => {
        if (!confirm(`Delete "${set.display_name}" and all ${set.note_count} note(s)? This cannot be undone.`)) return
        setDeletingSetId(set.id)
        try {
            const res = await fetch(`/api/admin/notes-sets/${set.id}`, { method: 'DELETE' })
            const result = await res.json()
            if (!result.success) {
                setError(result.error || 'Failed to delete notes set')
            } else {
                await fetchSets()
            }
        } catch {
            setError('Failed to delete notes set')
        } finally {
            setDeletingSetId(null)
        }
    }

    useEffect(() => {
        fetchSets()
    }, [fetchSets])

    return (
        <div className="min-h-full bg-background px-6 py-6">
            {/* ── Header ────────────────────────────────────────────────────── */}
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-lg font-bold tracking-tight text-foreground">
                        Notes Management
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        Upload and manage grouped sets of notes and PPTs.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button onClick={fetchSets} variant="outline">
                        Refresh
                    </Button>
                    <Button onClick={() => setUploadOpen(true)}>
                        Upload Notes
                    </Button>
                </div>
            </div>

            {/* ── Error ─────────────────────────────────────────────────────── */}
            {error && !loading && (
                <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
                    {error}
                </div>
            )}

            {/* ── Loading ───────────────────────────────────────────────────── */}
            {loading && (
                <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                    Loading notes sets...
                </div>
            )}

            {/* ── Table ─────────────────────────────────────────────────────── */}
            {!loading && (
                <NoteTable
                    sets={sets}
                    onEdit={(set) => setEditSetId(set.id)}
                    onDelete={handleDelete}
                    onSetRenamed={fetchSets}
                    loading={loading}
                    deletingId={deletingSetId ?? undefined}
                />
            )}

            {/* ── Upload Modal ──────────────────────────────────────────────── */}
            {uploadOpen && (
                <UploadModal
                    onClose={() => setUploadOpen(false)}
                    onUploaded={fetchSets}
                />
            )}

            {/* ── Edit Modal ────────────────────────────────────────────────── */}
            {editSetId && (
                <EditModal
                    setId={editSetId}
                    onClose={() => setEditSetId(null)}
                    onSaved={fetchSets}
                />
            )}
        </div>
    )
}