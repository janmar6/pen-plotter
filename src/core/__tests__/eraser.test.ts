import { describe, expect, it } from 'vitest'
import { clipPath, eraseFrom, erasedOnPicture } from '../eraser'
import { applyRotationDelta, transformObject } from '../geometry'
import { drawableToTaggedPolylines } from '../normalize-paths'
import type { Drawable, LineArt } from '../scene-model'

const pen = { type: 'solid' as const }
let count = 0
const newId = () => `new-${++count}`
/** Straight down at x = 50. */
const down = { points: [{ x: 50, y: -50 }, { x: 50, y: 150 }], radius: 2 }
const distances = (objects: Drawable[]) => objects.flatMap((o) => drawableToTaggedPolylines(o).flatMap((l) => l.points.map((p) => Math.abs(p.x - 50))))

describe('eraser', () => {
  it('cuts a line in two, exactly at the rim', () => {
    const left = eraseFrom({ id: 'a', type: 'line', stroke: pen, start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }, down, newId)
    expect(left).toHaveLength(2)
    expect(left[0].id).toBe('a')
    expect(Math.min(...distances(left))).toBeCloseTo(2, 1)
  })

  it('leaves everything else exactly as it was', () => {
    const far: Drawable = { id: 'a', type: 'circle', stroke: pen, center: { x: 10, y: 10 }, radius: 5 }
    // Inside the bounds, but it doesn't touch the outline.
    const around: Drawable = { id: 'b', type: 'circle', stroke: pen, center: { x: 50, y: 50 }, radius: 20 }
    expect(eraseFrom(far, down, newId)).toEqual([far])
    expect(eraseFrom(around, { points: [{ x: 50, y: 50 }], radius: 3 }, newId)[0]).toBe(around)
  })

  it('opens a closed shape as one line, not two', () => {
    const left = eraseFrom({ id: 'a', type: 'rectangle', stroke: pen, x: 0, y: 0, width: 50, height: 50, rotation: 0 }, down, newId)
    expect(left).toHaveLength(1)
    expect(left[0].type).toBe('polyline')
  })

  it('keeps a filled shape together, dots included', () => {
    const [left, ...more] = eraseFrom({ id: 'a', type: 'rectangle', stroke: pen, x: 20, y: 20, width: 60, height: 60, rotation: 0, fill: { pattern: 'dots', sizeMm: 5, offsetX: 0, offsetY: 0 } } as Drawable, down, newId)
    expect(more).toHaveLength(0)
    expect(left.type).toBe('lineArt')
    expect(drawableToTaggedPolylines(left).length).toBeGreaterThan(50)
    expect(Math.min(...distances([left]))).toBeGreaterThan(1.9)
  })

  it('removes what is rubbed out completely', () => {
    expect(eraseFrom({ id: 'a', type: 'line', stroke: pen, start: { x: 49, y: 0 }, end: { x: 51, y: 0 } }, down, newId)).toEqual([])
  })

  it('returns null for a line it does not reach', () => {
    expect(clipPath([{ x: 0, y: 0 }, { x: 5, y: 0 }], () => false)).toBeNull()
  })

  it('knows where a turned, mirrored and resized picture was erased', () => {
    const art = { id: 'a', type: 'lineArt', stroke: pen, x: 0, y: 0, widthMm: 100, heightMm: 60, paths: [[{ x: 0, y: 15 }, { x: 100, y: 15 }]], source: { settings: {} } } as unknown as LineArt
    const spot = { points: [{ x: 25, y: 15 }], radius: 2 }
    let now = eraseFrom(art, spot, newId)[0] as LineArt
    now = transformObject(now, { x: 7, y: 9 }, 0, -1.5, 1.5) as LineArt
    now = { ...now, ...applyRotationDelta(now, { x: 40, y: 3 }, 30) } as LineArt
    const [{ points, radius }] = erasedOnPicture(now)
    expect(points[0].x).toBeCloseTo(0.25, 5)
    expect(points[0].y).toBeCloseTo(0.25, 5)
    expect(radius).toBeCloseTo(0.02, 5)
  })

  it('erases a box, and remembers it when the picture is turned', () => {
    const area = { points: [{ x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 20, y: 30 }], radius: 0, isArea: true }
    const art = { id: 'a', type: 'lineArt', stroke: pen, x: 0, y: 0, widthMm: 100, heightMm: 60, paths: [[{ x: 0, y: 15 }, { x: 100, y: 15 }]], source: { settings: {} } } as unknown as LineArt
    let now = eraseFrom(art, area, newId)[0] as LineArt
    expect(now.paths.map((p) => [p[0].x, p[p.length - 1].x].map(Math.round))).toEqual([[0, 20], [40, 100]])
    now = transformObject(now, { x: 7, y: 9 }, 0, 2, 2) as LineArt
    now = { ...now, ...applyRotationDelta(now, { x: 40, y: 3 }, 30) } as LineArt
    const [back] = erasedOnPicture(now)
    expect(back.isArea).toBe(true)
    expect(back.points.map((p) => Math.round(p.x * 100))).toEqual([20, 40, 40, 20])
  })
})
