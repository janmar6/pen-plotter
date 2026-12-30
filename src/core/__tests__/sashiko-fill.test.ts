import { describe, expect, it } from 'vitest'
import { generateFillPattern, isSashiko, pointInPolygon, type FillStyle } from '../fill-patterns'
import { SASHIKO_IDS } from '../pattern-sashiko'
import type { Point } from '../scene-model'

const star: Point[] = Array.from({ length: 10 }, (_, i) => {
  const [r, a] = [i % 2 ? 22 : 50, (i * Math.PI) / 5 - Math.PI / 2]
  return { x: 80 + Math.cos(a) * r, y: 70 + Math.sin(a) * r }
})
const length = (points: Point[]) => points.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0), 0)
const middle = star.map((p) => ({ x: 80 + (p.x - 80) * 1.01, y: 70 + (p.y - 70) * 1.01 }))

describe('sashiko fills', () => {
  for (const pattern of [...SASHIKO_IDS, 'hitomezashi'] as FillStyle['pattern'][]) {
    it(`fills a star with ${pattern} and stays inside it`, () => {
      const paths = generateFillPattern(star, { pattern, sizeMm: 4 })
      expect(paths.length).toBeGreaterThan(20)
      expect(paths.flatMap((p) => p.points).every((p) => pointInPolygon(p, middle))).toBe(true)
      // Every point of the star is reached, also with the pattern moved.
      for (const offset of [-8, 8]) {
        const moved = generateFillPattern(star, { pattern, sizeMm: 4, offsetX: offset, offsetY: offset }).flatMap((p) => p.points)
        for (const tip of star.filter((_, i) => i % 2 === 0)) {
          expect(Math.min(...moved.map((p) => Math.hypot(p.x - tip.x, p.y - tip.y)))).toBeLessThan(9)
        }
      }
    })
  }

  it('can be sewn in short stitches', () => {
    const fill: FillStyle = { pattern: 'asanoha', sizeMm: 5, isStitched: true }
    expect(isSashiko(fill.pattern)).toBe(true)
    const stitches = generateFillPattern(star, fill)
    expect(stitches.length).toBeGreaterThan(generateFillPattern(star, { ...fill, isStitched: false }).length)
    expect(Math.max(...stitches.map((s) => length(s.points)))).toBeLessThan(3)
  })
})
