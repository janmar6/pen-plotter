import type { HandwritingFont } from './handwriting-font'
import type { Glyph } from './handwriting-reader'
import { DEFAULT_MESSINESS, type Point } from './scene-model'
import { wrapLines, type CharBox } from './text-wrap'

type Metrics = { capHeight: number; letterGap: number; wordGap: number }

const CAPITALS = 'ABDEFHIKLMNPRTUVXZ'
const DOT_MM = 0.15

/** Typed characters that are written like one on the sheet. */
const SAME_AS: Record<string, string> = {
  '–': '-', '—': '-', '−': '-',
  '‘': "'", '’': "'", '`': "'", '´': "'",
  '“': '"', '”': '"', '„': '"', '«': '"', '»': '"',
}

const median = (values: number[], otherwise: number) =>
  values.length > 0 ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : otherwise

const metricsCache = new WeakMap<HandwritingFont, Metrics>()

/** Size and spacing, measured from the writer's own capitals and sentences. */
export function handwritingMetrics(font: HandwritingFont): Metrics {
  const cached = metricsCache.get(font)
  if (cached) return cached

  const heights = [...CAPITALS].flatMap((char) =>
    (font.glyphs[char] ?? []).map((glyph) => {
      const ys = glyph.strokes.flat().map((p) => p.y)
      return Math.max(...ys) - Math.min(...ys)
    }),
  )
  const capHeight = median(heights, 7)

  const letterGaps: number[] = []
  const wordGaps: number[] = []
  for (const { text, glyph } of font.lines) {
    if (!glyph) continue
    const spans = glyph.strokes
      .map((s) => [Math.min(...s.map((p) => p.x)), Math.max(...s.map((p) => p.x))])
      .sort((a, b) => a[0] - b[0])
    const gaps: number[] = []
    let end = spans[0]?.[1] ?? 0
    for (const [from, to] of spans.slice(1)) {
      // Smaller gaps are pen lifts inside one letter.
      if (from - end > capHeight * 0.07) gaps.push(from - end)
      end = Math.max(end, to)
    }
    gaps.sort((a, b) => b - a)
    const spaces = text.split(' ').length - 1
    wordGaps.push(...gaps.slice(0, spaces))
    letterGaps.push(...gaps.slice(spaces))
  }
  const letterGap = median(letterGaps, capHeight * 0.22)
  const metrics = {
    capHeight,
    letterGap,
    wordGap: Math.max(letterGap * 1.8, median(wordGaps, capHeight * 0.75)),
  }
  metricsCache.set(font, metrics)
  return metrics
}

/** Repeatable random number from 0 to 1 for a place in the text. */
function randomAt(seed: number, line: number, index: number, use: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b)
  for (const n of [line, index, use]) h = Math.imul(h ^ (n + 0x7f4a7c15) ^ (h >>> 15), 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

type Outline = { left: number[]; right: number[] }
const outlineCache = new WeakMap<Glyph, Outline>()
const BANDS = 20

/** Leftmost and rightmost ink at each height, from well above the capitals down to the tails. */
function outlineOf(glyph: Glyph, capHeight: number): Outline {
  const cached = outlineCache.get(glyph)
  if (cached) return cached
  const left = new Array<number>(BANDS).fill(Infinity)
  const right = new Array<number>(BANDS).fill(-Infinity)
  const band = (y: number) =>
    Math.max(0, Math.min(BANDS - 1, Math.floor((y / capHeight + 1.4) * (BANDS / 2))))
  for (const stroke of glyph.strokes) {
    stroke.forEach((p, i) => {
      const q = stroke[i + 1] ?? p
      const steps = Math.abs(band(q.y) - band(p.y)) * 2 + 1
      for (let s = 0; s <= steps; s++) {
        const x = p.x + ((q.x - p.x) * s) / steps
        const b = band(p.y + ((q.y - p.y) * s) / steps)
        left[b] = Math.min(left[b], x)
        right[b] = Math.max(right[b], x)
      }
    })
  }
  const outline = { left, right }
  outlineCache.set(glyph, outline)
  return outline
}

/** How much closer two letters can sit because their shapes leave room, as in "To" or "AV". */
function tuck(first: Glyph, second: Glyph, capHeight: number): number {
  const { right } = outlineOf(first, capHeight)
  const { left } = outlineOf(second, capHeight)
  let room = Infinity
  for (let b = 0; b < BANDS; b++) {
    // Neighbouring heights count too, so strokes don't end up touching diagonally.
    const reach = Math.max(right[b - 1] ?? -Infinity, right[b], right[b + 1] ?? -Infinity)
    room = Math.min(room, first.width - reach + left[b])
  }
  return Math.max(0, Math.min(room * 0.7, capHeight * 0.2))
}

function findGlyphs(font: HandwritingFont, char: string): Glyph[] | null {
  const plain = char.normalize('NFD')[0]
  for (const candidate of [
    char,
    SAME_AS[char],
    plain,
    char.toLowerCase(),
    char.toUpperCase(),
  ]) {
    const glyphs = candidate ? font.glyphs[candidate] : undefined
    if (glyphs && glyphs.length > 0) return glyphs
  }
  return null
}

export type HandwritingOptions = {
  /** Height of capitals, mm. */
  fontSize: number
  /** Baseline to baseline, as a multiple of fontSize. */
  lineSpacing: number
  /** Another seed gives another natural variation of the same text. */
  seed: number
  /** Start a new line when the text gets wider than this, mm. */
  wrapWidth?: number
  /** 0 = as neat as the samples, 1 = very messy. */
  messiness?: number
  /** Supplies characters that aren't on the handwriting sheet, sized for the given capital height. */
  fallback?: (char: string, capHeight: number) => Glyph | null
}

type PlacedChar = CharBox & {
  glyph: Glyph | null
  size: number
  angle: number
  lift: number
  slant: number
  /** Bends the letter a little, so no two are ever identical. */
  bend: (p: Point) => Point
}

/** Writes text with someone's own letters. The same seed always gives the same result. */
export function handwritingToPaths(
  text: string,
  font: HandwritingFont,
  { fontSize, lineSpacing, seed, wrapWidth, messiness = DEFAULT_MESSINESS, fallback }: HandwritingOptions,
): Point[][] {
  const { capHeight, letterGap, wordGap } = handwritingMetrics(font)
  const scale = fontSize / capHeight
  const mess = messiness * 2
  const lastUsed = new Map<Glyph[], number>()

  // Every letter is chosen before wrapping, so changing the width only moves letters around.
  const chars = [...text.replace(/…/g, '...')].map((char, index): PlacedChar => {
    /** Spread around zero, mostly close to it. */
    const wobble = (use: number) =>
      (randomAt(seed, 0, index, use) + randomAt(seed, 0, index, use + 50) - 1) * mess
    /** Half its own, half drifting slowly along the text, the way a hand does. */
    const vary = (use: number) => {
      const place = index / 6
      const step = Math.floor(place)
      const t = (place - step) ** 2 * (3 - 2 * (place - step))
      const from = randomAt(seed, 0, step, use + 100)
      const to = randomAt(seed, 0, step + 1, use + 100)
      return (from + (to - from) * t - 0.5) * mess + wobble(use) * 0.5
    }
    const bend = (p: Point) => p
    const blank = { char, glyph: null, size: 1, angle: 0, lift: 0, slant: 0, bend, inkStart: 0, inkEnd: 0 }
    if (/\s/.test(char)) {
      const gap = (wordGap - letterGap) * (1 + wobble(1) * 0.2)
      return { ...blank, advance: char === '\t' ? gap * 3 : gap }
    }
    const versions = findGlyphs(font, char)
    let glyph = versions?.[0] ?? fallback?.(char, capHeight) ?? null
    if (!glyph) return { ...blank, advance: 0 }
    if (versions && versions.length > 1) {
      // Never the same version twice in a row, as in "ll".
      let pick = Math.floor(randomAt(seed, 0, index, 2) * versions.length)
      if (pick === lastUsed.get(versions)) pick = (pick + 1) % versions.length
      lastUsed.set(versions, pick)
      glyph = versions[pick]
    }
    const size = 1 + vary(3) * 0.05
    const phase = (use: number) => randomAt(seed, 0, index, use) * Math.PI * 2
    const [a, b, c, d] = [phase(10), phase(11), phase(12), phase(13)]
    const strength = capHeight * 0.03 * mess
    return {
      char,
      glyph,
      size,
      angle: vary(4) * 0.035,
      lift: vary(5) * capHeight * 0.035,
      slant: vary(7) * 0.045,
      bend: (p) => {
        const u = p.x / capHeight
        const v = p.y / capHeight
        return {
          x: p.x + strength * (Math.sin(v * 2.4 + a) + 0.5 * Math.sin(v * 5 + b)),
          y: p.y + strength * (Math.sin(u * 2.8 + c) + 0.5 * Math.sin(u * 5.5 + d)),
        }
      },
      inkStart: 0,
      inkEnd: glyph.width * size,
      advance: glyph.width * size + letterGap * Math.max(0.6, 1 + vary(6) * 0.35),
    }
  })
  chars.forEach((box, i) => {
    const next = chars[i + 1]?.glyph
    if (box.glyph && next) box.advance -= tuck(box.glyph, next, capHeight) * box.size
  })

  const paths: Point[][] = []
  // Lines don't start exactly below each other; the box keeps room for the ones furthest in.
  const deepestIndent = capHeight * 0.3 * mess
  const room = wrapWidth === undefined ? undefined : Math.max(0, wrapWidth / scale - deepestIndent)
  wrapLines(chars, room).forEach((indexes, line) => {
    const wobble = (use: number) =>
      (randomAt(seed, line + 1, 0, use) + randomAt(seed, line + 1, 0, use + 50) - 1) * mess
    const baseline = fontSize * (1 + line * lineSpacing + (line > 0 ? wobble(2) * 0.08 : 0))
    const slope = wobble(0) * 0.006
    const phase = randomAt(seed, line + 1, 0, 1) * Math.PI * 2
    let x = deepestIndent * randomAt(seed, line + 1, 0, 3)

    for (const index of indexes) {
      const { glyph, size, angle, lift, slant, bend, advance } = chars[index]
      if (glyph) {
        const cos = Math.cos(angle) * size
        const sin = Math.sin(angle) * size
        const middle = glyph.width / 2
        const drift = x * slope + Math.sin(x / (capHeight * 6) + phase) * capHeight * 0.03 * mess + lift
        for (const stroke of glyph.strokes) {
          const placed = stroke.map((raw) => {
            const p = bend(raw)
            const px = p.x - middle - p.y * slant
            return {
              x: (x + middle * size + px * cos - p.y * sin) * scale,
              y: baseline + (drift + px * sin + p.y * cos) * scale,
            }
          })
          const [first] = placed
          // A quick dot can be read as a point without length, which would leave no ink.
          const isDot = placed.every((p) => Math.hypot(p.x - first.x, p.y - first.y) < DOT_MM)
          paths.push(isDot ? [first, { x: first.x + DOT_MM, y: first.y + DOT_MM }] : placed)
        }
      }
      x += advance
    }
  })
  return paths
}
