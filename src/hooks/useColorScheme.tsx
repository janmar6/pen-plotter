import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  getStoredPreference,
  resolveScheme,
  setStoredPreference,
  type ColorSchemePreference,
  type ResolvedColorScheme,
} from '@/color-scheme'
import { getCanvasTheme, type CanvasTheme } from '@/theme'

type ColorSchemeContextValue = {
  preference: ColorSchemePreference
  resolved: ResolvedColorScheme
  canvasTheme: CanvasTheme
  setPreference: (preference: ColorSchemePreference) => void
}

const ColorSchemeContext = createContext<ColorSchemeContextValue | null>(null)

export function ColorSchemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ColorSchemePreference>(getStoredPreference)
  const [resolved, setResolved] = useState<ResolvedColorScheme>(() => resolveScheme(preference))

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  useEffect(() => {
    setResolved(resolveScheme(preference))
    if (preference !== 'system') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setResolved(resolveScheme('system'))
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [preference])

  const setPreference = (next: ColorSchemePreference) => {
    setStoredPreference(next)
    setPreferenceState(next)
  }

  const canvasTheme = useMemo(() => getCanvasTheme(resolved), [resolved])

  const value = useMemo(
    () => ({ preference, resolved, canvasTheme, setPreference }),
    [preference, resolved, canvasTheme],
  )

  return <ColorSchemeContext.Provider value={value}>{children}</ColorSchemeContext.Provider>
}

export function useColorScheme() {
  const ctx = useContext(ColorSchemeContext)
  if (!ctx) throw new Error('useColorScheme must be used within ColorSchemeProvider')
  return ctx
}
