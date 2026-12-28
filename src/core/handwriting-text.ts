import type { HandwritingFont } from './handwriting-font'
import type { Glyph } from './handwriting-reader'
import type { Point } from './scene-model'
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
  /** Supplies characters that aren't on the handwriting sheet, sized for the given capital height. */
  fallback?: (char: string, capHeight: number) => Glyph | null
}

type PlacedChar = CharBox & { glyph: Glyph | null; size: number; angle: number; lift: number }

/** Writes text with someone's own letters. The same seed always gives the same result. */
export function handwritingToPaths(
  text: string,
  font: HandwritingFont,
  { fontSize, lineSpacing, seed, wrapWidth, fallback }: HandwritingOptions,
): Point[][] {
  const { capHeight, letterGap, wordGap } = handwritingMetrics(font)
  const scale = fontSize / capHeight
  const lastUsed = new Map<Glyph[], number>()

  // Every letter is chosen before wrapping, so changing the width only moves letters around.
  const chars = [...text.replace(/…/g, '...')].map((char, index): PlacedChar => {
    /** Spread around zero, mostly close to it. */
    const wobble = (use: number) =>
      randomAt(seed, 0, index, use) + randomAt(seed, 0, index, use + 50) - 1
    const blank = { char, glyph: null, size: 1, angle: 0, lift: 0, inkStart: 0, inkEnd: 0 }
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
    const size = 1 + wobble(3) * 0.05
    return {
      char,
      glyph,
      size,
      angle: wobble(4) * 0.035,
      lift: wobble(5) * capHeight * 0.035,
      inkStart: 0,
      inkEnd: glyph.width * size,
      advance: glyph.width * size + letterGap * (1 + wobble(6) * 0.35),
    }
  })

  const paths: Point[][] = []
  wrapLines(chars, wrapWidth === undefined ? undefined : wrapWidth / scale).forEach((indexes, line) => {
    const wobble = (use: number) =>
      randomAt(seed, line + 1, 0, use) + randomAt(seed, line + 1, 0, use + 50) - 1
    const baseline = fontSize * (1 + line * lineSpacing)
    const slope = wobble(0) * 0.006
    const phase = randomAt(seed, line + 1, 0, 1) * Math.PI * 2
    let x = 0

    for (const index of indexes) {
      const { glyph, size, angle, lift, advance } = chars[index]
      if (glyph) {
        const cos = Math.cos(angle) * size
        const sin = Math.sin(angle) * size
        const middle = glyph.width / 2
        const drift = x * slope + Math.sin(x / (capHeight * 6) + phase) * capHeight * 0.03 + lift
        for (const stroke of glyph.strokes) {
          const placed = stroke.map((p) => ({
            x: (x + middle * size + (p.x - middle) * cos - p.y * sin) * scale,
            y: baseline + (drift + (p.x - middle) * sin + p.y * cos) * scale,
          }))
          if (placed.length === 1) placed.push({ x: placed[0].x + DOT_MM, y: placed[0].y + DOT_MM })
          paths.push(placed)
        }
      }
      x += advance
    }
  })
  return paths
}
