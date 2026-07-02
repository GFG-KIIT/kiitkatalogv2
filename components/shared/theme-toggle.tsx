'use client'

import { useState, useEffect } from 'react'
import { Sun, Moon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from './theme-provider'

// ── ThemeToggle ───────────────────────────────────────────────────────────────
// Sun/moon icon button. Cycles system → light → dark.
// Reads and writes via next-themes — persisted to localStorage.
// mounted guard: next-themes resolvedTheme is undefined during SSR, so we
// defer theme-specific content until after hydration to avoid a mismatch.

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  const toggle = () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')

  const btnClass = cn(
    'flex size-8 items-center justify-center rounded-md text-muted-foreground',
    'transition-colors duration-75 hover:bg-muted hover:text-foreground',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    className
  )

  if (!mounted) {
    return <button className={btnClass} aria-label="Toggle theme" disabled />
  }

  return (
    <button
      onClick={toggle}
      aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className={btnClass}
    >
      {resolvedTheme === 'dark' ? (
        <Sun className="size-4" />
      ) : (
        <Moon className="size-4" />
      )}
    </button>
  )
}
