import { describe, expect, it } from 'vitest'
import { estimateTravelMm, optimizePolylineOrder } from '../path-optimizer'
import { compileSceneToPlotPlan } from '../plot-pipeline'
import { compileSceneToPreviewPlan } from '../plot-preview'
import { defaultPattern } from '../generative-patterns'
import type { Drawable, PixelGrid } from '../scene-model'

describe('stroke order', () => {
  it('keeps every stroke and shortens the travel', () => {
    const strokes = Array.from({ length: 60 }, (_, i) => {
      const x = (i * 37) % 60
      return { points: [{ x, y: 0 }, { x, y: 10 }], closed: false }
    })
    const ordered = optimizePolylineOrder(strokes)
    const xs = ordered.map((p) => p.points[0].x).sort((a, b) => a - b)
    expect(xs).toEqual(Array.from({ length: 60 }, (_, i) => i))
    expect(estimateTravelMm(ordered)).toBeLessThan(estimateTravelMm(strokes) / 10)
  })

  it('previews exactly the moves that get exported', () => {
    const objects = [0, 40, 10, 30].map((x, i) => ({
      id: `l${i}`,
      type: 'polyline',
      stroke: { type: 'solid' },
      points: [{ x, y: 10 }, { x, y: 50 }],
    })) as Drawable[]
    expect(compileSceneToPreviewPlan({ objects }, 'A5', 0).moves).toEqual(
      compileSceneToPlotPlan({ objects }, 'A5', 0).moves,
    )
  })

  it('plots patterns in the order they were generated, unlike images', () => {
    const paths = [30, 90, 40, 80].map((x) => [{ x, y: 60 }, { x, y: 90 }])
    const art = {
      id: 'a',
      type: 'lineArt',
      stroke: { type: 'solid' },
      x: 0,
      y: 0,
      widthMm: 148,
      heightMm: 210,
      paths,
    } as Drawable
    const strokeXs = (object: Drawable) => {
      const { moves } = compileSceneToPlotPlan({ objects: [object] }, 'A5', 0)
      const xs = moves.filter((m) => m.pen === 'up').map((m) => m.x)
      return xs.map((x) => Math.round(x - Math.min(...xs)))
    }
    const pattern = defaultPattern('flow', 1)
    expect(strokeXs({ ...art, pattern } as Drawable)).toEqual([0, 60, 10, 50])
    expect(strokeXs(art)).not.toEqual([0, 60, 10, 50])
  })

  it('handles a dark A3 page of wavy lines', () => {
    const grid = {
      id: 'g',
      type: 'pixelGrid',
      stroke: { type: 'solid' },
      x: 10,
      y: 10,
      cols: 10,
      rows: 14,
      cellWidthMm: 27,
      cellHeightMm: 28,
      cells: new Array(140).fill(255),
      style: { kind: 'wave', minSize: 0.1, maxSize: 0.4, lineSpacingMm: 0.8 },
    } as PixelGrid
    const plan = compileSceneToPreviewPlan({ objects: [grid] }, 'A3', 0)
    expect(plan.moves.length).toBeGreaterThan(150_000)
    expect(plan.totalDurationSec).toBeGreaterThan(0)
  })
})
