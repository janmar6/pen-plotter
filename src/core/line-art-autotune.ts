import type { LineArtSettings } from './scene-model'
import {
  DEFAULT_LINE_ART_SETTINGS,
  normalizeLineArtSettings,
  processLineArt,
  type LineArtLayout,
} from './line-art'

export type LineArtPreset = {
  id: string
  label: string
  description: string
  contrast: number
  brightness: number
  invert: boolean
  settings: LineArtSettings
  pathCount: number
  score: number
}

type PresetTemplate = {
  id: string
  label: string
  blurb: string
  settings: Partial<LineArtSettings>
  contrast?: number
}

/** Fixed looks — threshold + k are the main differences; one slot keeps app defaults. */
const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    id: 'default',
    label: 'Default',
    blurb: 'App defaults — threshold 0.03, k 2.1',
    settings: {},
  },
  {
    id: 'fine',
    label: 'Fine detail',
    blurb: 'Low threshold, small scale — faint lines, eyes, hair',
    settings: {
      threshold: 0.012,
      k: 1.85,
      sigma: 1.1,
      edgeGain: 1.5,
      smooth: 0,
      simplify: 0.8,
      minLineLength: 1.0,
    },
  },
  {
    id: 'detailed',
    label: 'Detailed',
    blurb: 'Below-default threshold — more strokes than default',
    settings: {
      threshold: 0.02,
      k: 2.0,
      sigma: 1.25,
      edgeGain: 1.3,
      smooth: 0,
      simplify: 1.0,
      minLineLength: 1.2,
    },
  },
  {
    id: 'bold',
    label: 'Bold',
    blurb: 'Higher threshold + k — stronger main outlines',
    settings: {
      threshold: 0.045,
      k: 2.4,
      sigma: 1.5,
      edgeGain: 1.4,
      smooth: 1,
      simplify: 1.4,
      minLineLength: 1.8,
      bilateralSpatial: 2,
      hysteresisLow: 0.35,
    },
  },
  {
    id: 'strong',
    label: 'Strong',
    blurb: 'High threshold + k — graphic, poster-like',
    settings: {
      threshold: 0.06,
      k: 2.6,
      sigma: 1.65,
      edgeGain: 1.75,
      smooth: 1,
      simplify: 1.6,
      minLineLength: 2.2,
      bilateralSpatial: 3,
      hysteresisLow: 0.4,
    },
  },
  {
    id: 'minimal',
    label: 'Minimal',
    blurb: 'Highest threshold + k — fewest lines, simple silhouette',
    settings: {
      threshold: 0.085,
      k: 2.85,
      sigma: 1.85,
      edgeGain: 1.5,
      smooth: 2,
      simplify: 2.0,
      minLineLength: 2.8,
      bilateralSpatial: 3,
      hysteresisLow: 0.45,
      coherenceFilter: 0.3,
    },
  },
]

type ImageStats = {
  mean: number
  std: number
}

function analyzeImage(imageData: ImageData): ImageStats {
  const { data, width, height } = imageData
  let sum = 0
  let sumSq = 0
  const step = Math.max(1, Math.floor((width * height) / 12000))
  let count = 0
  for (let i = 0; i < width * height; i += step) {
    const o = i * 4
    const alpha = data[o + 3] / 255
    const r = data[o] * alpha + 255 * (1 - alpha)
    const g = data[o + 1] * alpha + 255 * (1 - alpha)
    const b = data[o + 2] * alpha + 255 * (1 - alpha)
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    sum += lum
    sumSq += lum * lum
    count++
  }
  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  return { mean, std: Math.sqrt(variance) }
}

function brightnessForImage(stats: ImageStats): number {
  if (stats.mean > 170) return -40
  if (stats.mean > 145) return -20
  if (stats.mean < 85) return 40
  if (stats.mean < 110) return 20
  return 0
}

function contrastForImage(stats: ImageStats): number {
  if (stats.std < 35) return 2.3
  if (stats.std > 70) return 1.8
  return 2.0
}

function scorePathCount(pathCount: number, threshold: number): number {
  const target = threshold <= 0.015 ? 800 : threshold <= 0.025 ? 450 : threshold <= 0.04 ? 280 : 120
  return 100 - Math.abs(Math.log(pathCount + 1) - Math.log(target)) * 22
}

function formatDescription(template: PresetTemplate, settings: LineArtSettings, pathCount: number): string {
  const t = settings.threshold.toFixed(3)
  const k = settings.k.toFixed(2)
  return `${template.blurb} · thr ${t}, k ${k} · ${pathCount} paths`
}

export async function findLineArtPresets(
  imageData: ImageData,
  layout: LineArtLayout,
  count = PRESET_TEMPLATES.length,
): Promise<LineArtPreset[]> {
  await new Promise((r) => setTimeout(r, 0))

  const stats = analyzeImage(imageData)
  const brightness = brightnessForImage(stats)
  const contrast = contrastForImage(stats)

  const built: LineArtPreset[] = []

  for (const template of PRESET_TEMPLATES.slice(0, count)) {
    await new Promise((r) => setTimeout(r, 0))

    const settings = normalizeLineArtSettings(template.settings)
    const presetContrast = template.contrast ?? contrast

    const art = processLineArt(imageData, {
      ...layout,
      contrast: presetContrast,
      brightness,
      invert: false,
      settings,
    })

    const pathCount = art.paths.length
    const score = scorePathCount(pathCount, settings.threshold)

    built.push({
      id: template.id,
      label: template.label,
      description: formatDescription(template, settings, pathCount),
      contrast: presetContrast,
      brightness,
      invert: false,
      settings,
      pathCount,
      score,
    })
  }

  return built
}

export function applyLineArtPreset(
  options: {
    contrast: number
    brightness: number
    invert: boolean
    lineArt: LineArtSettings
  },
  preset: LineArtPreset,
): typeof options {
  return {
    contrast: preset.contrast,
    brightness: preset.brightness,
    invert: preset.invert,
    lineArt: normalizeLineArtSettings(preset.settings),
  }
}

/** Sliders intentionally varied between presets (for UI docs). */
export const LINE_ART_PRESET_VARIED_SLIDERS = [
  'Line threshold',
  'Scale ratio (k)',
  'Detail (sigma)',
  'Edge gain',
  'Smoothing',
  'Simplify',
  'Min line length',
] as const

export { DEFAULT_LINE_ART_SETTINGS, PRESET_TEMPLATES }
