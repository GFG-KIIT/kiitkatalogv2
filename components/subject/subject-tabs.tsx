'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

interface ITab {
    label: string
    href: string
    soon?: boolean
}

function buildTabs(id: string, aiEnabled: boolean): ITab[] {
    const tabs: ITab[] = [
        { label: 'Papers', href: `/subject/${id}/papers` },
        { label: 'Notes', href: `/subject/${id}/notes` },
    ]

    if (aiEnabled) {
        tabs.push({ label: 'Chat', href: `/subject/${id}/chat` })
    }

    return tabs
}

interface SubjectTabsProps {
    id: string
    aiEnabled?: boolean
}

export function SubjectTabs({ id, aiEnabled = false }: SubjectTabsProps) {
    const pathname = usePathname()
    const tabs = buildTabs(id, aiEnabled)

    return (
        <div className="flex items-center gap-0.5 overflow-x-auto">
            {tabs.map((tab) => {
                const isActive = tab.href === `/subject/${id}`
                    ? pathname === tab.href
                    : pathname.startsWith(tab.href)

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
                                prefetch={false}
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
