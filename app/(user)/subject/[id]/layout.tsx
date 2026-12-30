import { Suspense } from 'react'
import { connection } from 'next/server'
import Link from 'next/link'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { getSubjectMeta } from '@/lib/data/subjects'
import { isAiEnabled } from '@/lib/feature-flags'
import { SubjectTabs } from '@/components/subject/subject-tabs'

interface SubjectLayoutProps {
  params: Promise<{ id: string }>
  children: React.ReactNode
}

async function SubjectHeader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const meta = await getSubjectMeta(id)

  const backUrl = meta.school && meta.branch && meta.semesterId
    ? `/dashboard?school=${meta.school}&branch=${meta.branch}`
    : '/dashboard'

  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-8">

        <nav className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link
            href={backUrl}
            className="flex items-center gap-1 transition-colors duration-75 hover:text-foreground"
          >
            <ArrowLeft className="size-3" />
            All subjects
          </Link>
          <ChevronRight className="size-3" />
          <span className="font-medium text-foreground">{meta.name}</span>
        </nav>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          {/* Stats removed per existing commented code */}
        </div>
      </div>
    </div>
  )
}

function SubjectHeaderSkeleton() {
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-8">
        <div className="mb-3 flex items-center gap-1.5">
          <div className="h-4 w-16 rounded bg-muted animate-pulse" />
          <div className="h-4 w-4 rounded bg-muted animate-pulse" />
          <div className="h-4 w-24 rounded bg-muted animate-pulse" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="h-8 w-48 rounded bg-muted animate-pulse" />
        </div>
      </div>
    </div>
  )
}

async function TabsWrapper({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const aiEnabled = isAiEnabled()
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <SubjectTabs id={id} aiEnabled={aiEnabled} />
      </div>
    </div>
  )
}

export default function SubjectLayout({ params, children }: SubjectLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense fallback={<SubjectHeaderSkeleton />}>
        <SubjectHeader params={params} />
      </Suspense>

      <Suspense>
        <TabsWrapper params={params} />
      </Suspense>

      {children}
    </div>
  )
}
