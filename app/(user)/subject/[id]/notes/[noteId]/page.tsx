'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { FileText, ArrowLeft, Download, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

// Dynamic import for react-pdf to avoid SSR issues
const Document = dynamic(() => import('react-pdf').then((mod) => mod.Document), { ssr: false })
const Page = dynamic(() => import('react-pdf').then((mod) => mod.Page), { ssr: false })
import { pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

import type { INote } from '@/lib/types/notes'
import { fetchNote } from '@/lib/api-client'

export default function NoteViewerPage({
  params,
}: {
  params: Promise<{ id: string; noteId: string }>
}) {
  const { id, noteId } = use(params)
  const [note, setNote] = useState<INote | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [numPages, setNumPages] = useState<number>()
  const [scale, setScale] = useState<number>(1.0)
  const [pdfDocument, setPdfDocument] = useState<any>(null)
  const [pdfUrl, setPdfUrl] = useState<string>('#')

  useEffect(() => {
    let alive = true
    setIsLoading(true)

    fetchNote(noteId)
      .then((data) => {
        if (!alive) return
        setNote(data)
        setError(null)
      })
      .catch((error: any) => {
        if (!alive) return
        setNote(null)
        setError(error.message ?? 'Failed to load note')
      })
      .finally(() => {
        if (alive) setIsLoading(false)
      })

    return () => { alive = false }
  }, [id, noteId])

  useEffect(() => {
    if (!note) return

    if (!note.r2StorageKey) {
      if (note.fileUrl && note.fileUrl !== '#') setPdfUrl(note.fileUrl)
      return
    }

    let alive = true
    fetch(`/api/r2-read-url?r2StorageKey=${encodeURIComponent(note.r2StorageKey)}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch presigned URL')
        return res.json()
      })
      .then((url) => {
        if (alive) setPdfUrl(url)
      })
      .catch((error) => {
        console.error('Error fetching R2 URL:', error)
      })

    return () => { alive = false }
  }, [note])

  function onDocumentLoadSuccess(pdf: any) {
    setNumPages(pdf.numPages)
    setPdfDocument(pdf)
  }

  const handleDownload = async () => {
    if (!pdfDocument || !note) return
    try {
      const data = await pdfDocument.getData()
      const blob = new Blob([data], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = note.title
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Download failed:', err)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
        <FileText className="mb-3 size-8 text-muted-foreground/40" />
        <p className="text-sm font-medium text-muted-foreground">Loading document...</p>
      </div>
    )
  }

  if (!note || error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
        <FileText className="mb-3 size-8 text-muted-foreground/40" />
        <p className="text-sm font-medium text-muted-foreground">{error ?? 'Document not found'}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col">
      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="sticky top-14 z-30 shrink-0 border-b border-border bg-background shadow-sm">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-8">
          {/* Left side: back + note info */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={`/subject/${id}/notes`}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5',
                'text-xs font-medium text-muted-foreground',
                'transition-colors duration-75 hover:bg-muted hover:text-foreground',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              )}
            >
              <ArrowLeft className="size-3.5" />
              All notes
            </Link>
            <div className="h-4 w-px shrink-0 bg-border" />
            <span className="rounded bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
              {note.fileType}
            </span>
            <span className="truncate font-mono text-xs font-medium text-foreground">
              {note.title}
            </span>
          </div>

          {/* Right side: controls + download */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Zoom controls */}
            <div className="mr-2 flex items-center gap-1 rounded-md bg-muted p-0.5">
              <button
                onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
                className="flex size-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Zoom Out"
              >
                <span className="font-mono text-lg leading-none">-</span>
              </button>
              <span className="min-w-8 text-center font-mono text-xs font-medium text-muted-foreground">
                {Math.round(scale * 100)}%
              </span>
              <button
                onClick={() => setScale((s) => Math.min(3, s + 0.25))}
                className="flex size-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Zoom In"
              >
                <span className="font-mono text-lg leading-none">+</span>
              </button>
            </div>
            
            <div className="mx-1 h-4 w-px bg-border" />
            <button
              onClick={handleDownload}
              disabled={!pdfDocument}
              className={cn(
                'flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5',
                'text-xs font-medium text-primary-foreground',
                'transition-colors duration-75 hover:bg-[oklch(0.422_0.11_143)]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                !pdfDocument && 'opacity-50 cursor-not-allowed'
              )}
            >
              <Download className="size-3" />
              Download
            </button>
          </div>
        </div>
      </div>

      {/* ── Viewer Body ────────────────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1 overflow-hidden bg-muted/20">
        {pdfUrl === '#' ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <div className="flex size-16 items-center justify-center rounded-lg border border-border bg-background">
              <FileText className="size-8 text-muted-foreground/40" />
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                PDF preview not available
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground/70">
                This document cannot be previewed right now.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center">
            <Document
              file={pdfUrl}
              onLoadSuccess={onDocumentLoadSuccess}
              loading={
                <div className="flex items-center justify-center p-12">
                  <span className="text-sm text-muted-foreground">Loading PDF...</span>
                </div>
              }
              error={
                <div className="flex items-center justify-center p-12">
                  <span className="text-sm text-destructive">Failed to load PDF</span>
                </div>
              }
            >
              {Array.from(new Array(numPages || 0), (el, index) => (
                <div key={`page_${index + 1}`} className="mb-4 bg-white shadow-md ring-1 ring-border/50">
                  <Page 
                    pageNumber={index + 1} 
                    scale={scale} 
                    renderTextLayer={true}
                    renderAnnotationLayer={false}
                  />
                </div>
              ))}
            </Document>
          </div>
        )}
      </div>
    </div>
  )
}
