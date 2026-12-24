'use client'

import { useEffect, useState, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { X, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'

// ── Types ────────────────────────────────────────────────────────────────

interface Subject {
    _id: string
    admin_name: string
    display_name: string
    is_active?: boolean
}

interface FileEntry {
    title: string
    chapter: string
    file: File | null
}

type UploadPhase = 'idle' | 'uploading' | 'saving' | 'done' | 'error'

// Per-file upload progress
interface FileProgress {
    name: string
    status: 'pending' | 'uploading' | 'done' | 'error'
    percent: number // 0–100
}

interface UploadModalProps {
    onClose: () => void
    onUploaded: () => void
}

// ── Styling constants ─────────────────────────────────────────────────────

const inputClass =
    'w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors duration-75'

const labelClass = 'flex flex-col gap-1 text-sm text-foreground'

// ── Component ────────────────────────────────────────────────────────────

export default function UploadModal({ onClose, onUploaded }: UploadModalProps) {
    // ── Data ──────────────────────────────────────────────────────────────
    const [subjects, setSubjects] = useState<Subject[]>([])

    // ── Form fields ───────────────────────────────────────────────────────
    const [subjectId, setSubjectId] = useState('')
    const [subjectSearch, setSubjectSearch] = useState('')
    const [dropdownOpen, setDropdownOpen] = useState(false)
    const [displayName, setDisplayName] = useState('')
    const [contentType, setContentType] = useState('teacher-material')
    const [fileType, setFileType] = useState('pdf')
    const [fileEntries, setFileEntries] = useState<FileEntry[]>([
        { title: '', chapter: '', file: null },
    ])

    // ── Upload state ──────────────────────────────────────────────────────
    const [phase, setPhase] = useState<UploadPhase>('idle')
    const [fileProgress, setFileProgress] = useState<FileProgress[]>([])
    const [alertMessage, setAlertMessage] = useState<string | null>(null)

    // ── Load subjects on mount ────────────────────────────────────────────
    useEffect(() => {
        fetch('/api/admin/subjects')
            .then((r) => r.json())
            .then((d) => setSubjects(d.subjects ?? []))
    }, [])

    // ── Subject search filter ─────────────────────────────────────────────
    const filteredSubjects = useMemo(() => {
        if (!subjectSearch.trim()) return subjects
        const q = subjectSearch.toLowerCase()
        return subjects.filter(
            (s) =>
                s.admin_name.toLowerCase().includes(q) ||
                s.display_name.toLowerCase().includes(q)
        )
    }, [subjects, subjectSearch])

    const selectedSubject = subjects.find((s) => s._id === subjectId)

    const handleSelectSubject = (id: string) => {
        setSubjectId(id)
        setSubjectSearch('')
        setDropdownOpen(false)
    }

    // ── File entry helpers ────────────────────────────────────────────────
    const addEntry = () =>
        setFileEntries((prev) => [...prev, { title: '', chapter: '', file: null }])

    const removeEntry = (i: number) =>
        setFileEntries((prev) => prev.filter((_, idx) => idx !== i))

    const updateEntry = (i: number, patch: Partial<FileEntry>) =>
        setFileEntries((prev) =>
            prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e))
        )

    const handleMultiDrop = (files: FileList) => {
        setFileEntries(
            Array.from(files).map((f) => ({
                title: f.name.replace(/\.[^/.]+$/, ''),
                chapter: '',
                file: f,
            }))
        )
    }

    // ── Validation ────────────────────────────────────────────────────────
    const validate = (): string | null => {
        if (!subjectId) return 'Please select a subject.'
        if (!displayName.trim()) return 'Please enter a set display name.'
        if (fileEntries.length === 0) return 'Add at least one file.'
        for (let i = 0; i < fileEntries.length; i++) {
            if (!fileEntries[i].title.trim()) return `File ${i + 1}: title is required.`
            if (!fileEntries[i].file) return `File ${i + 1}: no file selected.`
        }
        return null
    }

    // ── Upload a single file to R2 via presigned URL ──────────────────────
    const uploadOneFile = async (
        file: File,
        index: number
    ): Promise<{ r2StorageKey: string; file_url: string }> => {
        const subjectCode = selectedSubject?.admin_name ?? subjectId
        const prefix = `notes_${subjectCode}_${contentType}_${index + 1}`

        // Mark as uploading
        setFileProgress((prev) =>
            prev.map((p, i) => (i === index ? { ...p, status: 'uploading', percent: 0 } : p))
        )

        const urlRes = await fetch('/api/admin/upload/generate-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keyname_prefix: prefix, folder: 'notes' }),
        })
        if (!urlRes.ok) throw new Error(`Failed to generate presigned URL for file ${index + 1}`)
        const { presignedUrl, s3Key } = await urlRes.json()

        // Upload via XHR so we get progress events
        await new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest()
            xhr.open('PUT', presignedUrl)
            xhr.setRequestHeader('Content-Type', 'application/octet-stream')

            xhr.upload.onprogress = (evt) => {
                if (evt.lengthComputable) {
                    const pct = Math.round((evt.loaded / evt.total) * 100)
                    setFileProgress((prev) =>
                        prev.map((p, i) => (i === index ? { ...p, percent: pct } : p))
                    )
                }
            }

            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    setFileProgress((prev) =>
                        prev.map((p, i) =>
                            i === index ? { ...p, status: 'done', percent: 100 } : p
                        )
                    )
                    resolve()
                } else {
                    setFileProgress((prev) =>
                        prev.map((p, i) => (i === index ? { ...p, status: 'error' } : p))
                    )
                    reject(new Error(`R2 upload failed (${xhr.status}) for file ${index + 1}`))
                }
            }

            xhr.onerror = () => {
                setFileProgress((prev) =>
                    prev.map((p, i) => (i === index ? { ...p, status: 'error' } : p))
                )
                reject(new Error(`Network error uploading file ${index + 1}`))
            }

            xhr.send(file)
        })

        return { r2StorageKey: s3Key, file_url: '' }
    }

    // ── Main submit handler ───────────────────────────────────────────────
    const handleCreate = async () => {
        const validationError = validate()
        if (validationError) { setAlertMessage(validationError); return }

        setAlertMessage(null)

        // Initialise progress state
        setFileProgress(
            fileEntries.map((e) => ({
                name: e.file!.name,
                status: 'pending',
                percent: 0,
            }))
        )
        setPhase('uploading')

        try {
            // Upload files sequentially (avoids hammering R2 with concurrent requests)
            const uploaded: Array<{
                title: string
                chapter: string
                file_type: string
                content_type: string
                r2StorageKey: string
                file_url: string
                file_size_bytes: number
            }> = []

            for (let i = 0; i < fileEntries.length; i++) {
                const entry = fileEntries[i]
                const { r2StorageKey, file_url } = await uploadOneFile(entry.file!, i)
                uploaded.push({
                    title: entry.title.trim(),
                    chapter: entry.chapter.trim(),
                    file_type: fileType,
                    content_type: contentType,
                    r2StorageKey,
                    file_url,
                    file_size_bytes: entry.file!.size,
                })
            }

            // Save to DB
            setPhase('saving')

            const res = await fetch('/api/admin/notes-sets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subject_id: subjectId,
                    display_name: displayName.trim(),
                    notes: uploaded,
                }),
            })

            const result = await res.json()
            if (!res.ok || !result.success) {
                setAlertMessage(result.error || 'Failed to save notes set. All files uploaded — please retry.')
                setPhase('error')
                return
            }

            setPhase('done')
            setTimeout(() => { onUploaded(); onClose() }, 1200)
        } catch (err: any) {
            setAlertMessage(err?.message ?? 'An unexpected error occurred.')
            setPhase('error')
        }
    }

    const isUploading = phase === 'uploading' || phase === 'saving'
    const isDone = phase === 'done'
    const allFilesHaveFile = fileEntries.every((e) => e.file !== null)

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div
                className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-border bg-card shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* ── Top alert banner (errors / info — always visible) ──── */}
                {alertMessage && (
                    <div className="flex items-start gap-3 rounded-t-lg border-b border-destructive/30 bg-destructive/10 px-5 py-3">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                        <p className="text-sm text-destructive">{alertMessage}</p>
                        <button
                            type="button"
                            onClick={() => setAlertMessage(null)}
                            className="ml-auto shrink-0 text-destructive/60 hover:text-destructive"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>
                )}

                {/* ── Header ──────────────────────────────────────────────── */}
                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <div>
                        <h2 className="text-base font-semibold tracking-tight text-foreground">
                            Create Notes Set
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            Upload a collection of notes for a subject
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isUploading}
                        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-75 hover:bg-muted hover:text-foreground disabled:opacity-40"
                        aria-label="Close"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {/* ── Body ────────────────────────────────────────────────── */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

                    {/* ── Subject — searchable ─────────────────────────────── */}
                    <div className={labelClass}>
                        <span className="font-medium">
                            Subject <span className="text-destructive">*</span>
                        </span>
                        <div className="relative">
                            <input
                                type="text"
                                placeholder="Search by subject name or code…"
                                value={
                                    dropdownOpen
                                        ? subjectSearch
                                        : selectedSubject
                                        ? `${selectedSubject.admin_name} (${selectedSubject.display_name})`
                                        : ''
                                }
                                onFocus={() => {
                                    setDropdownOpen(true)
                                    if (selectedSubject) setSubjectSearch('')
                                }}
                                onBlur={() => setTimeout(() => setDropdownOpen(false), 150)}
                                onChange={(e) => {
                                    setSubjectSearch(e.target.value)
                                    setSubjectId('')
                                }}
                                disabled={isUploading}
                                className={inputClass}
                            />
                            {dropdownOpen && (
                                <ul className="absolute top-full left-0 right-0 z-50 mt-1 max-h-52 overflow-y-auto rounded-md border border-border bg-card py-1 shadow-lg">
                                    {filteredSubjects.length === 0 ? (
                                        <li className="px-3 py-2 text-sm text-muted-foreground">
                                            No subjects found
                                        </li>
                                    ) : (
                                        filteredSubjects.map((s) => (
                                            <li
                                                key={s._id}
                                                onMouseDown={() => handleSelectSubject(s._id)}
                                                className={`flex items-center gap-2 cursor-pointer px-3 py-2 text-sm transition-colors duration-75 ${
                                                    s._id === subjectId
                                                        ? 'border-l-2 border-l-primary bg-primary/10 font-medium text-primary'
                                                        : 'hover:bg-muted/60 text-foreground'
                                                }`}
                                            >
                                                <span className="font-medium">{s.admin_name}</span>
                                                {s.display_name && (
                                                    <span className="truncate text-muted-foreground">
                                                        ({s.display_name})
                                                    </span>
                                                )}
                                            </li>
                                        ))
                                    )}
                                </ul>
                            )}
                        </div>
                    </div>

                    {/* ── Set display name ─────────────────────────────────── */}
                    <label className={labelClass}>
                        <span className="font-medium">
                            Set Name <span className="text-destructive">*</span>
                        </span>
                        <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="e.g. Unit 3 — Search Algorithms"
                            disabled={isUploading}
                            className={inputClass}
                        />
                    </label>

                    {/* ── Content type + file type ─────────────────────────── */}
                    <div className="grid grid-cols-2 gap-4">
                        <label className={labelClass}>
                            <span className="font-medium">Content Type</span>
                            <select
                                value={contentType}
                                onChange={(e) => setContentType(e.target.value)}
                                disabled={isUploading}
                                className={inputClass}
                            >
                                <option value="teacher-material">Teacher Material</option>
                                <option value="student-handwritten">Student Handwritten</option>
                                <option value="student-typed">Student Typed</option>
                            </select>
                        </label>
                        <label className={labelClass}>
                            <span className="font-medium">File Type</span>
                            <select
                                value={fileType}
                                onChange={(e) => setFileType(e.target.value)}
                                disabled={isUploading}
                                className={inputClass}
                            >
                                <option value="pdf">PDF</option>
                                <option value="ppt">PPT</option>
                                <option value="pptx">PPTX</option>
                            </select>
                        </label>
                    </div>

                    {/* ── File entries ─────────────────────────────────────── */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-foreground">
                                Files <span className="text-destructive">*</span>
                            </span>
                            {!isUploading && (
                                <button
                                    type="button"
                                    onClick={addEntry}
                                    className="text-xs text-primary hover:underline"
                                >
                                    + Add file
                                </button>
                            )}
                        </div>

                        {/* Bulk drop zone — shown when no files picked yet */}
                        {!allFilesHaveFile && !isUploading && (
                            <div className="rounded-md border border-dashed border-border bg-muted/20 p-4">
                                <label className="flex cursor-pointer flex-col items-center gap-1 py-2">
                                    <span className="text-sm text-primary hover:underline">
                                        Click to select one or more files
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        Selecting multiple files auto-creates one entry per file
                                    </span>
                                    <input
                                        type="file"
                                        accept=".pdf,.ppt,.pptx"
                                        multiple
                                        className="hidden"
                                        onChange={(e) => {
                                            if (e.target.files?.length) handleMultiDrop(e.target.files)
                                        }}
                                    />
                                </label>
                            </div>
                        )}

                        {fileEntries.map((entry, index) => (
                            <div
                                key={index}
                                className="rounded-md border border-border bg-muted/20 p-3 space-y-2"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-muted-foreground">
                                        File {index + 1}
                                        {entry.file && (
                                            <span className="ml-2 text-muted-foreground/70">
                                                — {(entry.file.size / 1024 / 1024).toFixed(1)} MB
                                            </span>
                                        )}
                                    </span>
                                    {fileEntries.length > 1 && !isUploading && (
                                        <button
                                            type="button"
                                            onClick={() => removeEntry(index)}
                                            className="text-xs text-destructive hover:underline"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <label className={labelClass}>
                                        <span className="font-medium text-xs">Title <span className="text-destructive">*</span></span>
                                        <input
                                            type="text"
                                            value={entry.title}
                                            onChange={(e) => updateEntry(index, { title: e.target.value })}
                                            placeholder="e.g. Unit 3 Notes"
                                            disabled={isUploading}
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className={labelClass}>
                                        <span className="font-medium text-xs">Chapter / Unit</span>
                                        <input
                                            type="text"
                                            value={entry.chapter}
                                            onChange={(e) => updateEntry(index, { chapter: e.target.value })}
                                            placeholder="e.g. Unit 3"
                                            disabled={isUploading}
                                            className={inputClass}
                                        />
                                    </label>
                                </div>

                                {/* File picker */}
                                {entry.file ? (
                                    <div className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-sm">
                                        <span className="truncate text-green-600 dark:text-green-400">
                                            ✓ {entry.file.name}
                                        </span>
                                        {!isUploading && (
                                            <button
                                                type="button"
                                                onClick={() => updateEntry(index, { file: null })}
                                                className="ml-2 shrink-0 text-xs text-destructive hover:underline"
                                            >
                                                Clear
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <input
                                        type="file"
                                        accept=".pdf,.ppt,.pptx"
                                        disabled={isUploading}
                                        onChange={(e) => {
                                            const f = e.target.files?.[0] ?? null
                                            if (f) {
                                                updateEntry(index, {
                                                    file: f,
                                                    title: entry.title || f.name.replace(/\.[^/.]+$/, ''),
                                                })
                                            }
                                        }}
                                        className={inputClass}
                                    />
                                )}

                                {/* Per-file upload progress bar */}
                                {phase !== 'idle' && fileProgress[index] && (
                                    <div className="space-y-1">
                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                            <div
                                                className={`h-full rounded-full transition-all duration-150 ${
                                                    fileProgress[index].status === 'error'
                                                        ? 'bg-destructive'
                                                        : fileProgress[index].status === 'done'
                                                        ? 'bg-green-500'
                                                        : 'bg-primary'
                                                }`}
                                                style={{ width: `${fileProgress[index].percent}%` }}
                                            />
                                        </div>
                                        <p className="text-[10px] text-muted-foreground">
                                            {fileProgress[index].status === 'pending' && 'Waiting…'}
                                            {fileProgress[index].status === 'uploading' && `Uploading… ${fileProgress[index].percent}%`}
                                            {fileProgress[index].status === 'done' && '✓ Uploaded'}
                                            {fileProgress[index].status === 'error' && '✗ Upload failed'}
                                        </p>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* ── Saving indicator ─────────────────────────────────── */}
                    {phase === 'saving' && (
                        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
                            <Loader2 className="size-4 animate-spin text-primary" />
                            Saving notes set to database…
                        </div>
                    )}

                    {/* ── Done indicator ───────────────────────────────────── */}
                    {phase === 'done' && (
                        <div className="flex items-center gap-2 rounded-md border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-700 dark:text-green-400">
                            <CheckCircle2 className="size-4 shrink-0" />
                            Notes set created successfully!
                        </div>
                    )}
                </div>

                {/* ── Footer ──────────────────────────────────────────────── */}
                <div className="border-t border-border px-6 py-4 flex items-center justify-end gap-3">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        disabled={isUploading}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        onClick={handleCreate}
                        disabled={isUploading || isDone}
                        className="min-w-[160px]"
                    >
                        {phase === 'idle' || phase === 'error'
                            ? 'Create Notes Set'
                            : phase === 'uploading'
                            ? 'Uploading files…'
                            : phase === 'saving'
                            ? 'Saving…'
                            : 'Done!'}
                    </Button>
                </div>
            </div>
        </div>
    )
}
