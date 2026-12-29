import { describe, expect, it } from 'vitest'
import { isInside } from '../pattern-cranes'
import { gearOutline, planGears } from '../pattern-gears'

describe('gear train', () => {
  it('has teeth that mesh without cutting into each other', () => {
    for (let seed = 0; seed < 6; seed++) {
      const gears = planGears(128, 150, seed, { module: 2, gears: 12, largest: 30 })
      expect(gears.length).toBeGreaterThan(5)
      gears.slice(1).forEach((gear) => {
        const driver = gears[gear.driver]
        if (driver.layer !== gear.layer) {
          expect(gear.speed).toBe(driver.speed)
          return
        }
        expect(gear.speed * gear.teeth).toBeCloseTo(-driver.speed * driver.teeth, 6)
        const [a, b] = [gear, driver].map((g) => gearOutline(g, 2).map(({ x, y }) => [x, y]))
        // Teeth reach into each other's gaps…
        const apart = Math.hypot(gear.x - driver.x, gear.y - driver.y)
        expect(apart).toBeLessThan(gear.teeth + driver.teeth + 2 * 2 * 0.95)
        // …but no corner of one is inside the other.
        expect(a.filter(([x, y]) => isInside(b, x, y))).toEqual([])
        expect(b.filter(([x, y]) => isInside(a, x, y))).toEqual([])
      })
    }
  })
})
