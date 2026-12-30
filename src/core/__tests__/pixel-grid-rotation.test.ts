import { describe, expect, it } from 'vitest'
import { getObjectBounds, transformObject, transformSceneForPageRotation } from '../geometry'
import { expandPixelGrid, type PixelPlotPrimitive } from '../pixel-art'
import type { PixelGrid, PixelStyleId, Point } from '../scene-model'

const grid = (kind: PixelStyleId): PixelGrid => ({
  id: 'g',
  type: 'pixelGrid',
  stroke: { type: 'solid' },
  x: 24,
  y: 30,
  cellWidthMm: 10,
  cellHeightMm: 10,
  cols: 10,
  rows: 15,
  // Dark in the top left corner only.
  cells: Array.from({ length: 150 }, (_, i) => (i % 10 < 3 && i < 30 ? 255 : 0)),
  style: { kind, minSize: 0.2, maxSize: 0.8 },
})

const pointsOf = (prim: PixelPlotPrimitive): Point[] => {
  switch (prim.type) {
    case 'circle':
    case 'dot':
      return [prim.center]
    case 'segment':
      return [prim.a, prim.b]
    case 'path':
      return prim.points
    case 'rect':
      return [
        { x: prim.x, y: prim.y },
        { x: prim.x + prim.width, y: prim.y + prim.height },
      ]
  }
}
const drawn = (g: PixelGrid) => expandPixelGrid(g).flatMap(pointsOf)
const turnPage = (g: PixelGrid, from: 0 | 90, deg: 90 | -90) =>
  transformSceneForPageRotation([g], 'A5', from, deg)[0] as PixelGrid

describe('turning the page with an image grid on it', () => {
  it.each(['hatch', 'wave', 'square-fill', 'circle', 'dot', 'scribble'] as const)('keeps %s on the page', (kind) => {
    const original = grid(kind)
    const turned = turnPage(original, 0, 90)
    const box = getObjectBounds(turned)!
    expect([box.minX, box.minY, box.maxX, box.maxY].map(Math.round)).toEqual([30, 24, 180, 124])
    // Clockwise: the dark corner moves from the top left to the top right.
    const [before, after] = [drawn(original), drawn(turned)]
    expect(after.length).toBeGreaterThan(0)
    expect(Math.min(...after.map((p) => p.x))).toBeGreaterThan(145)
    expect(Math.max(...after.map((p) => p.y))).toBeLessThanOrEqual(60)
    expect(before.length).toBeGreaterThan(0)
  })

  it('comes back to the same drawing', () => {
    const back = turnPage(turnPage(grid('hatch'), 0, 90), 90, -90)
    const [before, after] = [drawn(grid('hatch')), drawn(back)]
    expect(after).toHaveLength(before.length)
    after.forEach((p, i) => {
      expect(p.x).toBeCloseTo(before[i].x)
      expect(p.y).toBeCloseTo(before[i].y)
    })
  })

  it('resizes a turned grid from the corner that stays put', () => {
    const turned = turnPage(grid('hatch'), 0, 90)
    const resized = transformObject(turned, { x: 30, y: 24 }, 0, 0.5, 0.5)
    const box = getObjectBounds(resized)!
    expect([box.minX, box.minY, box.maxX, box.maxY].map(Math.round)).toEqual([30, 24, 105, 74])
  })
})
