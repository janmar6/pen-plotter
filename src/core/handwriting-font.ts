import type { Glyph, ReadLine, ReadPage } from './handwriting-reader'

/** Someone's handwriting: every usable version of each character, in millimetres. */
export type HandwritingFont = {
  version: 1
  glyphs: Record<string, Glyph[]>
  /** Whole sentences, kept for their natural spacing. */
  lines: ReadLine[]
}

const STORAGE_KEY = 'penplotter-handwriting'
/** Characters that sit on the line, used to find where the writer really placed it. */
const ON_BASELINE = 'abcdehiklmnorstuvwxzABCDEHIKLMNOPRSTUVWXZ'

/** Keeps the clearer photo when the same page was photographed twice. */
export function bestPages(pages: ReadPage[]): ReadPage[] {
  const best = new Map<number, ReadPage>()
  for (const page of pages) {
    const current = best.get(page.number)
    if (!current || page.contrast > current.contrast) best.set(page.number, page)
  }
  return [...best.values()].sort((a, b) => a.number - b.number)
}

export const cellKey = (cell: { char: string; variant: number }) => `${cell.char}${cell.variant}`

export function buildHandwritingFont(
  pages: ReadPage[],
  excluded: ReadonlySet<string> = new Set(),
): HandwritingFont {
  const cells = pages.flatMap((p) => p.cells).filter((c) => c.glyph && !excluded.has(cellKey(c)))
  const bottoms = cells
    .filter((c) => ON_BASELINE.includes(c.char))
    .map((c) => Math.max(...c.glyph!.strokes.flat().map((p) => p.y)))
    .sort((a, b) => a - b)
  // People tend to float a little above a printed line; count that as their baseline.
  const float = bottoms.length > 0 ? bottoms[Math.floor(bottoms.length / 2)] : 0
  const settle = (glyph: Glyph): Glyph => ({
    ...glyph,
    strokes: glyph.strokes.map((s) =>
      s.map((p) => ({ x: p.x, y: Math.round((p.y - float) * 1000) / 1000 })),
    ),
  })

  const glyphs: Record<string, Glyph[]> = {}
  for (const { char, glyph } of cells) (glyphs[char] ??= []).push(settle(glyph!))
  return { version: 1, glyphs, lines: pages.flatMap((p) => p.lines).filter((l) => l.glyph) }
}

/** Undefined until storage has been read. */
let current: HandwritingFont | null | undefined

export function saveHandwritingFont(font: HandwritingFont): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(font))
    current = font
    return true
  } catch {
    return false
  }
}

/** The saved handwriting, or null. Read from storage once, then kept in memory. */
export function loadHandwritingFont(): HandwritingFont | null {
  if (current === undefined) current = readStoredFont()
  return current
}

function readStoredFont(): HandwritingFont | null {
  try {
    const font = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as HandwritingFont | null
    return font?.version === 1 && font.glyphs ? font : null
  } catch {
    return null
  }
}

const FILE_TYPE = 'penplotter-handwriting'

export const serializeHandwriting = (font: HandwritingFont): string =>
  JSON.stringify({ type: FILE_TYPE, ...font })

const isGlyph = (value: unknown): value is Glyph => {
  const glyph = value as Glyph | null
  return (
    Number.isFinite(glyph?.width) &&
    Array.isArray(glyph?.strokes) &&
    glyph.strokes.length > 0 &&
    glyph.strokes.every(
      (s) =>
        Array.isArray(s) && s.length > 0 && s.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)),
    )
  )
}

/** Reads a saved handwriting file, or gives null if it's something else or damaged. */
export function parseHandwriting(json: string): HandwritingFont | null {
  try {
    const data = JSON.parse(json) as Partial<HandwritingFont> & { type?: string }
    if (data?.type !== FILE_TYPE || data.version !== 1 || !data.glyphs || !Array.isArray(data.lines)) return null
    const characters = Object.values(data.glyphs)
    if (characters.length === 0) return null
    if (!characters.every((g) => Array.isArray(g) && g.length > 0 && g.every(isGlyph))) return null
    if (!data.lines.every((l) => typeof l?.text === 'string' && isGlyph(l.glyph))) return null
    return { version: 1, glyphs: data.glyphs, lines: data.lines }
  } catch {
    return null
  }
}
