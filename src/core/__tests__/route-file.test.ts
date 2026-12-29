import { describe, expect, it } from 'vitest'
import { parseRoute, readGpx, SAMPLE_ROUTE } from '../route-file'

const point = (lat: number, lon: number, ele: number, time: string) =>
  `<trkpt lon='${lon}' lat="${lat}">\n<ele>${ele}</ele><time>${time}</time><extensions><hr>150</hr></extensions></trkpt>`

describe('route files', () => {
  it('measures distance, climb and time', () => {
    // A hundredth of a degree north is about 1.11 km.
    const gpx = `<gpx><trk><trkseg>${point(59, 24, 10, '2026-05-01T08:00:00Z')}${point(59.01, 24, 60, '2026-05-01T08:06:00Z')}${point(59.02, 24, 30, '2026-05-01T08:12:00Z')}</trkseg></trk></gpx>`
    const route = parseRoute(readGpx(gpx))!
    expect(route.km).toBeCloseTo(2.21, 1)
    expect(route.climb).toBe(50)
    expect(route.seconds).toBe(720)
    expect(route.date).toBe('2026-05-01')
    expect(route.points[2].y).toBeGreaterThan(route.points[0].y)
  })

  it('does not count the jitter of a sensor as climbing', () => {
    const flat = Array.from({ length: 200 }, (_, i) => `<trkpt lat="${59 + i / 1e4}" lon="24"><ele>${10 + (i % 2)}</ele></trkpt>`).join('')
    expect(parseRoute(readGpx(flat))).toMatchObject({ climb: 0, seconds: 0, date: '' })
  })

  it('reads planned routes without heights, and refuses other files', () => {
    expect(parseRoute(readGpx('<rtept lat="1" lon="2"/><rtept lat="1.01" lon="2"/>'))?.points).toHaveLength(2)
    expect(() => readGpx('<html></html>')).toThrow('no route')
    expect(parseRoute('nonsense')).toBeNull()
    expect(parseRoute(SAMPLE_ROUTE)?.km).toBeCloseTo(21.1, 0)
  })
})
