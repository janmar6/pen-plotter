import { describe, expect, it } from 'vitest'
import { readPlace } from '../pattern-stars'
import { moon, overPlace, planetFromEarth } from '../sky'

const at = (text: string) => new Date(`${text}Z`)

describe('the sky', () => {
  it('keeps the pole star north, as high as the latitude', () => {
    const { height, direction } = overPlace({ ra: 37.95, dec: 89.26 }, at('2024-03-01T20:00'), 59.4, 24.7)
    expect(Math.abs(height - 59.4)).toBeLessThan(1)
    expect(Math.min(direction, 360 - direction)).toBeLessThan(2)
  })

  it('puts Jupiter and Saturn together in December 2020', () => {
    const [a, b] = ['Jupiter', 'Saturn'].map((name) => planetFromEarth(name, at('2020-12-21T18:00')))
    expect(Math.hypot((a.ra - b.ra) * Math.cos((a.dec * Math.PI) / 180), a.dec - b.dec)).toBeLessThan(0.3)
  })

  it('knows new, full and half moons', () => {
    // Times of the phases in January 2000.
    for (const [time, phase] of [['2000-01-06T18:14', 0], ['2000-01-14T13:34', 0.25], ['2000-01-21T04:40', 0.5]] as const) {
      const off = Math.abs(moon(at(time)).phase - phase)
      expect(Math.min(off, 1 - off), time).toBeLessThan(0.005)
    }
  })

  it('covers the sun with the moon in an eclipse', () => {
    // Totality over Texas; the sun seen from Earth is opposite to where Earth is.
    const m = moon(at('2024-04-08T18:20'))
    expect(Math.abs(m.ra - 17.2)).toBeLessThan(1.5)
    expect(Math.abs(m.dec - 7.6)).toBeLessThan(1.5)
  })

  it('reads places', () => {
    expect(readPlace('59.44, 24.75')).toEqual({ latitude: 59.44, longitude: 24.75 })
    expect(readPlace('33.9 S 18.4 E')).toEqual({ latitude: -33.9, longitude: 18.4 })
    expect(readPlace('Tallinn')).toBeNull()
    expect(readPlace('120, 10')).toBeNull()
  })
})
