import { describe, expect, it } from 'vitest'
import { SPECIES } from '../pattern-plant'
import { defaultPattern, generatePattern, PATTERN_KINDS, PATTERNS } from '../generative-patterns'

describe('generative patterns', () => {
  for (const kind of PATTERN_KINDS) {
    it(`${kind} stays inside its area, at any seed`, () => {
      for (let seed = 0; seed < 8; seed++) {
        const paths = generatePattern(defaultPattern(kind, seed), 120, 180)
        // Some patterns are a single long line.
        expect(paths.flat().length).toBeGreaterThan(1000)
        for (const p of paths.flat()) {
          expect(p.x >= -1e-6 && p.x <= 120 + 1e-6 && p.y >= -1e-6 && p.y <= 180 + 1e-6).toBe(true)
        }
      }
    })

    it(`${kind} copes with every slider at its lowest and highest`, () => {
      for (const { key, min, max } of PATTERNS[kind].params) {
        for (const value of [min, max]) {
          const settings = defaultPattern(kind, 3)
          settings.values[key] = value
          const points = generatePattern(settings, 90, 120).flat()
          expect(points.length, `${key} = ${value}`).toBeGreaterThan(1)
          const outside = points.filter(
            (p) => !(p.x >= -1e-6 && p.x <= 90 + 1e-6 && p.y >= -1e-6 && p.y <= 120 + 1e-6),
          )
          expect(outside, `${key} = ${value}`).toEqual([])
        }
      }
    })

    it(`${kind} repeats exactly for one seed and differs for another`, () => {
      const first = generatePattern(defaultPattern(kind, 5), 100, 100)
      expect(generatePattern(defaultPattern(kind, 5), 100, 100)).toEqual(first)
      if (!PATTERNS[kind].isFixed) expect(generatePattern(defaultPattern(kind, 6), 100, 100)).not.toEqual(first)
    })
  }

  SPECIES.forEach(({ label }, species) => {
    it(`grows ${label} from a bare stem, inside its area`, () => {
      let previous = 0
      for (let iterations = 0; iterations <= 5; iterations++) {
        const settings = defaultPattern('plant', 2)
        Object.assign(settings.values, { species, iterations, stages: 1, wild: 100 })
        const paths = generatePattern(settings, 100, 140)
        if (iterations === 0) expect(paths).toHaveLength(1)
        expect(paths.length).toBeGreaterThan(previous)
        previous = paths.length
        const isInside = (p: { x: number; y: number }) =>
          p.x >= -1e-6 && p.x <= 100 + 1e-6 && p.y >= -1e-6 && p.y <= 140 + 1e-6
        expect(paths.flat().every(isInside)).toBe(true)
      }
    })
  })

  it('keeps the branch angle of plants saved before there were several', () => {
    const { spread: _, species: __, ...old } = defaultPattern('plant', 2).values
    const draw = (values: Record<string, number>) => generatePattern({ kind: 'plant', seed: 2, values }, 90, 120)
    expect(draw({ ...old, angle: 6.8 })).toEqual(draw(old))
    expect(draw({ ...old, angle: 10 })).not.toEqual(draw(old))
  })

  it('hides mountain lines behind the ones in front', () => {
    const settings = defaultPattern('terrain', 3)
    settings.values.water = 0
    // Front to back: at any column, each later line must be higher on the page.
    const lowest = new Map<number, number>()
    for (const path of generatePattern(settings, 100, 150)) {
      for (const p of path) {
        const column = p.x / (100 / 250)
        if (Math.abs(column - Math.round(column)) > 1e-6) continue
        const seen = lowest.get(Math.round(column)) ?? Infinity
        expect(p.y).toBeLessThanOrEqual(seen)
        lowest.set(Math.round(column), p.y)
      }
    }
  })
})
