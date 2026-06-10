import type { Point } from '@/core/scene-model'
import { ROWMANS_B64 } from './rowmans-data'

type CharacterDescriptor = {
  number: number
  left: number
  right: number
  penCommands: [number, number][][]
}

type HersheyBounds = {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

type HersheyResult = {
  bounds: HersheyBounds
  paths: [number, number][][]
}

const CHARACTER_NUMBERS: Record<string, number> = {
  A: 501, B: 502, C: 503, D: 504, E: 505, F: 506, G: 507, H: 508, I: 509,
  J: 510, K: 511, L: 512, M: 513, N: 514, O: 515, P: 516, Q: 517, R: 518,
  S: 519, T: 520, U: 521, V: 522, W: 523, X: 524, Y: 525, Z: 526,
  a: 601, b: 602, c: 603, d: 604, e: 605, f: 606, g: 607, h: 608, i: 609,
  j: 610, k: 611, l: 612, m: 613, n: 614, o: 615, p: 616, q: 617, r: 618,
  s: 619, t: 620, u: 621, v: 622, w: 623, x: 624, y: 625, z: 626,
  ' ': 699,
  '0': 700, '1': 701, '2': 702, '3': 703, '4': 704,
  '5': 705, '6': 706, '7': 707, '8': 708, '9': 709,
  '.': 710, ',': 711, ':': 712, ';': 713, '!': 714, '?': 715,
  '"': 717, '°': 718, '$': 719, '/': 720, '(': 721, ')': 722,
  '|': 723, '-': 724, '+': 725, '=': 726, "'": 731, '#': 733,
  '&': 734, '\\': 804, _: 999, '*': 2219, '[': 2223, ']': 2224,
  '{': 2225, '}': 2226, '<': 2241, '>': 2242, '~': 2246, '%': 2271, '@': 2273,
}

function parseCharacterDescriptor(descriptor: string): CharacterDescriptor {
  const R = 'R'.charCodeAt(0)
  const number = parseInt(descriptor.substring(0, 5), 10)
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

  return { number, left, right, penCommands }
}

function loadFont(): Record<number, CharacterDescriptor> {
  const ascii = atob(ROWMANS_B64)
  const font: Record<number, CharacterDescriptor> = {}
  for (const line of ascii.split('\n')) {
    if (line.trim().length) {
      const descriptor = parseCharacterDescriptor(line)
      font[descriptor.number] = descriptor
    }
  }
  return font
}

const rowmans = loadFont()

/** Nominal cap height in Hershey Roman font units — same scale for every line. */
const HERSHEY_CAP_HEIGHT = 21
import { DEFAULT_LINE_SPACING } from '@/core/scene-model'

const FAT_OFFSET_RATIO = 0.055
const MIN_FAT_OFFSET_MM = 0.25
const MAX_FAT_OFFSET_MM = 0.6

/** Match the original hershey npm package: paths use screen Y (negated). */
function stringToPaths(string: string): HersheyResult {
  if (!string.length) {
    return { bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 }, paths: [] }
  }

  const space = rowmans[CHARACTER_NUMBERS[' ']]
  const descriptors = string.split('').map((ch) => rowmans[CHARACTER_NUMBERS[ch]] ?? space)

  const bounds = descriptors.reduce(
    (acc, d) => {
      acc.width += d.right - d.left
      d.penCommands.forEach((cmd) => {
        cmd.forEach(([_, y]) => {
          const sy = -y
          acc.minY = Math.min(acc.minY, sy)
          acc.maxY = Math.max(acc.maxY, sy)
        })
      })
      return acc
    },
    { width: 0, minY: Infinity, maxY: -Infinity },
  )

  const resultBounds: HersheyBounds = {
    minX: -bounds.width / 2,
    maxX: bounds.width / 2,
    minY: bounds.minY,
    maxY: bounds.maxY,
  }

  let paths: [number, number][][] = []
  let cursorX = resultBounds.minX

  for (const d of descriptors) {
    paths = paths.concat(
      d.penCommands.map((cmd) =>
        cmd.map(([x, y]) => [cursorX - d.left + x, -y]),
      ),
    )
    cursorX += d.right - d.left
  }

  return { bounds: resultBounds, paths }
}

function lineToPaths(line: string, fontSize: number): Point[][] {
  if (!line) return []

  const result = stringToPaths(line)
  const scale = fontSize / HERSHEY_CAP_HEIGHT
  const flipY = result.bounds.maxY

  // Fixed scale for consistent size; per-line maxY flip for correct orientation (Y-down paper).
  return result.paths
    .map((path) =>
      path.map(([x, y]) => ({
        x: (x - result.bounds.minX) * scale,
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
): Point[][] {
  if (!text) return []

  const lines = text.split('\n')
  const leading = fontSize * lineSpacing
  const allPaths: Point[][] = []

  for (let i = 0; i < lines.length; i++) {
    const linePaths = lineToPaths(lines[i], fontSize)
    const yOffset = i * leading
    for (const path of linePaths) {
      allPaths.push(path.map((p) => ({ x: p.x, y: p.y + yOffset })))
    }
  }

  return fat ? fattenPaths(allPaths, fontSize) : allPaths
}

export function estimateTextWidth(text: string, fontSize: number): number {
  if (!text) return 0
  const result = stringToPaths(text)
  const scale = fontSize / HERSHEY_CAP_HEIGHT
  return (result.bounds.maxX - result.bounds.minX) * scale
}
