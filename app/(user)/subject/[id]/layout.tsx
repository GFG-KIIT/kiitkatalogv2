import { Suspense } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import dbConnect from '@/lib/mongodb'
import { Subject, Semester, Paper, Question } from '@/models'
import { SubjectTabs } from '@/components/subject/subject-tabs'

// Shared header + tab bar for all subject sub-pages (PYQs, Notes, etc.).
// Next.js 16 Server Component — params is a Promise. It is passed down and awaited inside Suspense boundaries to avoid blocking the route.

interface SubjectLayoutProps {
  params: Promise<{ id: string }>
  children: React.ReactNode
}

async function getSubjectMeta(id: string) {
  try {
    await dbConnect()

    const subject = await Subject.findById(id).lean()
    const semester = await Semester.findOne({ subject_ids: id }).lean()
    const papers = await Paper.find({ subject_id: id }).lean()

    let questionCount = 0
    let solutionCount = 0
    let years: number[] = []

    if (papers.length > 0) {
      years = papers.map((p) => p.year)
      
      const paperIds = papers.map((p) => p._id)
      const questions = await Question.find({ paper_id: { $in: paperIds } }).lean()
      
      questionCount = questions.length
      solutionCount = questions.filter((q) => q.solution_id).length
    }

    return {
      code: subject?.admin_name ?? id,
      name: subject?.display_name ?? 'Subject',
      semesterId: semester?._id?.toString() ?? '',
      semester: semester?.semester_number ?? 0,
      school: semester?.school ?? '',
      branch: semester?.branch ?? '',
      totalPapers: papers.length,
      totalQuestions: questionCount,
      totalSolutions: solutionCount,
      years: years.length > 0 ? `${Math.min(...years)}–${Math.max(...years)}` : '—',
    }
  } catch (error: any) {
    console.error("Failed to fetch metadata:", error)
    return {
      code: id,
      name: 'Subject',
      semesterId: '',
      semester: 0,
      school: '',
      branch: '',
      totalPapers: 0,
      totalQuestions: 0,
      totalSolutions: 0,
      years: '—',
    }
  }
}

async function SubjectHeader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const meta = await getSubjectMeta(id)

  // Build back URL with school, branch, and cached semester
  // Cache will be read client-side, so we pass semesterId as a hint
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
  const { id } = await params
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <SubjectTabs id={id} />
      </div>
    </div>
  )
}

export default function SubjectLayout({ params, children }: SubjectLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col">

      {/* ── Subject header ───────────────────────────────────────────────── */}
      <Suspense fallback={<SubjectHeaderSkeleton />}>
        <SubjectHeader params={params} />
      </Suspense>

      <Suspense>
        <TabsWrapper params={params} />
      </Suspense>

      {/* ── Page content ─────────────────────────────────────────────────── */}
      {children}
    </div>
  )
}
