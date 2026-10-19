"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowLeftRight,
  LayoutGrid,
  FileText,
  BookOpen,
  Users,
  AlignLeft,
  Sparkles,
} from "lucide-react"
import { KLogo } from "@/components/landing/landing-navbar"

// ── Nav items — hrefs must match existing app/(admin)/admin/*/page.tsx files ──

interface INavItem {
  href: string
  label: string
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  built: boolean
}

const NAV: INavItem[] = [
  { href: "/admin/swap",       label: "Section Swap", icon: ArrowLeftRight, built: true  },
  { href: "/admin/semesters",  label: "Semester",     icon: LayoutGrid,     built: true  },
  { href: "/admin/papers",     label: "Papers",       icon: FileText,       built: true  },
  { href: "/admin/subjects",   label: "Subjects",     icon: AlignLeft,      built: true  },
  { href: "/admin/notes",      label: "Notes",        icon: BookOpen,       built: true  },
  { href: "/admin/rag",        label: "RAG Management", icon: Sparkles,     built: true  },
  { href: "/admin/users",      label: "Users",        icon: Users,          built: false },
]

// ── SidebarLink ───────────────────────────────────────────────────────────────

function SidebarLink({
  href,
  label,
  icon: Icon,
  active,
  built,
}: INavItem & { active?: boolean }) {
  if (!built) {
    return (
      <div className="flex cursor-not-allowed items-center justify-between rounded-md px-3 py-2.5">
        <div className="flex items-center gap-3">
          <Icon className="h-4 w-4 shrink-0 text-gray-600" />
          <span className="text-[14px] font-medium text-gray-600">{label}</span>
        </div>
        <span className="rounded bg-white/5 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-gray-600">
          Soon
        </span>
      </div>
    )
  }

  return (
    <Link
      href={href}
      prefetch={false}
      className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 ${
        active
          ? "bg-white/10 text-white"
          : "text-gray-300 hover:bg-white/5 hover:text-white"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={2} />
      {label}
    </Link>
  )
}

// ── AdminSidebar ──────────────────────────────────────────────────────────────

export function AdminSidebar({ activePath }: { activePath?: string }) {
  const pathname = usePathname()
  const currentPath = activePath ?? pathname

  return (
    <aside className="flex h-screen w-[240px] shrink-0 flex-col bg-[#212220]">
      {/* Logo */}
      <div className="border-b border-white/10 px-6 py-5">
        <Link href="/admin" className="flex items-center gap-2">
          <KLogo className="h-7 w-7" />
          <div className="leading-tight">
            <p className="text-[15px] font-bold text-white">
              KIIT<span className="text-emerald-400">Katalog</span>
            </p>
            <p className="text-[12px] text-gray-400">Admin Panel</p>
          </div>
        </Link>
      </div>

      {/* Nav */}
      <nav className="flex flex-1 flex-col gap-1 px-4 py-4">
        {NAV.map((item) => (
          <SidebarLink
            key={item.href}
            {...item}
            active={
              currentPath === item.href ||
              currentPath.startsWith(`${item.href}/`)
            }
          />
        ))}
      </nav>

      {/* Footer note */}
      <div className="border-t border-white/10 px-6 py-4">
        <p className="text-[13px] font-medium text-gray-400">More on the way</p>
      </div>
    </aside>
  )
}