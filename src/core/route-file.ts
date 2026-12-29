/** A route boiled down to what a poster needs, small enough to save with the drawing. */
export type Route = {
  /** Metres east and north of the middle, height in metres, and metres travelled. */
  points: { x: number; y: number; z: number; along: number }[]
  km: number
  climb: number
  /** Seconds from start to finish, or 0 when the file has no times. */
  seconds: number
  date: string
}

const MAX_POINTS = 900
const RADIAN = Math.PI / 180

/** Reads a GPX file from a watch, a bike computer or a route planner into one line of text. */
export function readGpx(text: string): string {
  const found = [...text.matchAll(/<(?:trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:trkpt|rtept)>)/g)].flatMap(([, places, inside = '']) => {
    const lat = Number(/\blat=["']([^"']+)/.exec(places)?.[1] ?? NaN)
    const lon = Number(/\blon=["']([^"']+)/.exec(places)?.[1] ?? NaN)
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return []
    const z = Number(/<ele>\s*([^<\s]+)/.exec(inside)?.[1] ?? NaN)
    const time = Date.parse(/<time>\s*([^<\s]+)/.exec(inside)?.[1] ?? '')
    return [{ lat, lon, z, time }]
  })
  if (found.length < 2) throw new Error('There is no route in this file.')

  // Missing heights are taken from the point before.
  let height = found.find((p) => Number.isFinite(p.z))?.z ?? 0
  const middle = (Math.min(...extent(found, 'lat')) + Math.max(...extent(found, 'lat'))) / 2
  const centre = (Math.min(...extent(found, 'lon')) + Math.max(...extent(found, 'lon'))) / 2
  let along = 0
  const points = found.map((p, i) => {
    height = Number.isFinite(p.z) ? p.z : height
    const point = { x: (p.lon - centre) * 111_320 * Math.cos(middle * RADIAN), y: (p.lat - middle) * 110_574, z: height, along }
    const next = found[i + 1]
    if (next) along += Math.hypot((next.lon - p.lon) * 111_320 * Math.cos(p.lat * RADIAN), (next.lat - p.lat) * 110_574)
    return point
  })
  // Small ups and downs are noise from the sensor, not hills.
  let climb = 0
  let base = points[0].z
  for (const { z } of points) {
    if (z > base + 3) {
      climb += z - base
      base = z
    } else if (z < base) base = z
  }
  const times = found.map((p) => p.time).filter(Number.isFinite)
  const seconds = times.length > 1 ? (times[times.length - 1] - times[0]) / 1000 : 0
  const date = times.length > 0 ? new Date(times[0]).toISOString().slice(0, 10) : ''
  const kept = points.filter((_, i) => i === points.length - 1 || i % Math.ceil(points.length / MAX_POINTS) === 0)
  const head = [along / 1000, climb, seconds].map((n) => n.toFixed(2)).join(' ')
  return `${head} ${date || '-'}|${kept.map((p) => [p.x, p.y, p.z, p.along].map((n) => Math.round(n)).join(' ')).join(',')}`
}

function extent<K extends string>(items: Record<K, number>[], key: K): [number, number] {
  return items.reduce(([a, b], item) => [Math.min(a, item[key]), Math.max(b, item[key])], [Infinity, -Infinity])
}

/** The other way round: from that line of text to the route. */
export function parseRoute(text: string): Route | null {
  const [head, body] = text.split('|')
  if (!body) return null
  const [km, climb, seconds, date] = head.split(' ')
  const points = body.split(',').map((p) => {
    const [x, y, z, along] = p.split(' ').map(Number)
    return { x, y, z, along }
  })
  if (points.length < 2 || points.some((p) => !Number.isFinite(p.x + p.y + p.z + p.along))) return null
  return { points, km: Number(km), climb: Number(climb), seconds: Number(seconds), date: date === '-' ? '' : date }
}

/** A made-up run around a hilly island, to show what the poster looks like. */
export const SAMPLE_ROUTE = (() => {
  const count = 420
  const xml = Array.from({ length: count + 1 }, (_, i) => {
    const t = (i / count) * Math.PI * 2
    const r = 0.0252 * (1 + 0.28 * Math.sin(2 * t + 0.6) + 0.16 * Math.sin(3 * t + 2) + 0.07 * Math.sin(7 * t) + 0.03 * Math.sin(13 * t))
    const z = 96 + 52 * Math.sin(t - 1) + 34 * Math.sin(3 * t + 0.4) + 12 * Math.sin(8 * t) + 4 * Math.sin(19 * t)
    const time = new Date(Date.UTC(2026, 4, 17, 7, 0, Math.round((i / count) * 6780))).toISOString()
    return `<trkpt lat="${58.6 + Math.sin(t) * r}" lon="${23 + Math.cos(t) * r * 1.9}"><ele>${z}</ele><time>${time}</time></trkpt>`
  })
  return readGpx(xml.join(''))
})()
