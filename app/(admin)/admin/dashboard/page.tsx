"use client"

import { useState, useEffect, useMemo } from "react"
import { FileText, BookOpen, Users, CheckCircle, Clock, XCircle, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import PaperUploadForm from '../../_components/PaperUploadForm'
import type { IContribution, ContributionStatus, PipelineStatus, IPipelineItem, IAdminStat, } from '@/lib/types/admin'

interface SubjectOption {
    _id: string
    admin_name: string
    display_name: string
    is_active: boolean
}

// ── Sub-components ───────────────────────────────────────────────────────────

const STAT_ICONS = [FileText, BookOpen, Clock, Users]

function StatCard({ label, value, delta, positive, index }: {
    label: string; value: string; delta: string; positive: boolean; index: number
}) {
    const Icon = STAT_ICONS[index] ?? FileText
    return (
        <div className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">{label}</span>
                <div className="flex size-7 items-center justify-center rounded-md bg-muted">
                    <Icon className="size-3.5 text-muted-foreground" />
                </div>
            </div>
            <p className="mb-1 text-2xl font-bold tracking-tight text-foreground">{value}</p>
            <p className={cn("text-xs font-medium", positive ? "text-primary" : "text-amber-600 dark:text-amber-500")}>
                {delta}
            </p>
        </div>
    )
}

// ── Status config — keys match DB ContributionStatus values ──────────────────

const STATUS_CONFIG: Record<ContributionStatus, {
    label: string
    icon: typeof CheckCircle
    className: string
    stripClass: string
}> = {
    pending: { label: 'Pending', icon: Clock, className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900', stripClass: 'border-l-amber-400' },
    approved: { label: 'Approved', icon: CheckCircle, className: 'bg-accent text-accent-foreground border-accent-border', stripClass: 'border-l-primary' },
    rejected: { label: 'Rejected', icon: XCircle, className: 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900', stripClass: 'border-l-destructive' },
}

// ── Content type badge — keys match DB ContentType values ────────────────────

const CONTENT_TYPE_STYLE: Record<IContribution['content_type'], string> = {
    pyq: 'bg-red-50 text-red-600 border-red-100 dark:bg-red-950/30 dark:text-red-400',
    note: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-950/30 dark:text-blue-400',
    ppt: 'bg-orange-50 text-orange-600 border-orange-100 dark:bg-orange-950/30 dark:text-orange-400',
}

const CONTENT_TYPE_LABEL: Record<IContribution['content_type'], string> = {
    pyq: 'PYQ',
    note: 'Note',
    ppt: 'PPT',
}

function ContributionCard({
    contribution,
    onApprove,
    onReject,
}: {
    contribution: IContribution
    onApprove: (id: string) => void
    onReject: (id: string) => void
}) {
    const config = STATUS_CONFIG[contribution.status]
    const StatusIcon = config.icon

    return (
        <div className={cn("rounded-lg border border-border bg-card border-l-4 p-4", config.stripClass)}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className={cn("rounded border px-1.5 py-px text-[10px] font-medium", CONTENT_TYPE_STYLE[contribution.content_type])}>
                            {CONTENT_TYPE_LABEL[contribution.content_type]}
                        </span>
                        {contribution.suggested_exam_type && (
                            <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground uppercase">
                                {contribution.suggested_exam_type === 'midsem' ? 'MID' :
                                    contribution.suggested_exam_type === 'endsem' ? 'END' :
                                        contribution.suggested_exam_type === 'supplementary' ? 'SUPPLE' :
                                            contribution.suggested_exam_type.toUpperCase()}
                            </span>
                        )}
                        {contribution.suggested_year && (
                            <span className="rounded border border-border bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                                {contribution.suggested_year}
                            </span>
                        )}
                        <span className={cn("flex items-center gap-1 rounded border px-1.5 py-px text-[10px] font-medium", config.className)}>
                            <StatusIcon className="size-2.5" />
                            {config.label}
                        </span>
                    </div>
                    <p className="mb-1 truncate font-mono text-xs font-medium text-foreground">
                        {contribution.file_name}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{contribution.suggested_subject_name}</span>
                        <span>Sem {contribution.suggested_semester_number} · {contribution.suggested_branch}</span>
                        <span>{contribution.submitted_by.name} · {contribution.submitted_by.email}</span>
                        <span>{contribution.uploaded_at}</span>
                    </div>
                    {contribution.rejection_reason && (
                        <p className="mt-1.5 text-[11px] text-destructive">
                            Reason: {contribution.rejection_reason}
                        </p>
                    )}
                </div>

                {contribution.status === 'pending' && (
                    <div className="flex shrink-0 items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onReject(contribution._id)}
                            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5"
                        >
                            Reject
                        </Button>
                        <Button size="sm" onClick={() => onApprove(contribution._id)}>
                            Approve
                        </Button>
                    </div>
                )}
            </div>
        </div>
    )
}

// ── Pipeline status badge ────────────────────────────────────────────────────

function PipelineBadge({ status }: { status: PipelineStatus }) {
    const styles: Record<PipelineStatus, string> = {
        COMPLETED: 'border-accent-border bg-accent text-accent-foreground',
        PROCESSING: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400',
        FAILED: 'border-red-200 bg-red-50 text-red-600 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400',
        PENDING: 'border-border bg-muted text-muted-foreground',
    }
    const labels: Record<PipelineStatus, string> = {
        COMPLETED: 'Completed', PROCESSING: 'Processing…', FAILED: 'Failed', PENDING: 'Pending',
    }
    return (
        <span className={cn("rounded border px-1.5 py-px text-[10px] font-medium", styles[status])}>
            {labels[status]}
        </span>
    )
}

// ── Page ─────────────────────────────────────────────────────────────────────

type FilterTab = 'ALL' | ContributionStatus

export default function AdminDashboardPage() {
    const [contributions, setContributions] = useState<IContribution[]>([])
    const [pipeline, setPipeline] = useState<IPipelineItem[]>([])
    const [stats, setStats] = useState<IAdminStat[]>([])
    const [subjects, setSubjects] = useState<SubjectOption[]>([])
    const [activeTab, setActiveTab] = useState<FilterTab>('pending')

    useEffect(() => {
        fetch('/api/admin/stats')
            .then(r => r.json()).then(j => { if (j.success) setStats(j.data) })

        fetch('/api/admin/contributions')
            .then(r => r.json()).then(j => { if (j.success) setContributions(j.data) })

        fetch('/api/admin/papers')
            .then(r => r.json()).then(j => { if (j.success) setPipeline(j.data) })

        fetch('/api/admin/subjects')
            .then(r => r.json())
            .then(j => { if (j.success) setSubjects(j.subjects ?? []) })
            .catch(() => setSubjects([]))
    }, [])

    const handleApprove = (id: string) =>
        setContributions((prev) => prev.map((c) => c._id === id ? { ...c, status: 'approved' as const } : c))

    const handleReject = (id: string) =>
        setContributions((prev) => prev.map((c) => c._id === id ? { ...c, status: 'rejected' as const } : c))

    const filtered = activeTab === 'ALL' ? contributions : contributions.filter((c) => c.status === activeTab)
    const pendingCount = contributions.filter((c) => c.status === 'pending').length
    const activeSubjects = useMemo(() => subjects.filter((subject) => subject.is_active), [subjects])

    return (
        <div className="min-h-full bg-background">

            {/* ── Top bar ─────────────────────────────────────────────────────── */}
            <div className="border-b border-border bg-background px-6 py-4">
                <h1 className="text-lg font-bold tracking-tight text-foreground">Overview</h1>
                <p className="text-xs text-muted-foreground">Admin panel</p>
            </div>

            <div className="space-y-8 px-6 py-6">

                {/* ── Stats grid ──────────────────────────────────────────────── */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {stats.map((s, i) => <StatCard key={s.label} {...s} index={i} />)}
                </div>

                {/* ── Upload paper (wired to R2) ───────────────────────────────── */}
                <div>
                    <h2 className="mb-4 text-sm font-semibold text-foreground">Upload exam paper</h2>
                    <div className="rounded-lg border border-border bg-card p-5">
                        <PaperUploadForm subjects={activeSubjects} />
                    </div>
                </div>

                {/* ── Contribution queue ──────────────────────────────────────── */}
                <div>
                    <div className="mb-4 flex items-center justify-between">
                        <div>
                            <h2 className="text-sm font-semibold text-foreground">Contribution queue</h2>
                            <p className="text-xs text-muted-foreground">{pendingCount} pending review</p>
                        </div>
                    </div>

                    <div className="mb-4 flex items-center gap-1.5">
                        {(['pending', 'approved', 'rejected', 'ALL'] as FilterTab[]).map((tab) => {
                            const count = tab === 'ALL'
                                ? contributions.length
                                : contributions.filter((c) => c.status === tab).length
                            const label = tab === 'ALL' ? 'All' : tab.charAt(0).toUpperCase() + tab.slice(1)
                            return (
                                <button
                                    key={tab}
                                    onClick={() => setActiveTab(tab)}
                                    className={cn(
                                        "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-75",
                                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        activeTab === tab
                                            ? "bg-foreground text-background"
                                            : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                                    )}
                                >
                                    {label}
                                    <span className={cn(
                                        "rounded px-1 py-px text-[10px] font-semibold",
                                        activeTab === tab ? "bg-white/20 text-background" : "bg-background text-muted-foreground"
                                    )}>
                                        {count}
                                    </span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="space-y-2.5">
                        {filtered.map((c) => (
                            <ContributionCard key={c._id} contribution={c} onApprove={handleApprove} onReject={handleReject} />
                        ))}
                        {filtered.length === 0 && (
                            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
                                <CheckCircle className="mb-2 size-6 text-muted-foreground/40" />
                                <p className="text-sm font-medium text-muted-foreground">No contributions here</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* ── Recent AI pipeline activity ─────────────────────────────── */}
                <div>
                    <h2 className="mb-4 text-sm font-semibold text-foreground">Recent pipeline activity</h2>
                    <div className="overflow-hidden rounded-lg border border-border bg-card">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-border bg-muted/40">
                                    {['File', 'Subject', 'Questions', 'Processed', 'Status'].map((h) => (
                                        <th key={h} className="px-4 py-2.5 text-left font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {pipeline.map((item) => (
                                    <tr key={item.paperId} className="transition-colors duration-75 hover:bg-muted/20">
                                        <td className="px-4 py-3 font-mono text-xs text-foreground">{item.displayName}</td>
                                        <td className="px-4 py-3 text-xs text-muted-foreground">{item.subject}</td>
                                        <td className="px-4 py-3">
                                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                                <Sparkles className="size-3 text-primary" />
                                                {item.questions > 0 ? `${item.questions} extracted` : '—'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-xs text-muted-foreground">{item.processedAt}</td>
                                        <td className="px-4 py-3"><PipelineBadge status={item.status} /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

            </div>
        </div>
    )
}