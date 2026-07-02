'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'

type Theme = 'light' | 'dark' | 'system'
type ResolvedTheme = 'light' | 'dark'

type ThemeContextValue = {
  theme: Theme
  resolvedTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function getSystemTheme(): ResolvedTheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme, resolvedTheme: ResolvedTheme) {
  const root = document.documentElement
  root.classList.remove('light', 'dark')
  root.classList.add(resolvedTheme)
  root.style.colorScheme = resolvedTheme
  if (theme === 'system') {
    root.setAttribute('data-theme', resolvedTheme)
  } else {
    root.setAttribute('data-theme', theme)
  }
}

// ── ThemeProvider ─────────────────────────────────────────────────────────────
// Stores the selected theme in localStorage and applies it to the document
// without relying on the script-based provider used by next-themes.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('system')
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light')

  useEffect(() => {
    const storedTheme = window.localStorage.getItem('theme')
    const initialTheme: Theme = storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system'
      ? storedTheme
      : 'system'

    const syncTheme = (nextTheme: Theme) => {
      const nextResolvedTheme = nextTheme === 'system' ? getSystemTheme() : nextTheme
      setThemeState(nextTheme)
      setResolvedTheme(nextResolvedTheme)
      applyTheme(nextTheme, nextResolvedTheme)
    }

    syncTheme(initialTheme)

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleSystemChange = () => {
      if (theme === 'system') {
        const nextResolvedTheme = getSystemTheme()
        setResolvedTheme(nextResolvedTheme)
        applyTheme('system', nextResolvedTheme)
      }
    }

    media.addEventListener('change', handleSystemChange)
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'theme' && event.newValue) {
        syncTheme(event.newValue as Theme)
      }
    }

    window.addEventListener('storage', handleStorage)

    return () => {
      media.removeEventListener('change', handleSystemChange)
      window.removeEventListener('storage', handleStorage)
    }
  }, [theme])

  const setTheme = (nextTheme: Theme) => {
    window.localStorage.setItem('theme', nextTheme)
    const nextResolvedTheme = nextTheme === 'system' ? getSystemTheme() : nextTheme
    setThemeState(nextTheme)
    setResolvedTheme(nextResolvedTheme)
    applyTheme(nextTheme, nextResolvedTheme)
  }

  const value = useMemo<ThemeContextValue>(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider')
  }
  return context
}
