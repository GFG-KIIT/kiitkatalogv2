'use client'

import { useEffect, useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { X, Trash2, ChevronDown, ChevronUp } from 'lucide-react'

// ── Types ────────────────────────────────────────────────────────────────

interface NoteDetail {
    _id: string
    title: string
    chapter: string
    description?: string
    content_type: string
    file_type: string
    file_url: string
    r2StorageKey: string
    upvote_count: number
    status: string
    is_active: boolean
    createdAt: string
    updatedAt: string
}

interface NotesSetDetail {
    _id: string
    subject_id: { _id: string; admin_name: string; display_name: string }
    notes: NoteDetail[]
    display_name: string
}

interface EditModalProps {
    setId: string | null
    onClose: () => void
    onSaved: () => void
}

interface AddFileEntry {
    title: string
    chapter: string
    file: File | null
}

// ── Allowed edit fields ──────────────────────────────────────────────────

const EDITABLE_FIELDS = [
    'title', 'chapter', 'content_type', 'file_type',
    'file_url', 'r2StorageKey', 'status', 'is_active',
    'drive_file_id', 'drive_view_url',
] as const

// ── Input styling ────────────────────────────────────────────────────────

const inputClass =
    'w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors duration-75'

// ── Component ────────────────────────────────────────────────────────────

export default function EditModal({ setId, onClose, onSaved }: EditModalProps) {
    const [setData, setSetData] = useState<NotesSetDetail | null>(null)
    const [loading, setLoading] = useState(false)
    const [fetchError, setFetchError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)

    // ── Set-level rename ─────────────────────────────────────────────────
    const [setNameDraft, setSetNameDraft] = useState('')
    const [setNameDirty, setSetNameDirty] = useState(false)

    // ── Per-note dirty tracking ──────────────────────────────────────────
    const [dirtyFields, setDirtyFields] = useState<Map<string, Set<string>>>(new Map())
    const [formValues, setFormValues] = useState<Map<string, Record<string, any>>>(new Map())

    // ── Per-note deleting state ──────────────────────────────────────────
    const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null)

    // ── Add more files section ───────────────────────────────────────────
    const [addSectionOpen, setAddSectionOpen] = useState(false)
    const [addContentType, setAddContentType] = useState('teacher-material')
    const [addFileType, setAddFileType] = useState('pdf')
    const [addEntries, setAddEntries] = useState<AddFileEntry[]>([{ title: '', chapter: '', file: null }])
    const [addUploading, setAddUploading] = useState(false)
    const [addError, setAddError] = useState<string | null>(null)

    // ── Delete set confirmation ──────────────────────────────────────────
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
    const [deleteConfirmName, setDeleteConfirmName] = useState('')
    const [deleting, setDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState<string | null>(null)

    // ── Fetch set data ────────────────────────────────────────────────────
    const fetchSetData = useCallback(async () => {
        if (!setId) return
        setLoading(true)
        setFetchError(null)
        setSetNameDraft('')
        setSetNameDirty(false)
        setDirtyFields(new Map())
        setFormValues(new Map())

        try {
            const r = await fetch(`/api/admin/notes-sets/${setId}`)
            const result = await r.json()
            if (!result.success || !result.data) { setFetchError(result.error || 'Failed to load set'); return }
            const data = result.data as NotesSetDetail
            setSetData(data)
            setSetNameDraft(data.display_name)
            setSetNameDirty(false)

            const initialValues = new Map<string, Record<string, any>>()
            for (const note of data.notes) {
                initialValues.set(note._id, {
                    title: note.title,
                    chapter: note.chapter,
                    content_type: note.content_type,
                    file_type: note.file_type,
                    file_url: note.file_url,
                    r2StorageKey: note.r2StorageKey,
                    status: note.status,
                    is_active: note.is_active,
                    drive_file_id: '',
                    drive_view_url: '',
                })
            }
            setFormValues(initialValues)
        } catch {
            setFetchError('Network error')
        } finally {
            setLoading(false)
        }
    }, [setId])

    useEffect(() => { fetchSetData() }, [fetchSetData])

    // ── Mark a field as changed ───────────────────────────────────────────
    const updateNoteField = useCallback((noteId: string, field: string, value: any) => {
        setFormValues((prev) => {
            const next = new Map(prev)
            next.set(noteId, { ...(next.get(noteId) || {}), [field]: value })
            return next
        })
        setDirtyFields((prev) => {
            const next = new Map(prev)
            const dirty = new Set(next.get(noteId) || [])
            dirty.add(field)
            next.set(noteId, dirty)
            return next
        })
    }, [])

    // ── Save set-level + per-note changes ─────────────────────────────────
    const handleSave = async () => {
        if (!setId) return
        setSaving(true)
        setSaveError(null)

        const payload: Record<string, any> = {}

        const trimmedName = setNameDraft.trim()
        if (setNameDirty && trimmedName && setData && trimmedName !== setData.display_name) {
            payload.display_name = trimmedName
        }

        const updates: Array<{ note_id: string; fields_to_update: Record<string, any> }> = []
        for (const [noteId, dirty] of dirtyFields.entries()) {
            if (dirty.size === 0) continue
            const values = formValues.get(noteId)
            if (!values) continue
            const fields_to_update: Record<string, any> = {}
            for (const field of dirty) {
                if ((EDITABLE_FIELDS as readonly string[]).includes(field)) {
                    fields_to_update[field] = values[field]
                }
            }
            if (Object.keys(fields_to_update).length > 0) updates.push({ note_id: noteId, fields_to_update })
        }
        if (updates.length > 0) payload.updates = updates

        if (Object.keys(payload).length === 0) { setSaving(false); onClose(); return }

        try {
            const res = await fetch(`/api/admin/notes-sets/${setId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
            const result = await res.json()
            if (!result.success) { setSaveError(result.error || 'Failed to save changes'); return }
            onSaved()
            onClose()
        } catch {
            setSaveError('Network error while saving')
        } finally {
            setSaving(false)
        }
    }

    // ── Soft-delete a single note ─────────────────────────────────────────
    const handleDeleteNote = async (noteId: string) => {
        setDeletingNoteId(noteId)
        try {
            const res = await fetch(`/api/admin/notes/${noteId}`, { method: 'DELETE' })
            const result = await res.json()
            if (!result.success) { console.error('Failed to delete note'); return }
            // Update local state: mark note as inactive without full refetch
            setSetData((prev) => {
                if (!prev) return prev
                return {
                    ...prev,
                    notes: prev.notes.map((n) => n._id === noteId ? { ...n, is_active: false } : n),
                }
            })
        } catch {
            console.error('Network error deleting note')
        } finally {
            setDeletingNoteId(null)
        }
    }

    // ── Upload more files to this set ─────────────────────────────────────
    const uploadToR2 = async (file: File, index: number) => {
        const subjectCode = setData?.subject_id?.admin_name ?? ''
        const prefix = `notes_${subjectCode}_${addContentType}_${index + 1}`

        const urlRes = await fetch('/api/admin/upload/generate-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keyname_prefix: prefix, folder: 'notes' }),
        })
        if (!urlRes.ok) throw new Error('Failed to generate upload URL')
        const { presignedUrl, s3Key } = await urlRes.json()

        const uploadRes = await fetch(presignedUrl, {
            method: 'PUT',
            body: file,
            headers: { 'Content-Type': 'application/pdf' },
        })
        if (!uploadRes.ok) throw new Error(`R2 upload failed: ${uploadRes.status}`)
        return { r2StorageKey: s3Key, file_url: '' }
    }

    const handleAddFiles = async () => {
        if (!setId) return
        if (addEntries.some((e) => !e.title || !e.file)) { setAddError('Every entry needs a title and a file.'); return }
        setAddUploading(true)
        setAddError(null)
        try {
            const uploaded = await Promise.all(
                addEntries.map(async (entry, index) => {
                    const { r2StorageKey, file_url } = await uploadToR2(entry.file!, index)
                    return {
                        title: entry.title.trim(),
                        chapter: entry.chapter.trim(),
                        file_type: addFileType as 'pdf' | 'ppt' | 'pptx',
                        content_type: addContentType as 'teacher-material' | 'student-handwritten' | 'student-typed',
                        r2StorageKey,
                        file_url,
                        file_size_bytes: entry.file!.size,
                    }
                })
            )

            const res = await fetch('/api/admin/notes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ notes_set_id: setId, notes: uploaded }),
            })
            const result = await res.json()
            if (!res.ok || !result.success) { setAddError(result.error || 'Upload failed'); return }

            // Reload set data to show newly added notes
            await fetchSetData()
            setAddSectionOpen(false)
            setAddEntries([{ title: '', chapter: '', file: null }])
        } catch {
            setAddError('Upload failed — please try again.')
        } finally {
            setAddUploading(false)
        }
    }

    // ── Delete entire set ─────────────────────────────────────────────────
    const handleDeleteSet = async () => {
        if (!setId || !setData) return
        if (deleteConfirmName !== setData.display_name) { setDeleteError('Set name does not match.'); return }
        setDeleting(true)
        setDeleteError(null)
        try {
            const res = await fetch(`/api/admin/notes-sets/${setId}`, { method: 'DELETE' })
            const result = await res.json()
            if (!result.success) { setDeleteError(result.error || 'Failed to delete set'); return }
            onSaved()
            onClose()
        } catch {
            setDeleteError('Network error')
        } finally {
            setDeleting(false)
        }
    }

    if (!setId) return null

    const activeNotes = setData?.notes.filter((n) => n.is_active) ?? []
    const deletedNotes = setData?.notes.filter((n) => !n.is_active) ?? []

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
            <div
                className="relative flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg border border-border bg-card shadow-lg"
                onClick={(e) => e.stopPropagation()}
            >
                {/* ── Header ──────────────────────────────────────────────── */}
                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <div>
                        <h2 className="text-base font-semibold tracking-tight text-foreground">Edit Notes Set</h2>
                        {setData && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                                {setData.subject_id?.admin_name ?? '—'} &middot; {setData.display_name} &middot; {activeNotes.length} active note(s)
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-75 hover:bg-muted hover:text-foreground"
                        aria-label="Close"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {/* ── Body ────────────────────────────────────────────────── */}
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
                    {loading && <div className="py-8 text-center text-sm text-muted-foreground">Loading set data...</div>}
                    {fetchError && (
                        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{fetchError}</div>
                    )}

                    {/* ── Set rename ──────────────────────────────────────── */}
                    {setData && !loading && (
                        <label className="space-y-1 text-sm text-foreground">
                            <span className="font-medium">Set Name</span>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={setNameDraft}
                                    onChange={(e) => { setSetNameDraft(e.target.value); setSetNameDirty(true) }}
                                    className={inputClass}
                                    placeholder="Set display name"
                                />
                                {setNameDirty && <span className="text-[10px] text-primary font-medium self-center shrink-0">Edited</span>}
                            </div>
                            {setNameDirty && !setNameDraft.trim() && (
                                <p className="text-xs text-destructive mt-0.5">Name cannot be empty.</p>
                            )}
                        </label>
                    )}

                    {/* ── Active notes ─────────────────────────────────────── */}
                    {setData && !loading && activeNotes.map((note) => {
                        const values = formValues.get(note._id)
                        if (!values) return null
                        return (
                            <div key={note._id} className="rounded-md border border-border bg-muted/20 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-foreground uppercase tracking-wide">{note.title}</span>
                                    <div className="flex items-center gap-2">
                                        {dirtyFields.get(note._id)?.size ? (
                                            <span className="text-[10px] text-primary font-medium">
                                                {dirtyFields.get(note._id)!.size} field(s) changed
                                            </span>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteNote(note._id)}
                                            disabled={deletingNoteId === note._id}
                                            title="Remove this note from the set"
                                            className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors duration-75 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                                        >
                                            {deletingNoteId === note._id
                                                ? <span className="text-[10px]">…</span>
                                                : <Trash2 className="size-3.5" />}
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <label className="space-y-1 text-sm text-foreground">
                                        <span className="font-medium">Title</span>
                                        <input
                                            type="text"
                                            value={values.title || ''}
                                            onChange={(e) => updateNoteField(note._id, 'title', e.target.value)}
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className="space-y-1 text-sm text-foreground">
                                        <span className="font-medium">Chapter / Unit</span>
                                        <input
                                            type="text"
                                            value={values.chapter || ''}
                                            onChange={(e) => updateNoteField(note._id, 'chapter', e.target.value)}
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className="space-y-1 text-sm text-foreground">
                                        <span className="font-medium">Content Type</span>
                                        <select
                                            value={values.content_type || 'teacher-material'}
                                            onChange={(e) => updateNoteField(note._id, 'content_type', e.target.value)}
                                            className={inputClass}
                                        >
                                            <option value="teacher-material">Teacher Material</option>
                                            <option value="student-handwritten">Student Handwritten</option>
                                            <option value="student-typed">Student Typed</option>
                                        </select>
                                    </label>
                                    <label className="space-y-1 text-sm text-foreground">
                                        <span className="font-medium">File Type</span>
                                        <select
                                            value={values.file_type || 'pdf'}
                                            onChange={(e) => updateNoteField(note._id, 'file_type', e.target.value)}
                                            className={inputClass}
                                        >
                                            <option value="pdf">PDF</option>
                                            <option value="ppt">PPT</option>
                                            <option value="pptx">PPTX</option>
                                        </select>
                                    </label>
                                    <label className="space-y-1 text-sm text-foreground">
                                        <span className="font-medium">Status</span>
                                        <select
                                            value={values.status || 'approved'}
                                            onChange={(e) => updateNoteField(note._id, 'status', e.target.value)}
                                            className={inputClass}
                                        >
                                            <option value="approved">Approved</option>
                                            <option value="pending">Pending</option>
                                            <option value="rejected">Rejected</option>
                                        </select>
                                    </label>
                                </div>
                            </div>
                        )
                    })}

                    {/* ── Deleted notes (greyed out, at bottom) ────────────── */}
                    {setData && !loading && deletedNotes.length > 0 && (
                        <div className="space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                Deleted Notes ({deletedNotes.length})
                            </p>
                            {deletedNotes.map((note) => (
                                <div
                                    key={note._id}
                                    className="rounded-md border border-border/50 bg-muted/10 px-4 py-3 opacity-50"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-medium text-muted-foreground line-through">{note.title}</span>
                                        <span className="text-xs text-muted-foreground rounded bg-muted px-1.5 py-0.5">Deleted</span>
                                    </div>
                                    {note.chapter && (
                                        <p className="text-xs text-muted-foreground mt-0.5">{note.chapter}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* ── Add more files section ───────────────────────────── */}
                    {setData && !loading && (
                        <div className="rounded-md border border-border">
                            <button
                                type="button"
                                onClick={() => setAddSectionOpen((prev) => !prev)}
                                className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-foreground hover:bg-muted/30 transition-colors duration-75 rounded-md"
                            >
                                <span>Upload more files to this set</span>
                                {addSectionOpen ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
                            </button>

                            {addSectionOpen && (
                                <div className="border-t border-border px-4 py-4 space-y-3">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <label className="space-y-1 text-sm text-foreground">
                                            <span className="font-medium">Content Type</span>
                                            <select value={addContentType} onChange={(e) => setAddContentType(e.target.value)} className={inputClass}>
                                                <option value="teacher-material">Teacher Material</option>
                                                <option value="student-handwritten">Student Handwritten</option>
                                                <option value="student-typed">Student Typed</option>
                                            </select>
                                        </label>
                                        <label className="space-y-1 text-sm text-foreground">
                                            <span className="font-medium">File Type</span>
                                            <select value={addFileType} onChange={(e) => setAddFileType(e.target.value)} className={inputClass}>
                                                <option value="pdf">PDF</option>
                                                <option value="ppt">PPT</option>
                                                <option value="pptx">PPTX</option>
                                            </select>
                                        </label>
                                    </div>

                                    {addEntries.map((entry, index) => (
                                        <div key={index} className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs text-muted-foreground font-medium">File {index + 1}</span>
                                                {addEntries.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setAddEntries((prev) => prev.filter((_, i) => i !== index))}
                                                        className="text-xs text-destructive hover:underline"
                                                    >
                                                        Remove
                                                    </button>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                <label className="space-y-1 text-sm text-foreground">
                                                    <span className="font-medium">Title <span className="text-destructive">*</span></span>
                                                    <input
                                                        type="text"
                                                        value={entry.title}
                                                        onChange={(e) => setAddEntries((prev) => prev.map((en, i) => i === index ? { ...en, title: e.target.value } : en))}
                                                        placeholder="Note title"
                                                        className={inputClass}
                                                    />
                                                </label>
                                                <label className="space-y-1 text-sm text-foreground">
                                                    <span className="font-medium">Chapter / Unit</span>
                                                    <input
                                                        type="text"
                                                        value={entry.chapter}
                                                        onChange={(e) => setAddEntries((prev) => prev.map((en, i) => i === index ? { ...en, chapter: e.target.value } : en))}
                                                        placeholder="e.g. Unit 2"
                                                        className={inputClass}
                                                    />
                                                </label>
                                            </div>
                                            <div className="space-y-1 text-sm text-foreground">
                                                <span className="font-medium">File <span className="text-destructive">*</span></span>
                                                {entry.file ? (
                                                    <div className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-sm">
                                                        <span className="truncate text-green-500">✓ {entry.file.name}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setAddEntries((prev) => prev.map((en, i) => i === index ? { ...en, file: null } : en))}
                                                            className="ml-2 text-xs text-destructive hover:underline shrink-0"
                                                        >
                                                            Clear
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <input
                                                        type="file"
                                                        accept=".pdf,.ppt,.pptx"
                                                        onChange={(e) => {
                                                            const file = e.target.files?.[0] ?? null
                                                            if (file) {
                                                                const name = file.name.replace(/\.[^/.]+$/, '')
                                                                setAddEntries((prev) => prev.map((en, i) =>
                                                                    i === index ? { ...en, file, title: en.title || name } : en
                                                                ))
                                                            }
                                                        }}
                                                        className={inputClass}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    ))}

                                    <div className="flex items-center justify-between">
                                        <button
                                            type="button"
                                            onClick={() => setAddEntries((prev) => [...prev, { title: '', chapter: '', file: null }])}
                                            className="text-xs text-primary hover:underline"
                                        >
                                            + Add another file
                                        </button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleAddFiles}
                                            disabled={addUploading || addEntries.some((e) => !e.title || !e.file)}
                                        >
                                            {addUploading ? 'Uploading…' : `Upload ${addEntries.length} file(s)`}
                                        </Button>
                                    </div>

                                    {addError && (
                                        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{addError}</div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Delete set confirmation dialog ───────────────────── */}
                    {setData && !loading && deleteConfirmOpen && (
                        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 space-y-3">
                            <p className="text-sm font-semibold text-destructive">Delete this notes set?</p>
                            <p className="text-xs text-muted-foreground">
                                This permanently deletes <span className="font-medium text-foreground">{setData.display_name}</span> and all {setData.notes.length} note(s) in it. This action cannot be undone.
                            </p>
                            <p className="text-xs text-foreground">
                                Type <span className="font-mono font-semibold">{setData.display_name}</span> to confirm:
                            </p>
                            <input
                                type="text"
                                value={deleteConfirmName}
                                onChange={(e) => setDeleteConfirmName(e.target.value)}
                                placeholder={setData.display_name}
                                className={inputClass}
                            />
                            {deleteError && <p className="text-xs text-destructive">{deleteError}</p>}
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => { setDeleteConfirmOpen(false); setDeleteConfirmName(''); setDeleteError(null) }}
                                    disabled={deleting}
                                >
                                    Cancel
                                </Button>
                                <button
                                    type="button"
                                    onClick={handleDeleteSet}
                                    disabled={deleting || deleteConfirmName !== setData.display_name}
                                    className="inline-flex items-center rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground transition-colors duration-75 hover:bg-destructive/90 disabled:opacity-50"
                                >
                                    {deleting ? 'Deleting…' : 'Delete Set'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Footer ──────────────────────────────────────────────── */}
                <div className="border-t border-border px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        {!deleteConfirmOpen && setData && !loading && (
                            <button
                                type="button"
                                onClick={() => setDeleteConfirmOpen(true)}
                                className="flex items-center gap-1.5 text-xs text-destructive hover:underline transition-colors duration-75"
                            >
                                <Trash2 className="size-3.5" />
                                Delete Set
                            </button>
                        )}
                        {saveError && <p className="text-sm text-destructive">{saveError}</p>}
                    </div>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
                        <Button type="button" onClick={handleSave} disabled={saving || loading}>
                            {saving ? 'Saving...' : 'Save Changes'}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
