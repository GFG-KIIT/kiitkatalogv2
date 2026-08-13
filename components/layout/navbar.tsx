"use client"

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { ThemeToggle } from '@/components/shared/theme-toggle'
import { cn } from '@/lib/utils'

// ── Navbar ────────────────────────────────────────────────────────────────────
// Sticky top nav for all user-facing pages.
//
// ── Types ─────────────────────────────────────────────────────────────────────

interface INavUser {
  name:   string
  email:  string
  image?: string | null
}

interface NavbarProps {
  activePath?: string
  user?:       INavUser | null   // null = guest, INavUser = authenticated
}

// ── Sub-components ────────────────────────────────────────────────────────────

function NavLink({
  href,
  label,
  active,
}: {
  href:   string
  label:  string
  active?: boolean
}) {
  return (
    <Link
      href={href}
      className={cn(
        'rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-75',
        active
          ? 'bg-accent text-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
      )}
    >
      {label}
    </Link>
  )
}

// ── Avatar — shows initials or image when authenticated ───────────────────────

function UserAvatar({ user }: { user: INavUser }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!isMenuOpen) return

    function handleClickOutside(event: MouseEvent) {
      if (!menuRef.current) return
      if (!menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isMenuOpen])

  const initials = user.name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsMenuOpen((prev) => !prev)}
        className={cn(
          'flex size-8 items-center justify-center rounded-full border-2 border-primary/20 bg-primary/10',
          'text-xs font-semibold text-primary transition-colors duration-75',
          'hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
        )}
        title={`${user.name} (${user.email})`}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
      >
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt={user.name} className="size-full rounded-full object-cover" />
        ) : (
          initials
        )}
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-11 z-50 w-64 rounded-lg border border-border bg-background p-3 shadow-md"
        >
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-primary/20 bg-primary/10 text-sm font-semibold text-primary">
              {user.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.image} alt={user.name} className="size-full rounded-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => signOut({ callbackUrl: '/signin' })}
            className="mt-3 w-full rounded-md px-2 py-1.5 text-left text-sm font-medium text-red-600 transition-colors duration-75 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}

// ── Guest actions ─────────────────────────────────────────────────────────────

function GuestActions() {
  return null
}

// ── Navbar ────────────────────────────────────────────────────────────────────

export function Navbar({ activePath, user }: NavbarProps) {
  const isAuthenticated = !!user
  const shouldShowThemeToggle = activePath !== '/'

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-8">

        {/* Logo */}
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="relative size-7 overflow-hidden rounded-md">
            <Image
              src="/Logo.png"
              alt="KIIT Katalog logo"
              fill
              sizes="28px"
              className="object-cover"
              priority
            />
          </div>
          <span className="hidden font-semibold tracking-tight sm:inline">
            KIIT<span className="text-primary">Katalog</span>
          </span>
        </Link>

        <div className="hidden h-5 w-px bg-border sm:block" />

        {/* Primary nav */}
        <nav className="hidden items-center gap-0.5 md:flex">
          <NavLink href="/dashboard" label="Browse PYQs & Notes" active={activePath === '/dashboard'} />
          <NavLink href="/swap" label="Swap Finder" active={activePath === '/swap'} />
          {/* Sign in only shown when guest */}
          {!isAuthenticated && (
            <NavLink href="/signin" label="Sign in" active={activePath === '/signin'} />
          )}
        </nav>

        <div className="flex-1" />

  {shouldShowThemeToggle && <ThemeToggle />}

        {/* Right-side actions — split by auth state */}
        {isAuthenticated && user ? (
          <UserAvatar user={user} />
        ) : (
          <GuestActions />
        )}
      </div>
    </header>
  )
}
