export type ColorSchemePreference = 'system' | 'light' | 'dark'
export type ResolvedColorScheme = 'light' | 'dark'

const STORAGE_KEY = 'penplotter-color-scheme'

export function getStoredPreference(): ColorSchemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') return value
  } catch {
    /* private browsing */
  }
  return 'system'
}

export function setStoredPreference(preference: ColorSchemePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, preference)
  } catch {
    /* private browsing */
  }
}

export function resolveScheme(preference: ColorSchemePreference): ResolvedColorScheme {
  if (preference === 'light') return 'light'
  if (preference === 'dark') return 'dark'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** `--surface` of each scheme, for the browser's own bars around the page on a phone. */
const BAR_COLOR: Record<ResolvedColorScheme, string> = { light: '#fffef9', dark: '#1f1c1a' }

export function applyScheme(scheme: ResolvedColorScheme) {
  document.documentElement.dataset.theme = scheme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[scheme])
}

/** Apply theme before React paints to avoid a flash. */
export function initColorScheme() {
  applyScheme(resolveScheme(getStoredPreference()))
}
