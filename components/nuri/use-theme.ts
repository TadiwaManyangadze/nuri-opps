'use client'

import { useCallback, useEffect, useState } from 'react'
import { applyTheme, DEFAULT_THEME, normalizeTheme, THEME_KEY, type ThemeId } from '@/lib/themes'

/** The inline script in layout.tsx applies the saved theme before first paint; this just reads and changes it. */
export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME)

  useEffect(() => {
    setThemeState(normalizeTheme(document.documentElement.dataset.theme))
  }, [])

  const setTheme = useCallback((id: ThemeId) => {
    setThemeState(id)
    applyTheme(id)
    try {
      localStorage.setItem(THEME_KEY, id)
    } catch {
      /* private mode: the theme still applies for this visit */
    }
  }, [])

  return { theme, setTheme }
}
