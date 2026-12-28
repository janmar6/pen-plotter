import { describe, expect, it } from 'vitest'
import type { HandwritingFont } from '../handwriting-font'
import { handwritingMetrics, handwritingToPaths } from '../handwriting-text'

/** A letter that is one upright line; its height tells versions apart. */
const upright = (height: number) => ({ width: 1, strokes: [[{ x: 0, y: -height }, { x: 1, y: 0 }]] })

const font: HandwritingFont = {
  version: 1,
  glyphs: { H: [upright(8), upright(8)], l: [upright(5), upright(6), upright(7)], i: [upright(3)] },
  lines: [
    {
      text: 'li li',
      glyph: {
        width: 14,
        strokes: [0, 3, 9, 12].map((x) => [{ x, y: -5 }, { x: x + 1, y: 0 }]),
      },
    },
  ],
}
const write = (text: string, seed = 1, fontSize = 8) =>
  handwritingToPaths(text, font, { fontSize, lineSpacing: 1.5, seed })
const height = (path: { y: number }[]) => Math.abs(path[0].y - path[1].y)

describe('writing in someone’s handwriting', () => {
  it('measures size and spacing from the samples', () => {
    expect(handwritingMetrics(font)).toEqual({ capHeight: 8, letterGap: 2, wordGap: 5 })
  })

  it('repeats exactly for one seed and varies with another', () => {
    expect(write('Hill', 3)).toEqual(write('Hill', 3))
    expect(write('Hill', 3)).not.toEqual(write('Hill', 4))
  })

  it('never uses the same version twice in a row', () => {
    for (let seed = 0; seed < 40; seed++) {
      const [a, b] = write('ll', seed).map((p) => Math.round(height(p)))
      expect(a).not.toBe(b)
    }
  })

  it('scales with font size and leaves room between words and lines', () => {
    const [big] = write('H', 1, 16)
    const [small] = write('H', 1, 8)
    expect(height(big) / height(small)).toBeCloseTo(2)
    const [h, i] = write('H i')
    expect(i[0].x - h[1].x).toBeGreaterThan(3.5)
    const [top, below] = write('H\nH')
    expect(below[1].y - top[1].y).toBeGreaterThan(10)
  })

  it('keeps the same letters when only the wrapping changes', () => {
    const wrapped = (wrapWidth?: number) =>
      handwritingToPaths('Hill lili Hill', font, { fontSize: 8, lineSpacing: 1.5, seed: 2, wrapWidth })
    const heights = (paths: { x: number; y: number }[][]) =>
      paths.map((p) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y).toFixed(4))
    expect(heights(wrapped(20))).toEqual(heights(wrapped()))
    expect(Math.max(...wrapped(20).flat().map((p) => p.x))).toBeLessThan(21)
  })

  it('falls back for characters the writer did not provide', () => {
    expect(write('ì')).toHaveLength(1)
    expect(write('#')).toHaveLength(0)
    const paths = handwritingToPaths('#', font, {
      fontSize: 8,
      lineSpacing: 1,
      seed: 1,
      fallback: () => upright(4),
    })
    expect(paths).toHaveLength(1)
  })
})
