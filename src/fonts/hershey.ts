import type { Point } from '@/core/scene-model'
import { DEFAULT_LINE_SPACING } from '@/core/scene-model'
import { FUTURAL_B64, ROWMANS_B64, SCRIPTS_B64 } from './hershey-font-data'

export type HersheyFontId = 'sans' | 'script' | 'mono'

export const HERSHEY_FONTS: { id: HersheyFontId; label: string }[] = [
  { id: 'sans', label: 'Sans (regular)' },
  { id: 'script', label: 'Script (cursive)' },
  { id: 'mono', label: 'Monospace' },
]

export const DEFAULT_HERSHEY_FONT: HersheyFontId = 'sans'

type CharacterDescriptor = {
  left: number
  right: number
  penCommands: [number, number][][]
}

type FontTable = {
  glyphs: CharacterDescriptor[]
  monospace: boolean
  cellWidth: number
}

/** Nominal cap height in Hershey font units — same scale for every line. */
const HERSHEY_CAP_HEIGHT = 21

const FAT_OFFSET_RATIO = 0.055
const MIN_FAT_OFFSET_MM = 0.25
const MAX_FAT_OFFSET_MM = 0.6

/** Estonian / German extended Latin — base letter + hand-drawn diacritic marks. */
const EXTENDED_LATIN: Record<string, { base: string; mark: 'umlaut' | 'tilde' }> = {
  ä: { base: 'a', mark: 'umlaut' },
  Ä: { base: 'A', mark: 'umlaut' },
  ö: { base: 'o', mark: 'umlaut' },
  Ö: { base: 'O', mark: 'umlaut' },
  ü: { base: 'u', mark: 'umlaut' },
  Ü: { base: 'U', mark: 'umlaut' },
  õ: { base: 'o', mark: 'tilde' },
  Õ: { base: 'O', mark: 'tilde' },
}

type ResolvedChar = { base: string; mark?: 'umlaut' | 'tilde' }

function resolveChar(ch: string): ResolvedChar {
  const mapped = EXTENDED_LATIN[ch]
  if (mapped) return mapped
  if (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 126) return { base: ch }
  return { base: ' ' }
}

function isUppercaseBase(base: string): boolean {
  return base >= 'A' && base <= 'Z'
}

function glyphBoundsY(d: CharacterDescriptor): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  for (const cmd of d.penCommands) {
    for (const [_, y] of cmd) {
      min = Math.min(min, y)
      max = Math.max(max, y)
    }
  }
  return { min, max }
}

function diacriticMarksFor(d: CharacterDescriptor, mark: 'umlaut' | 'tilde', base: string): [number, number][][] {
  const cx = (d.left + d.right) / 2
  const { min: minY } = glyphBoundsY(d)
  const gap = isUppercaseBase(base) ? 3 : 2.5
  // Output coords: smaller y = top of page. Marks go above the glyph by sitting below
  // the letter's lowest Hershey Y (most negative = bottom of stroke data).
  const y = minY - gap

  if (mark === 'umlaut') {
    const dx = Math.max(2, (d.right - d.left) * 0.18)
    const dot = (x: number): [number, number][] => [
      [x, y],
      [x + 0.8, y],
    ]
    return [dot(cx - dx), dot(cx + dx)]
  }

  const hw = Math.max(3.5, (d.right - d.left) * 0.34)
  const amp = isUppercaseBase(base) ? 1.2 : 1.0
  // Left → right: low, high, low, high.
  return [
    [
      [cx - hw * 0.75, y + amp],
      [cx - hw * 0.25, y - amp],
      [cx + hw * 0.25, y + amp],
      [cx + hw * 0.75, y - amp],
    ],
  ]
}

function parseCharacterDescriptor(descriptor: string): CharacterDescriptor {
  const R = 'R'.charCodeAt(0)
  const left = descriptor.charCodeAt(8) - R
  const right = descriptor.charCodeAt(9) - R
  const numVertices = parseInt(descriptor.substring(5, 8), 10) - 1

  let currentPath: [number, number][] = []
  const penCommands: [number, number][][] = [currentPath]

  for (let i = 0; i < numVertices; i++) {
    const x = descriptor.charCodeAt(10 + i * 2) - R
    const y = descriptor.charCodeAt(11 + i * 2) - R
    if (x === -50 && y === 0) {
      currentPath = []
      penCommands.push(currentPath)
    } else {
      currentPath.push([x, y])
    }
  }

  return { left, right, penCommands }
}

function loadFontTable(b64: string, monospace = false): FontTable {
  const glyphs: CharacterDescriptor[] = []
  const ascii = atob(b64)
  for (const line of ascii.split('\n')) {
    if (line.trim().length) glyphs.push(parseCharacterDescriptor(line))
  }

  let cellWidth = 16
  if (monospace) {
    const space = glyphs[0]
    cellWidth = space.right - space.left
  }

  return { glyphs, monospace, cellWidth }
}

const FONT_TABLES: Record<HersheyFontId, FontTable> = {
  sans: loadFontTable(FUTURAL_B64),
  script: loadFontTable(SCRIPTS_B64),
  mono: loadFontTable(ROWMANS_B64, true),
}

function glyphForChar(table: FontTable, ch: string): CharacterDescriptor {
  const code = ch.charCodeAt(0)
  if (code >= 32 && code <= 126) return table.glyphs[code - 32] ?? table.glyphs[0]
  return table.glyphs[0]
}

function advanceForGlyph(table: FontTable, d: CharacterDescriptor): number {
  if (!table.monospace) return d.right - d.left
  return Math.max(table.cellWidth, d.right - d.left)
}

function stringToPaths(string: string, table: FontTable): [number, number][][] {
  if (!string.length) return []

  const resolved = string.split('').map((ch) => resolveChar(ch))

  let paths: [number, number][][] = []
  let cursorX = 0

  for (const { base, mark } of resolved) {
    const d = glyphForChar(table, base)
    paths = paths.concat(
      d.penCommands.map((cmd) => cmd.map(([x, y]) => [cursorX - d.left + x, -y])),
    )
    if (mark) {
      paths = paths.concat(
        diacriticMarksFor(d, mark, base).map((cmd) =>
          cmd.map(([x, y]) => [cursorX - d.left + x, -y]),
        ),
      )
    }
    cursorX += advanceForGlyph(table, d)
  }

  return paths
}

function lineToPaths(line: string, fontSize: number, table: FontTable): Point[][] {
  if (!line) return []

  const paths = stringToPaths(line, table)
  const scale = fontSize / HERSHEY_CAP_HEIGHT

  let minY = Infinity
  let maxY = -Infinity
  for (const path of paths) {
    for (const [_, y] of path) {
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  const flipY = maxY

  return paths
    .map((path) =>
      path.map(([x, y]) => ({
        x: x * scale,
        y: (flipY - y) * scale,
      })),
    )
    .filter((path) => path.length >= 2)
}

function parallelOffsetPath(path: Point[], offset: number): Point[] {
  if (path.length < 2) return path

  const out: Point[] = []
  for (let i = 0; i < path.length; i++) {
    let dx = 0
    let dy = 0
    if (i === 0) {
      dx = path[1].x - path[0].x
      dy = path[1].y - path[0].y
    } else if (i === path.length - 1) {
      dx = path[i].x - path[i - 1].x
      dy = path[i].y - path[i - 1].y
    } else {
      dx = path[i + 1].x - path[i - 1].x
      dy = path[i + 1].y - path[i - 1].y
    }
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    out.push({ x: path[i].x + nx * offset, y: path[i].y + ny * offset })
  }
  return out
}

function fattenPaths(paths: Point[][], fontSize: number): Point[][] {
  const offset = Math.min(MAX_FAT_OFFSET_MM, Math.max(MIN_FAT_OFFSET_MM, fontSize * FAT_OFFSET_RATIO))
  const second = paths.map((path) => parallelOffsetPath(path, offset))
  return [...paths, ...second]
}

export function textToPaths(
  text: string,
  fontSize: number,
  lineSpacing = DEFAULT_LINE_SPACING,
  fat = false,
  font: HersheyFontId = DEFAULT_HERSHEY_FONT,
): Point[][] {
  if (!text) return []

  const table = FONT_TABLES[font] ?? FONT_TABLES.sans
  const lines = text.split('\n')
  const leading = fontSize * lineSpacing
  const allPaths: Point[][] = []

  for (let i = 0; i < lines.length; i++) {
    const linePaths = lineToPaths(lines[i], fontSize, table)
    const yOffset = i * leading
    for (const path of linePaths) {
      allPaths.push(path.map((p) => ({ x: p.x, y: p.y + yOffset })))
    }
  }

  return fat ? fattenPaths(allPaths, fontSize) : allPaths
}

export function estimateTextWidth(text: string, fontSize: number, font: HersheyFontId = DEFAULT_HERSHEY_FONT): number {
  if (!text) return 0
  const table = FONT_TABLES[font] ?? FONT_TABLES.sans
  const scale = fontSize / HERSHEY_CAP_HEIGHT
  let width = 0
  for (const ch of text.split('\n')[0] ?? '') {
    const { base } = resolveChar(ch)
    width += advanceForGlyph(table, glyphForChar(table, base))
  }
  return width * scale
}
