import { describe, expect, it } from 'vitest'
import { compileSceneToPreviewPlan } from '../plot-preview'
import type { Point, Scene } from '../scene-model'

/** On an upright A5 sheet, 148 × 210 mm, which is much smaller than the bed. */
const warningsFor = (start: Point, end: Point) =>
  compileSceneToPreviewPlan({ objects: [{ id: 'a', type: 'line', stroke: { type: 'solid' }, start, end }] } as unknown as Scene, 'A5', 0).warnings

describe('off-paper warning', () => {
  it('says nothing about a drawing that fits, right up to the edge', () => {
    expect(warningsFor({ x: 0, y: 0 }, { x: 148, y: 210 })).toEqual([])
  })

  it('names the edges and how far past them it goes', () => {
    const [warning, ...more] = warningsFor({ x: -3, y: 20 }, { x: 155.5, y: 20 })
    expect(more).toEqual([])
    expect(warning).toContain('3.0 mm past the left edge')
    expect(warning).toContain('7.5 mm past the right edge')
    expect(warning).not.toContain('top')
  })
})
