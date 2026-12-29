import { describe, expect, it } from 'vitest'
import { drawExploded, pullApart, splitParts } from '../blueprint/exploded'
import { meshFromTriangles } from '../blueprint/mesh'
import { sampleAssembly, sampleFlange } from '../blueprint/sample'
import { defaultBlueprint } from '../blueprint/settings'
import { Solids } from '../blueprint/solids'

const settings = { ...defaultBlueprint('Hub'), style: 'exploded' as const }

describe('exploded view', () => {
  it('puts the example in the order it goes together, with rings of bolts as one', () => {
    const mesh = sampleAssembly()
    const levels = pullApart(mesh, splitParts(mesh), 1)
    expect(levels.map(({ parts }) => `${parts.length} ${parts[0].name}`)).toEqual([
      '1 Shaft',
      '1 Flange',
      '1 Gasket',
      '1 Cover',
      '6 Washer M6',
      '6 Bolt M6 x 20',
      '1 Ball bearing',
      '1 Washer M14',
      '1 Nut M14',
    ])
    levels.slice(1).forEach((level, i) => {
      expect(level.min + level.shift).toBeGreaterThan(levels[i].max + levels[i].shift)
    })
    for (const { shift } of pullApart(mesh, splitParts(mesh), 0)) expect(shift).toBe(0)
  })

  it('finds loose parts in a file that does not name them', () => {
    const solids = new Solids()
    solids.box(0, 0, 0, 10, 10, 2)
    solids.box(2, 2, 3, 4, 4, 5)
    const { points, faces } = solids.mesh()
    const parts = splitParts(meshFromTriangles([...faces].flatMap((id) => points[id])))
    expect(parts.map((p) => Math.round(p.volume))).toEqual([200, 80])
  })

  it('keeps named objects apart where they touch', () => {
    const solids = new Solids()
    solids.box(0, 0, 0, 5, 5, 5)
    solids.box(0, 0, 5, 5, 5, 5)
    const corners = [...solids.faces].flatMap((id) => solids.points[id])
    expect(splitParts(meshFromTriangles(corners))).toHaveLength(1)
    const objects = [{ at: 0, name: 'Low' }, { at: corners.length / 2, name: 'High' }]
    expect(splitParts(meshFromTriangles(corners, objects)).map((p) => p.name)).toEqual(['Low', 'High'])
  })

  it('stays on the page, and says when there is nothing to take apart', () => {
    for (const [width, height] of [[128, 190], [190, 128]]) {
      for (const spread of [0, 0.5, 1.5]) {
        const points = drawExploded(sampleAssembly(), { ...settings, spread, around: 130 }, width, height).flat()
        expect(points.length).toBeGreaterThan(500)
        expect(points.every((p) => p.x >= -0.01 && p.y >= -0.01 && p.x <= width + 0.01 && p.y <= height + 0.01)).toBe(true)
      }
    }
    expect(() => drawExploded(sampleFlange(), settings, 128, 190)).toThrow('only one part')
  })
})
