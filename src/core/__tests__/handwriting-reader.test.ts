import { describe, expect, it } from 'vitest'
import { bestPages, buildHandwritingFont } from '../handwriting-font'
import { readHandwritingPhoto } from '../handwriting-reader'
import { handwritingSheetPages, type SheetRect } from '../handwriting-sheet'
import type { Point } from '../scene-model'

const W = 1900
const H = 2600

/** Fakes a photo of a sheet, taken at an angle, with `writing` drawn in some boxes. */
function photograph(
  pageNumber: number,
  writing: Record<string, number[][][]>,
  upsideDown = false,
  boxes = true,
): ImageData {
  const page = handwritingSheetPages()[pageNumber - 1]
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) data.set([190, 180, 160, 255], i * 4)
  const toPhoto = ({ x, y }: Point): Point => {
    const d = 1 + x * 0.0002 + y * 0.0001
    const p = { x: (120 + x * 8.4 + y * 0.25) / d, y: (90 + y * 8.6 - x * 0.2) / d }
    return upsideDown ? { x: W - p.x, y: H - p.y } : p
  }
  const stamp = (p: Point, sizeMm: number, colour: number[]) => {
    const c = toPhoto(p)
    const r = (sizeMm * 8) / 2
    for (let y = Math.round(c.y - r); y <= c.y + r; y++) {
      for (let x = Math.round(c.x - r); x <= c.x + r; x++) {
        if (Math.hypot(x - c.x, y - c.y) <= r + 0.3) data.set(colour, (y * W + x) * 4)
      }
    }
  }
  const line = (a: Point, b: Point, sizeMm: number, colour: number[]) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.06)
    for (let i = 0; i <= steps; i++) {
      stamp({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }, sizeMm, colour)
    }
  }
  const square = (r: SheetRect) => {
    for (let y = 0.3; y <= r.height - 0.3; y += 0.4) {
      line({ x: r.x + 0.3, y: r.y + y }, { x: r.x + r.width - 0.3, y: r.y + y }, 0.6, [25, 25, 25])
    }
  }
  ;[...page.markers, ...page.pageMarks].forEach(square)
  const printed = [140, 135, 125]
  for (const c of boxes ? page.cells : []) {
    const [l, t, r, b] = [c.x, c.y, c.x + c.width, c.y + c.height]
    line({ x: l, y: t }, { x: r, y: t }, 0.2, printed)
    line({ x: l, y: b }, { x: r, y: b }, 0.2, printed)
    line({ x: l, y: t }, { x: l, y: b }, 0.2, printed)
    line({ x: r, y: t }, { x: r, y: b }, 0.2, printed)
    line({ x: l, y: c.baselineY }, { x: l + 1.5, y: c.baselineY }, 0.25, printed)
    line({ x: r - 1.5, y: c.baselineY }, { x: r, y: c.baselineY }, 0.25, printed)
    for (const stroke of writing[c.char + c.variant] ?? []) {
      stroke.slice(1).forEach(([x, y], i) => {
        const [px, py] = stroke[i]
        line({ x: l + px, y: c.baselineY + py }, { x: l + x, y: c.baselineY + y }, 0.45, [50, 45, 110])
      })
    }
  }
  return { data, width: W, height: H, colorSpace: 'srgb' } as ImageData
}

const X = [
  [[5, -3], [7, 0]],
  [[7, -3], [5, 0]],
]

describe('reading a handwriting photo', () => {
  it('finds letters at their real size, and leaves empty boxes empty', () => {
    const page = readHandwritingPhoto(photograph(1, { x0: X, l1: [[[4, -7], [4, 0]]] }))!
    expect(page.number).toBe(1)
    const written = page.cells.filter((c) => c.glyph)
    expect(written.map((c) => c.char + c.variant)).toEqual(['l1', 'x0'])

    const [l, x] = written.map((c) => c.glyph!)
    expect(l.strokes).toHaveLength(1)
    const ys = l.strokes[0].map((p) => p.y)
    expect(Math.min(...ys)).toBeGreaterThan(-7.5)
    expect(Math.min(...ys)).toBeLessThan(-6.5)
    expect(Math.max(...ys)).toBeCloseTo(0, 0)
    // Two crossing strokes, not four pieces.
    expect(x.strokes).toHaveLength(2)
    expect(x.width).toBeGreaterThan(1.6)
    expect(x.width).toBeLessThan(2.4)
  }, 20000)

  it('keeps the short arms of small letters', () => {
    const tiny = X.map((s) => s.map(([x, y]) => [5 + (x - 5) * 0.65, y * 0.5]))
    const page = readHandwritingPhoto(photograph(1, { x0: tiny }))!
    const { strokes } = page.cells.find((c) => c.char === 'x' && c.variant === 0)!.glyph!
    const ends = strokes.flatMap((s) => [s[0], s.at(-1)!])
    expect(strokes).toHaveLength(2)
    expect(ends.filter((p) => p.y < -1)).toHaveLength(2)
    expect(ends.filter((p) => p.y > -0.5)).toHaveLength(2)
  }, 20000)

  it('recognises page 2, even upside down', () => {
    const page = readHandwritingPhoto(photograph(2, { X1: X }, true))!
    expect(page.number).toBe(2)
    expect(page.cells.filter((c) => c.glyph).map((c) => c.char + c.variant)).toEqual(['X1'])
  }, 20000)

  it('refuses a photo without a sheet', () => {
    const data = new Uint8ClampedArray(800 * 600 * 4).fill(200)
    expect(readHandwritingPhoto({ data, width: 800, height: 600 } as ImageData)).toBeNull()

    // Corner squares alone aren't enough: the printed boxes have to be there too.
    const onlySquares = photograph(1, {}, false, false)
    expect(readHandwritingPhoto(onlySquares)).toBeNull()
  })
})

describe('building the handwriting', () => {
  const glyph = (bottom: number) => ({ width: 1, strokes: [[{ x: 0, y: -4 }, { x: 1, y: bottom }]] })
  const page = (contrast: number) => ({
    number: 1,
    contrast,
    lines: [],
    cells: [
      { char: 'a', variant: 0, glyph: glyph(-0.6) },
      { char: 'a', variant: 1, glyph: glyph(-0.6) },
      { char: 'b', variant: 0, glyph: null },
    ],
  })

  it('uses the clearer of two photos of a page', () => {
    expect(bestPages([page(0.4), page(0.6), page(0.5)]).map((p) => p.contrast)).toEqual([0.6])
  })

  it('skips empty and excluded letters and settles the rest on the line', () => {
    const font = buildHandwritingFont([page(1)], new Set(['a1']))
    expect(Object.keys(font.glyphs)).toEqual(['a'])
    expect(font.glyphs.a).toHaveLength(1)
    expect(font.glyphs.a[0].strokes[0][1].y).toBe(0)
  })
})
