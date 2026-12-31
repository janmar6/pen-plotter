import type { Point } from './scene-model'

/** A picture as something to draw lines over: `toneAt` gives 0 (no ink) to 255 at a spot in mm. */
export type ToneArea = {
  x: number
  y: number
  widthMm: number
  heightMm: number
  toneAt: (x: number, y: number) => number
}

export type HatchDirection = 'horizontal' | 'vertical' | 'cross'

/** The tone is measured at up to this many spots across; the pen can't show more. */
export const GRID_MAX_TONE = 256

/** Lighter than this gets no ink at all. */
export const TONE_SKIP = 6
const HATCH_MIN_SPACING_MM = 0.5
const HATCH_MAX_SPACING_MM = 10
const HATCH_PITCH_PER_ANGLE_MM = 0.3
/** Shorter dashes read as specks and each costs a pen lift. */
const HATCH_MIN_SEGMENT_MM = 0.8
/** Each level halves the lines drawn: level 0 = every line, 1 = every 2nd, … */
const HATCH_LEVELS = 5
/** How far apart along a line the tone is looked at. */
const HATCH_STEP_MM = 0.35

/** Later angles only appear in darker areas. */
const ANGLES: Record<HatchDirection, number[]> = {
  horizontal: [0],
  vertical: [Math.PI / 2],
  cross: [0, Math.PI / 2],
}

/** Angles overlap, so each one is spaced out to keep solid black from flooding. */
export function hatchPitch(direction: HatchDirection): number {
  return Math.max(HATCH_MIN_SPACING_MM, HATCH_PITCH_PER_ANGLE_MM * ANGLES[direction].length)
}

/** Sparse lines show in light areas; the lines between them only where it's darker. */
function hatchLineLevel(index: number): number {
  let level = 0
  while (level < HATCH_LEVELS - 1 && index % 2 ** (level + 1) === 0) level++
  return level
}

/** Darkness (0–1) at which lines of this level are needed to reach the right spacing. */
function hatchLevelMinTone(level: number, pitchMm: number): number {
  const spacing = pitchMm * 2 ** level
  const tone =
    Math.log(HATCH_MAX_SPACING_MM / spacing) /
    Math.log(HATCH_MAX_SPACING_MM / pitchMm)
  return Math.min(0.95, tone)
}

function clipLineToRect(
  px: number,
  py: number,
  dx: number,
  dy: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): { a: Point; b: Point } | null {
  const x2 = rx + rw
  const y2 = ry + rh
  const points: Point[] = []

  function addAt(t: number) {
    points.push({ x: px + dx * t, y: py + dy * t })
  }

  if (Math.abs(dx) > 1e-9) {
    for (const x of [rx, x2]) {
      const t = (x - px) / dx
      const y = py + dy * t
      if (y >= ry - 1e-9 && y <= y2 + 1e-9) addAt(t)
    }
  }
  if (Math.abs(dy) > 1e-9) {
    for (const y of [ry, y2]) {
      const t = (y - py) / dy
      const x = px + dx * t
      if (x >= rx - 1e-9 && x <= x2 + 1e-9) addAt(t)
    }
  }

  if (points.length < 2) return null

  let bestA = points[0]
  let bestB = points[0]
  let maxDist = -1
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dist = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)
      if (dist > maxDist) {
        maxDist = dist
        bestA = points[i]
        bestB = points[j]
      }
    }
  }

  return maxDist > 0.1 ? { a: bestA, b: bestB } : null
}

function darkParts(area: ToneArea, from: Point, to: Point, threshold: number): [Point, Point][] {
  const parts: [Point, Point][] = []
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  if (length < 0.01) return parts
  const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  let start: Point | null = null
  for (let d = 0; d <= length; d += HATCH_STEP_MM) {
    const p = { x: from.x + ux * d, y: from.y + uy * d }
    const tone = area.toneAt(p.x, p.y)
    if (tone >= threshold && tone >= TONE_SKIP) start ??= p
    else if (start) {
      if (Math.hypot(p.x - start.x, p.y - start.y) >= HATCH_MIN_SEGMENT_MM) parts.push([start, p])
      start = null
    }
  }
  if (start) parts.push([start, to])
  return parts
}

/** Straight lines that lie closer together where it is darker. */
export function hatchLines(area: ToneArea, direction: HatchDirection, threshold: number, pitchMm = hatchPitch(direction)): [Point, Point][] {
  const out: [Point, Point][] = []
  const { widthMm, heightMm } = area
  const angles = ANGLES[direction]
  const cx = area.x + widthMm / 2
  const cy = area.y + heightMm / 2
  const lineCount = Math.ceil(Math.hypot(widthMm, heightMm) / 2 / pitchMm)

  angles.forEach((angle, layer) => {
    const dirX = Math.cos(angle)
    const dirY = Math.sin(angle)
    const layerMinTone = threshold + ((255 - threshold) * layer) / angles.length
    for (let line = -lineCount; line <= lineCount; line++) {
      const offset = line * pitchMm
      const clipped = clipLineToRect(cx - dirY * offset, cy + dirX * offset, dirX, dirY, area.x, area.y, widthMm, heightMm)
      if (!clipped) continue
      const needed = Math.max(layerMinTone, hatchLevelMinTone(hatchLineLevel(line), pitchMm) * 255)
      out.push(...darkParts(area, clipped.a, clipped.b, needed))
    }
  })
  return out
}

export const DEFAULT_WAVE_SPACING_MM = 2
/** Points per wave: enough to look round without flooding the plan with moves. */
const WAVE_POINTS = 8
/** Wavelength in the lightest and darkest areas. */
const WAVE_LONG_MM = 5
const WAVE_SHORT_MM = 1

/** Horizontal lines that wiggle taller and tighter where it is darker. */
export function waveLines(area: ToneArea, spacingMm: number, threshold: number): Point[][] {
  const out: Point[][] = []
  const { widthMm, heightMm } = area
  const spacing = Math.max(0.8, spacingMm)
  const rows = Math.max(1, Math.floor(heightMm / spacing))
  for (let row = 0; row < rows; row++) {
    const baseY = area.y + (heightMm - (rows - 1) * spacing) / 2 + row * spacing
    let points: Point[] = []
    let phase = 0
    const flush = () => {
      if (points.length > 1 && points[points.length - 1].x - points[0].x >= HATCH_MIN_SEGMENT_MM) out.push(points)
      points = []
    }
    let x = area.x
    while (x <= area.x + widthMm) {
      const tone = area.toneAt(x, baseY)
      const t = Math.max(0, Math.min(1, tone / 255))
      if (tone < threshold) flush()
      else {
        const y = baseY + Math.sin(phase) * spacing * 0.5 * t
        points.push({ x, y: Math.max(area.y, Math.min(area.y + heightMm, y)) })
        phase += (2 * Math.PI) / WAVE_POINTS
      }
      x += (WAVE_LONG_MM * (WAVE_SHORT_MM / WAVE_LONG_MM) ** t) / WAVE_POINTS
    }
    flush()
  }
  return out
}
