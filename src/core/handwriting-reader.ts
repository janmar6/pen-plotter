import {
  handwritingSheetPages,
  type SheetCell,
  type SheetPage,
  type SheetRect,
} from './handwriting-sheet'
import { thinEdges } from './line-art-pixels'
import type { Point } from './scene-model'
import { skeletonToStrokes } from './skeleton-strokes'

/** One written version of a character. Millimetres; x from its left edge, y from the baseline (down is positive). */
export type Glyph = { strokes: Point[][]; width: number }

export type ReadCell = { char: string; variant: number; glyph: Glyph | null }
export type ReadLine = { text: string; glyph: Glyph | null }

export type ReadPage = {
  number: number
  cells: ReadCell[]
  lines: ReadLine[]
  /** How dark the writing is against the paper; used to pick the better of two photos. */
  contrast: number
}

/** Projective transform, row by row; the ninth value is 1. */
type Homography = number[]

const PX_PER_MM = 14
/** Extra area around each box, so its frame can be found even on a curled sheet. */
const SEARCH_MM = 1.3
const INK_DARKNESS = 0.3
const SMOOTH_MM = 0.16
const SIMPLIFY_MM = 0.025
const MIN_MARK_MM2 = 0.04
const PINHOLE_MM2 = 0.06

function applyHomography(m: Homography, x: number, y: number): Point {
  const d = m[6] * x + m[7] * y + 1
  return { x: (m[0] * x + m[1] * y + m[2]) / d, y: (m[3] * x + m[4] * y + m[5]) / d }
}

/** Finds the transform that maps four points onto four others. */
function solveHomography(from: Point[], to: Point[]): Homography {
  const rows: number[][] = []
  from.forEach(({ x, y }, i) => {
    const { x: u, y: v } = to[i]
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v])
  })
  for (let c = 0; c < 8; c++) {
    let pivot = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r
    ;[rows[c], rows[pivot]] = [rows[pivot], rows[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const f = rows[r][c] / rows[c][c]
      for (let k = c; k < 9; k++) rows[r][k] -= f * rows[c][k]
    }
  }
  return rows.map((row, i) => row[8] / row[i])
}

const centreOf = (r: SheetRect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })

type Blob = { x: number; y: number; size: number }

/** Solid dark squares in a reduced copy of the photo. */
function findSquares(gray: Uint8Array, w: number, h: number, threshold: number): Blob[] {
  const seen = new Uint8Array(w * h)
  const blobs: Blob[] = []
  for (let s = 0; s < gray.length; s++) {
    if (seen[s] || gray[s] >= threshold) continue
    let area = 0
    let sumX = 0
    let sumY = 0
    let minX = w
    let maxX = 0
    let minY = h
    let maxY = 0
    const stack = [s]
    seen[s] = 1
    while (stack.length > 0) {
      const p = stack.pop()!
      const x = p % w
      const y = (p - x) / w
      area++
      sumX += x
      sumY += y
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (n >= 0 && n < gray.length && !seen[n] && gray[n] < threshold) {
          seen[n] = 1
          stack.push(n)
        }
      }
    }
    const bw = maxX - minX + 1
    const bh = maxY - minY + 1
    const longest = Math.max(w, h)
    const squarish = Math.max(bw, bh) / Math.min(bw, bh) < 1.5 && area / (bw * bh) > 0.65
    if (squarish && bw > longest * 0.006 && bw < longest * 0.06) {
      blobs.push({ x: sumX / area, y: sumY / area, size: Math.sqrt(area) })
    }
  }
  return blobs
}

type LocatedPage = { page: SheetPage; toPhoto: Homography }

function locatePage(photo: ImageData): LocatedPage | null {
  const { data, width, height } = photo
  const step = Math.max(1, Math.floor(Math.max(width, height) / 1600))
  const w = Math.floor(width / step)
  const h = Math.floor(height / step)
  const gray = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * step * width + x * step) * 4
      gray[y * w + x] = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11
    }
  }
  const pages = handwritingSheetPages()
  const darkAt = (m: Homography, p: Point, threshold: number) => {
    const q = applyHomography(m, p.x, p.y)
    const x = Math.round(q.x / step)
    const y = Math.round(q.y / step)
    return x >= 0 && y >= 0 && x < w && y < h && gray[y * w + x] < threshold
  }

  const levelAt = (m: Homography, x: number, y: number) => {
    const q = applyHomography(m, x, y)
    const px = Math.round(q.x / step)
    const py = Math.round(q.y / step)
    return px >= 0 && py >= 0 && px < w && py < h ? gray[py * w + px] : 0
  }
  /** Dark right up to its edges and clearly lighter just outside them. */
  const isPrintedSquare = (m: Homography, r: SheetRect, threshold: number) => {
    const c = centreOf(r)
    const inside = r.width / 2 - 1
    const outside = r.width / 2 + 1.5
    return [[1, 0], [0, 1], [-1, 0], [0, -1]].every(
      ([dx, dy]) =>
        levelAt(m, c.x + dx * inside, c.y + dy * inside) < threshold + 20 &&
        levelAt(m, c.x + dx * outside, c.y + dy * outside) > threshold + 25,
    )
  }
  /** Most printed box edges must be where the sheet has them, so other pictures are refused. */
  const boxesMatch = (m: Homography, page: SheetPage) => {
    const found = page.cells.filter((c) => {
      const y = c.y + c.height * 0.85
      const paper = levelAt(m, c.x + 2.5, y)
      let line = 255
      for (let d = -1.2; d <= 1.2; d += 0.1) line = Math.min(line, levelAt(m, c.x + d, y))
      return paper > 60 && line < paper * 0.93
    })
    return found.length > page.cells.length * 0.7
  }

  for (const threshold of [70, 90, 55, 110, 130, 40]) {
    const squares = findSquares(gray, w, h, threshold)
      .sort((a, b) => b.size - a.size)
      .slice(0, 10)
    for (let a = 0; a < squares.length; a++)
      for (let b = a + 1; b < squares.length; b++)
        for (let c = b + 1; c < squares.length; c++)
          for (let d = c + 1; d < squares.length; d++) {
            const four = [squares[a], squares[b], squares[c], squares[d]]
            if (four[3].size < four[0].size * 0.6) continue
            const mid = centroid(four)
            // Clockwise on screen, like the sheet's own markers.
            four.sort((p, q) => Math.atan2(p.y - mid.y, p.x - mid.x) - Math.atan2(q.y - mid.y, q.x - mid.x))
            for (let turn = 0; turn < 4; turn++) {
              const corners = [0, 1, 2, 3].map((i) => {
                const s = four[(i + turn) % 4]
                return { x: (s.x + 0.5) * step, y: (s.y + 0.5) * step }
              })
              const m = solveHomography(pages[0].markers.map(centreOf), corners)
              // The small squares tell which way is up and which page this is.
              if (!pages[0].markers.every((r) => isPrintedSquare(m, r, threshold))) continue
              const marks = pages.at(-1)!.pageMarks.map((r) => darkAt(m, centreOf(r), threshold + 30))
              const count = marks.filter(Boolean).length
              const page = pages.find((p) => p.number === count)
              const blankBeside = [
                { x: 23.5 + 10, y: 11.5 },
                { x: 13.5, y: 24 },
                { x: 21.5, y: 16 },
              ].every((p) => !darkAt(m, p, threshold))
              if (page && marks[0] && blankBeside && boxesMatch(m, page)) return { page, toPhoto: m }
            }
          }
  }
  return null
}

function centroid(points: Point[]): Point {
  return {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  }
}

type Patch = { dark: Float32Array; w: number; h: number; x0: number; y0: number }

/** Straightened copy of one area: 0 = paper, towards 1 = black. Works for any pen colour. */
function samplePatch(photo: ImageData, toPhoto: Homography, rect: SheetRect): Patch {
  const x0 = rect.x - SEARCH_MM
  const y0 = rect.y - SEARCH_MM
  const w = Math.round((rect.width + SEARCH_MM * 2) * PX_PER_MM)
  const h = Math.round((rect.height + SEARCH_MM * 2) * PX_PER_MM)
  const { data, width, height } = photo
  const rgb = [0, 1, 2].map(() => new Float32Array(w * h))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = applyHomography(toPhoto, x0 + (x + 0.5) / PX_PER_MM, y0 + (y + 0.5) / PX_PER_MM)
      const px = Math.max(0, Math.min(width - 2, q.x - 0.5))
      const py = Math.max(0, Math.min(height - 2, q.y - 0.5))
      const ix = Math.floor(px)
      const iy = Math.floor(py)
      const fx = px - ix
      const fy = py - iy
      const i = (iy * width + ix) * 4
      for (let c = 0; c < 3; c++) {
        const top = data[i + c] * (1 - fx) + data[i + 4 + c] * fx
        const bottom = data[i + width * 4 + c] * (1 - fx) + data[i + width * 4 + 4 + c] * fx
        rgb[c][y * w + x] = top * (1 - fy) + bottom * fy
      }
    }
  }
  // Paper colour per block of about 13 mm, so uneven light across a long line evens out.
  const blocks = Math.max(1, Math.round(rect.width / 13))
  const dark = new Float32Array(w * h)
  for (const channel of rgb) {
    const paper = Array.from({ length: blocks }, (_, b) => {
      const values: number[] = []
      const from = Math.floor((b * w) / blocks)
      const to = Math.floor(((b + 1) * w) / blocks)
      for (let y = 0; y < h; y += 3) for (let x = from; x < to; x += 3) values.push(channel[y * w + x])
      values.sort((p, q) => p - q)
      return Math.max(1, values[Math.floor(values.length * 0.6)])
    })
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = Math.max(0, Math.min(blocks - 1, ((x + 0.5) / w) * blocks - 0.5))
        const b = Math.floor(at)
        const level = paper[b] + (paper[Math.min(blocks - 1, b + 1)] - paper[b]) * (at - b)
        const i = y * w + x
        dark[i] = Math.max(dark[i], 1 - channel[i] / level)
      }
    }
  }
  return { dark: blur(dark, w, h), w, h, x0, y0 }
}

/** Light 1-2-1 blur that removes camera noise. */
function blur(src: Float32Array, w: number, h: number): Float32Array {
  const pass = (from: Float32Array, stride: number) => {
    const out = Float32Array.from(from)
    for (let i = stride; i < from.length - stride; i++) {
      out[i] = (from[i - stride] + from[i] * 2 + from[i + stride]) / 4
    }
    return out
  }
  return pass(pass(src, 1), w).slice(0, w * h)
}

/** Finds a pair of printed lines `size` apart near where they should be. */
function findFrame(profile: Float32Array, size: number): { start: number; end: number } {
  const expected = SEARCH_MM * PX_PER_MM
  const reach = Math.round((SEARCH_MM - 0.2) * PX_PER_MM)
  const stretch = Math.round(0.35 * PX_PER_MM)
  let best = { start: expected, end: expected + size }
  let bestScore = -Infinity
  for (let s = -reach; s <= reach; s++) {
    for (let d = -stretch; d <= stretch; d++) {
      const start = Math.round(expected + s)
      const end = Math.round(expected + size + s + d)
      const score =
        Math.min(profile[start] ?? 0, 0.35) +
        Math.min(profile[end] ?? 0, 0.35) -
        (Math.abs(s) + Math.abs(d) * 2) * 0.0008
      if (score > bestScore) {
        bestScore = score
        best = { start, end }
      }
    }
  }
  return best
}

type Guide = { baselineY: number; ticks: { y: number; length: number }[] }

function readRect(
  photo: ImageData,
  toPhoto: Homography,
  rect: SheetRect,
  guide: Guide,
): { glyph: Glyph | null; contrast: number } {
  const patch = samplePatch(photo, toPhoto, rect)
  const { dark, w, h } = patch
  const columns = new Float32Array(w)
  const rows = new Float32Array(h)
  const inset = Math.round((SEARCH_MM + 1) * PX_PER_MM)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = Math.min(dark[y * w + x], 0.5)
      if (y >= inset && y < h - inset) columns[x] += v / (h - inset * 2)
      if (x >= inset && x < w - inset) rows[y] += v / (w - inset * 2)
    }
  }
  const across = findFrame(columns, rect.width * PX_PER_MM)
  const down = findFrame(rows, rect.height * PX_PER_MM)
  const pxPerMmY = (down.end - down.start) / rect.height
  const toRow = (mm: number) => down.start + (mm - rect.y) * pxPerMmY

  const edge = Math.round(0.4 * PX_PER_MM)
  const left = across.start + edge
  const right = across.end - edge
  const top = down.start + edge
  const bottom = down.end - edge
  const ink = new Uint8Array(w * h)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const fromSide = Math.min(x - across.start, across.end - x) / PX_PER_MM
      const onTick = guide.ticks.some(
        (t) => fromSide < t.length + 0.3 && Math.abs(y - toRow(t.y)) < 0.45 * PX_PER_MM,
      )
      if (!onTick && dark[y * w + x] > INK_DARKNESS) ink[y * w + x] = 1
    }
  }
  fillPinholes(ink, w, h)
  const tickReach = Math.max(...guide.ticks.map((t) => t.length)) + 0.4
  const { level, area } = dropSpecks(ink, dark, w, h, (minX, maxX, minY, maxY) => {
    // A guide tick that a curled page moved away from its expected place.
    const beside = (x: number) =>
      Math.min(x - across.start, across.end - x) < tickReach * PX_PER_MM
    const flat = maxY - minY < 0.55 * PX_PER_MM && maxX - minX > 1.2 * PX_PER_MM
    return tickReach > 3 && flat && beside(minX) && beside(maxX)
  })
  if (area === 0) return { glyph: null, contrast: 0 }

  const pen = PX_PER_MM * 0.45
  const strokes = skeletonToStrokes(thinEdges(ink, w, h), w, h, {
    spurPx: pen * 0.5,
    bridgePx: pen * 1.1,
    directionPx: PX_PER_MM * 0.7,
  }).map((stroke) =>
    tidyStroke(
      stroke.map((p) => ({
        x: (p.x - across.start) / PX_PER_MM,
        y: (p.y - toRow(guide.baselineY)) / pxPerMmY,
      })),
    ),
  )
  const xs = strokes.flat().map((p) => p.x)
  const minX = Math.min(...xs)
  const round = (v: number) => Math.round(v * 1000) / 1000
  return {
    glyph: {
      width: round(Math.max(...xs) - minX),
      strokes: orderStrokes(strokes).map((s) =>
        s.map((p) => ({ x: round(p.x - minX), y: round(p.y) })),
      ),
    },
    contrast: level,
  }
}

/** Closes tiny gaps inside heavy dots, which would otherwise be read as rings. */
function fillPinholes(ink: Uint8Array, w: number, h: number): void {
  const seen = new Uint8Array(w * h)
  const limit = PINHOLE_MM2 * PX_PER_MM ** 2
  for (let s = 0; s < ink.length; s++) {
    if (ink[s] || seen[s]) continue
    const pixels = [s]
    seen[s] = 1
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i]
      for (const n of [p - 1, p + 1, p - w, p + w]) {
        if (n >= 0 && n < ink.length && !ink[n] && !seen[n]) {
          seen[n] = 1
          pixels.push(n)
        }
      }
    }
    if (pixels.length < limit) for (const p of pixels) ink[p] = 1
  }
}

/** Clears marks too small or faint to be writing. */
function dropSpecks(
  ink: Uint8Array,
  dark: Float32Array,
  w: number,
  h: number,
  isGuide: (minX: number, maxX: number, minY: number, maxY: number) => boolean,
): { level: number; area: number } {
  const seen = new Uint8Array(w * h)
  let total = 0
  let area = 0
  for (let s = 0; s < ink.length; s++) {
    if (!ink[s] || seen[s]) continue
    const pixels = [s]
    seen[s] = 1
    let peak = 0
    let sum = 0
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i]
      peak = Math.max(peak, dark[p])
      sum += dark[p]
      for (const n of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) {
        if (n >= 0 && n < ink.length && ink[n] && !seen[n]) {
          seen[n] = 1
          pixels.push(n)
        }
      }
    }
    let minX = w
    let maxX = 0
    for (const p of pixels) {
      minX = Math.min(minX, p % w)
      maxX = Math.max(maxX, p % w)
    }
    const rowsUsed = pixels.map((p) => Math.floor(p / w))
    const minY = rowsUsed.reduce((a, b) => Math.min(a, b))
    const maxY = rowsUsed.reduce((a, b) => Math.max(a, b))
    if (
      pixels.length < MIN_MARK_MM2 * PX_PER_MM ** 2 ||
      peak < INK_DARKNESS * 1.4 ||
      isGuide(minX, maxX, minY, maxY)
    ) {
      for (const p of pixels) ink[p] = 0
    } else {
      total += sum
      area += pixels.length
    }
  }
  return { level: area > 0 ? total / area : 0, area }
}

/** Smooths out pixel steps without pulling the ends in, then drops needless points. */
function tidyStroke(points: Point[]): Point[] {
  if (points.length < 3) return points
  const closed = Math.hypot(points[0].x - points.at(-1)!.x, points[0].y - points.at(-1)!.y) < 0.15
  const sigma = SMOOTH_MM * PX_PER_MM
  const radius = Math.ceil(sigma * 2.5)
  const n = points.length
  const smooth = points.map((_, i) => {
    // Shrinking the window near an end keeps the end where it is.
    const reach = closed ? radius : Math.min(radius, i, n - 1 - i)
    let x = 0
    let y = 0
    let total = 0
    for (let k = -reach; k <= reach; k++) {
      const p = points[closed ? (((i + k) % (n - 1)) + n - 1) % (n - 1) : i + k]
      const weight = Math.exp(-(k * k) / (2 * sigma * sigma))
      x += p.x * weight
      y += p.y * weight
      total += weight
    }
    return { x: x / total, y: y / total }
  })
  return simplify(smooth, SIMPLIFY_MM)
}

function simplify(points: Point[], tolerance: number): Point[] {
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length > 0) {
    const [a, b] = stack.pop()!
    const dx = points[b].x - points[a].x
    const dy = points[b].y - points[a].y
    const length = Math.hypot(dx, dy)
    let worst = tolerance
    let index = -1
    for (let i = a + 1; i < b; i++) {
      const ox = points[i].x - points[a].x
      const oy = points[i].y - points[a].y
      const off = length < 1e-6 ? Math.hypot(ox, oy) : Math.abs(ox * dy - oy * dx) / length
      if (off > worst) {
        worst = off
        index = i
      }
    }
    if (index > 0) {
      keep[index] = 1
      stack.push([a, index], [index, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** Writes roughly like a person: each stroke from the top or left, dots and accents last. */
function orderStrokes(strokes: Point[][]): Point[][] {
  const length = (s: Point[]) =>
    s.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0)
  const longest = Math.max(...strokes.map(length))
  return strokes
    .map((s) => {
      const a = s[0]
      const b = s.at(-1)!
      return b.y + b.x * 0.6 < a.y + a.x * 0.6 ? [...s].reverse() : s
    })
    .map((s) => ({ s, minor: length(s) < longest * 0.25 }))
    .sort((p, q) => Number(p.minor) - Number(q.minor) || p.s[0].x - q.s[0].x)
    .map(({ s }) => s)
}

/** Reads a photo of a filled-in sheet. Null when the four corner squares can't be found. */
export function readHandwritingPhoto(photo: ImageData): ReadPage | null {
  const located = locatePage(photo)
  if (!located) return null
  const { page, toPhoto } = located
  const contrasts: number[] = []
  const read = (rect: SheetRect, guide: Guide) => {
    const { glyph, contrast } = readRect(photo, toPhoto, rect, guide)
    if (glyph) contrasts.push(contrast)
    return glyph
  }
  const cells = page.cells.map((c: SheetCell) => ({
    char: c.char,
    variant: c.variant,
    glyph: read(c, {
      baselineY: c.baselineY,
      ticks: [
        { y: c.baselineY, length: 1.5 },
        { y: c.xHeightY, length: 0.7 },
      ],
    }),
  }))
  const lines = page.lines.map((l) => ({
    text: l.text,
    glyph: read(l, { baselineY: l.baselineY, ticks: [{ y: l.baselineY, length: 3 }] }),
  }))
  return {
    number: page.number,
    cells,
    lines,
    contrast: contrasts.reduce((s, c) => s + c, 0) / Math.max(1, contrasts.length),
  }
}
