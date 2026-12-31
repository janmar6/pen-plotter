import { DEFAULT_LINE_ART_SETTINGS } from './line-art'
import type { LineArtSettings } from './scene-model'
import { DEFAULT_WAVE_SPACING_MM, hatchPitch } from './tone-lines'

/** What a new photo starts with. */
export const LINE_ART_START: LineArtSettings = { ...DEFAULT_LINE_ART_SETTINGS, method: 'flow' }

export type LineArtLook = { id: string; label: string; title: string; settings: Partial<LineArtSettings> }

/** Starting points; the sliders move on from there. */
export const LINE_ART_LOOKS: LineArtLook[] = [
  {
    id: 'outlines',
    label: 'Outlines',
    title: 'Only the shapes: one line around things, and faces kept simple',
    settings: { sigma: 2, threshold: 0.03, calm: 1, cleanUp: 14, minLineLength: 3, outline: true, partLines: true },
  },
  {
    id: 'simple',
    label: 'Simple',
    title: 'The main lines, quick to plot',
    settings: { sigma: 1.3, threshold: 0.02, calm: 0.8, cleanUp: 7, minLineLength: 1.8, partLines: false },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    title: 'Good for most photos',
    settings: { sigma: 0.8, threshold: 0.012, calm: 0.5, cleanUp: 3, minLineLength: 1, partLines: false },
  },
  {
    id: 'detailed',
    label: 'Detailed',
    title: 'Hair, fur and fabric too; takes longer to plot',
    settings: { sigma: 0.5, threshold: 0.007, calm: 0.35, cleanUp: 2, minLineLength: 0.8, partLines: false },
  },
]

/** What to draw: the photo's lines, tone made of lines, or both. */
export const LINE_ART_STYLES = [
  { id: 'lines', label: 'Line art', lines: true, tone: 'none' },
  { id: 'wave', label: 'Wavy lines', lines: false, tone: 'wave' },
  { id: 'hatch', label: 'Hatch lines', lines: false, tone: 'hatch' },
  { id: 'lines-wave', label: 'Line art + wavy lines', lines: true, tone: 'wave' },
  { id: 'lines-hatch', label: 'Line art + hatch lines', lines: true, tone: 'hatch' },
] as const

export type LineArtStyleId = (typeof LINE_ART_STYLES)[number]['id']

export function currentStyle({ lines, tone }: LineArtSettings): LineArtStyleId {
  return LINE_ART_STYLES.find((s) => s.lines === lines && s.tone === tone)?.id ?? 'lines'
}

/** Under other lines the tone is spread out more, so those still stand out. */
export function defaultToneSpacing(tone: LineArtSettings['tone'], direction: LineArtSettings['toneDirection'], hasLines: boolean): number {
  if (tone === 'hatch') return hasLines ? 1 : hatchPitch(direction)
  return hasLines ? 3 : DEFAULT_WAVE_SPACING_MM
}

export function styleSettings(id: LineArtStyleId, settings: LineArtSettings): Partial<LineArtSettings> {
  const { lines, tone } = LINE_ART_STYLES.find((s) => s.id === id)!
  return { lines, tone, toneSpacing: defaultToneSpacing(tone, settings.toneDirection, lines) }
}

/** Ticking these doesn't make it another look. */
const EXTRAS = ['outline', 'partLines']

export function currentLook(settings: LineArtSettings): string | null {
  const look = LINE_ART_LOOKS.find((l) => Object.entries(l.settings).every(([key, value]) => EXTRAS.includes(key) || settings[key as keyof LineArtSettings] === value))
  return look?.id ?? null
}

const [FEWEST, MOST] = [0.09, 0.0025]

/** How many lines, 0–100, on a scale where every step makes about the same difference. */
export function lineAmount(settings: LineArtSettings): number {
  const t = Math.log(settings.threshold / settings.edgeGain / FEWEST) / Math.log(MOST / FEWEST)
  return Math.round(Math.max(0, Math.min(1, t)) * 100)
}

export function thresholdFor(amount: number, settings: LineArtSettings): number {
  return FEWEST * (MOST / FEWEST) ** (amount / 100) * settings.edgeGain
}
