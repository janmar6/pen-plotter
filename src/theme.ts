import type { ResolvedColorScheme } from '@/color-scheme'

export type CanvasTheme = {
  accent: string
  accentDark: string
  ink: string
  inkMuted: string
  paper: string
  desk: string
  gridMajor: string
  gridMinor: string
  snapGrid: string
  paperShadow: string
}

export const canvasThemes: Record<ResolvedColorScheme, CanvasTheme> = {
  light: {
    accent: '#ff4433',
    accentDark: '#d93627',
    ink: '#1c1917',
    inkMuted: '#57534e',
    paper: '#fffef9',
    desk: '#d4cfc4',
    gridMajor: '#e7e2d8',
    gridMinor: '#f3efe6',
    snapGrid: '#ffb4ab',
    paperShadow: '#1c1917',
  },
  dark: {
    accent: '#ff5544',
    accentDark: '#e03e2f',
    ink: '#f5f0e6',
    inkMuted: '#a8a29e',
    paper: '#2a2724',
    desk: '#121110',
    gridMajor: '#3d3935',
    gridMinor: '#322e2b',
    snapGrid: '#ff554466',
    paperShadow: '#000000',
  },
}

export function getCanvasTheme(resolved: ResolvedColorScheme): CanvasTheme {
  return canvasThemes[resolved]
}
