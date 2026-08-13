'use client'

import { useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`

// ── NotePdfViewer ─────────────────────────────────────────────────────────────
// Isolated PDF viewer component for notes to avoid SSR issues

interface NotePdfViewerProps {
  pdfUrl: string
  scale: number
  onDocumentLoadSuccess: (pdf: any) => void
}

export function NotePdfViewer({ pdfUrl, scale, onDocumentLoadSuccess }: NotePdfViewerProps) {
  const [numPages, setNumPages] = useState<number>()

  function handleLoadSuccess(pdf: any) {
    setNumPages(pdf.numPages)
    onDocumentLoadSuccess(pdf)
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center">
      <Document
        file={pdfUrl}
        onLoadSuccess={handleLoadSuccess}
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
  )
}
