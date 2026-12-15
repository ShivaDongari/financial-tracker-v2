import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
const KEY = 'ft2-theme'

/** Read the saved theme (falls back to light — the reference design is light). */
export function initialTheme(): Theme {
  const s = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
  return s === 'dark' ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) || initialTheme(),
  )
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(KEY, theme) } catch { /* ignore */ }
  }, [theme])
  return { theme, toggle: () => setTheme(t => (t === 'dark' ? 'light' : 'dark')) }
}
