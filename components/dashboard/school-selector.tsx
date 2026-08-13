import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ISchoolMeta } from '@/lib/schools'

// ── SchoolSelector ────────────────────────────────────────────────────────────
// Screen 1 of the dashboard flow — pick a school.
// The school list is derived from the Semester collection (GET /api/semesters),
// not hardcoded. This component only renders whatever is passed in.

interface SchoolSelectorProps {
  schools:  (ISchoolMeta & { branchCount: number })[]
  onSelect: (school: string) => void  // passes Semester.school value e.g. 'SCSE'
}

export function SchoolSelector({ schools, onSelect }: SchoolSelectorProps) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Browse PYQs & Notes
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Select your school to get started.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {schools.map((school) => {
          const Icon = school.icon

          return (
            <button
              key={school.school}
              onClick={() => onSelect(school.school)}
              className={cn(
                'group flex items-start gap-4 rounded-lg border border-border bg-card p-5 text-left',
                'transition-colors duration-75',
                'hover:border-[#c3dfc9] hover:bg-accent',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
              )}
            >
              {/* Icon */}
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted transition-colors duration-75 group-hover:bg-primary/10">
                <Icon className="size-5 text-muted-foreground transition-colors duration-75 group-hover:text-primary" />
              </div>

              {/* Info */}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  {school.shortName}
                </p>
                <h3 className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                  {school.displayName}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {school.description}
                </p>
                <p className="mt-2 text-[11px] font-medium text-muted-foreground">
                  {school.branchCount} branch{school.branchCount !== 1 ? 'es' : ''}
                </p>
              </div>

              <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground/40 transition-transform duration-75 group-hover:translate-x-0.5 group-hover:text-primary" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
