'use client'

import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format-bytes'

interface RagBulkActionBarProps {
    selectedCount: number
    selectedBytes: number
    onMark: () => void
    onUnmark: () => void
    marking: boolean
    unmarking: boolean
}

// Confirm dialogs and the actual PATCH calls live in the page (matches
// admin/notes/page.tsx's handleDelete pattern) — this component only
// reports the current selection and forwards clicks.

export function RagBulkActionBar({
    selectedCount,
    selectedBytes,
    onMark,
    onUnmark,
    marking,
    unmarking,
}: RagBulkActionBarProps) {
    if (selectedCount === 0) return null

    const busy = marking || unmarking

    return (
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-foreground">
                {selectedCount} note{selectedCount === 1 ? '' : 's'} selected
                <span className="ml-2 font-normal text-muted-foreground">— {formatBytes(selectedBytes)} total</span>
            </p>
            <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onUnmark} disabled={busy}>
                    {unmarking ? 'Unmarking…' : 'Unmark'}
                </Button>
                <Button type="button" size="sm" onClick={onMark} disabled={busy}>
                    {marking ? 'Marking…' : 'Mark for processing'}
                </Button>
            </div>
        </div>
    )
}
