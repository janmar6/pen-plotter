import { describe, expect, it } from 'vitest'
import { applyRotationDelta, getObjectBounds, transformObject, transformPoints } from '../geometry'
import { expandPixelGrid } from '../pixel-art'
import type { Drawable, LineArt, PixelGrid, Point } from '../scene-model'

const origin = { x: 0, y: 0 }
const base = { id: 'a', stroke: { type: 'solid' as const } }
const grid: PixelGrid = {
  ...base, type: 'pixelGrid', x: 10, y: 20, cellWidthMm: 2, cellHeightMm: 2, cols: 3, rows: 2,
  cells: [255, 0, 0, 0, 0, 0], style: { kind: 'dot', minSize: 0.1, maxSize: 0.4 }, threshold: 6,
}
const art: LineArt = { ...base, type: 'lineArt', x: 10, y: 20, widthMm: 30, heightMm: 20, paths: [[{ x: 1, y: 2 }, { x: 9, y: 4 }]] }
const dots = (g: Drawable): Point[] => expandPixelGrid(g as PixelGrid).flatMap((p) => (p.type === 'dot' ? [p.center] : []))
const lines = (a: Drawable): Point[] => (a as LineArt).paths.flat().map((p) => ({ x: p.x + (a as LineArt).x, y: p.y + (a as LineArt).y }))
const expectSame = (a: Point[], b: Point[]) => {
  expect(a).toHaveLength(b.length)
  a.forEach((p, i) => {
    expect(p.x).toBeCloseTo(b[i].x, 5)
    expect(p.y).toBeCloseTo(b[i].y, 5)
  })
}

// What Konva gives for a shape dragged past one side, the other, and both.
const FLIPS = [[0, -1.5, 1.5], [0, 1.5, -1.5], [180, 1.5, -1.5], [180, 1.5, 1.5]] as const

describe('mirroring by dragging past the opposite edge', () => {
  it.each(FLIPS)('puts every point where the drag showed it (%d°, %d, %d)', (deg, sx, sy) => {
    for (const turned of [0, 30]) {
      const g = { ...grid, turnedDeg: turned }
      expectSame(dots(transformObject(g, origin, deg, sx, sy)), transformPoints(dots(g), origin, deg, sx, sy))
      const a = { ...art, ...applyRotationDelta(art, origin, turned) } as LineArt
      expectSame(lines(transformObject(a, origin, deg, sx, sy)), transformPoints(lines(a), origin, deg, sx, sy))
    }
  })

  it('remembers it, so an edited picture can be mirrored again', () => {
    const flipped = transformObject(art, origin, 180, 1, -1) as LineArt
    expect(flipped).toMatchObject({ isMirrored: true, turnedDeg: 0 })
    expect(transformObject(flipped, origin, 0, -1, 1)).toMatchObject({ isMirrored: false, turnedDeg: 0 })
  })

  it('keeps a circle inside the box it was dragged to', () => {
    const circle: Drawable = { ...base, type: 'circle', center: { x: 20, y: 20 }, radius: 5 }
    expect(getObjectBounds(transformObject(circle, origin, 0, -2, 2))).toMatchObject({ minX: -50, maxX: -30, minY: 30, maxY: 50 })
  })
})
