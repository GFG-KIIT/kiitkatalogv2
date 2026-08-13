'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

// ── SubjectTabs ───────────────────────────────────────────────────────────────
// Tab bar shared across all subject sub-pages (PYQs, Notes, etc.).
// Client component — needs usePathname() to highlight the active tab.

interface ITab {
    label: string
    href: string
    soon?: boolean
}

function buildTabs(id: string): ITab[] {
    return [
        { label: 'Papers', href: `/subject/${id}/papers` },
        // TODO: Enable this page when all the backend funcionality and Data is ready
        // { label: 'PYQs',      href: `/subject/${id}`              },

        { label: 'Notes', href: `/subject/${id}/notes` },
        // TODO: Enable this page when all the backend funcionality and Data is ready
        // { label: 'Chat',      href: `/subject/${id}/chat`       },
        // TODO: Enable this page when all the backend funcionality and Data is ready
        // { label: 'Practice',  href: `/subject/${id}/practice`   },
        // TODO: Enable this page when all the backend funcionality and Data is ready
        // { label: 'Analytics', href: `/subject/${id}/analytics`  },
    ]
}

interface SubjectTabsProps {
    id: string
}

export function SubjectTabs({ id }: SubjectTabsProps) {
    const pathname = usePathname()
    const tabs = buildTabs(id)

    return (
        <div className="flex items-center gap-0.5 overflow-x-auto">
            {tabs.map((tab) => {
                const isActive = tab.href === `/subject/${id}`
                    ? pathname === tab.href                       // exact match for root tab
                    : pathname.startsWith(tab.href)               // prefix match for sub-pages

                return (
                    <div key={tab.href} className="relative">
                        {tab.soon ? (
                            <span className={cn(
                                'flex items-center gap-1.5 cursor-not-allowed px-4 py-3 text-sm font-medium',
                                'text-muted-foreground/40 select-none',
                            )}>
                                {tab.label}
                                <span className="rounded bg-muted px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/60">
                                    Soon
                                </span>
                            </span>
                        ) : (
                            <Link
                                href={tab.href}
                                className={cn(
                                    'flex items-center px-4 py-3 text-sm font-medium transition-colors duration-75',
                                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                                    isActive
                                        ? 'border-b-2 border-primary text-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {tab.label}
                            </Link>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
