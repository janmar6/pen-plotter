import { lettering } from './lettering'
import { fromEcliptic, moon, overPlace, planetFromEarth, type SkyPoint } from './sky'
import type { Point } from './scene-model'
import { CONSTELLATIONS, STAR_NAMES, STARS } from './star-data'

const DEGREE = Math.PI / 180

type Star = SkyPoint & { magnitude: number }
let catalogue: Star[] | null = null
function readStars(): Star[] {
  catalogue ??= (() => {
    const bytes = Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0))
    const view = new DataView(bytes.buffer)
    return Array.from({ length: bytes.length / 5 }, (_, i) => ({
      ra: (view.getUint16(i * 5, true) / 65535) * 360,
      dec: (view.getInt16(i * 5 + 2, true) / 32767) * 90,
      magnitude: bytes[i * 5 + 4] / 25 - 2,
    }))
  })()
  return catalogue
}

const arc = (x: number, y: number, r: number, from = 0, to = 360): Point[] => {
  const steps = Math.max(8, Math.ceil((Math.abs(to - from) * DEGREE * r) / 0.4))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * DEGREE
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }
  })
}

/** A dot filled from the middle outwards, in one stroke. */
function dot(x: number, y: number, r: number): Point[] {
  if (r < 0.2) return [{ x: x - 0.06, y }, { x: x + 0.06, y }]
  const turns = Math.max(1, Math.round(r / 0.3))
  const steps = turns * 14
  const spiral = Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2
    return { x: x + Math.cos(a) * r * (i / steps), y: y + Math.sin(a) * r * (i / steps) }
  })
  return [...spiral, ...arc(x, y, r)]
}

/** Two numbers such as "59.44, 24.75", or "33.9 S, 18.4 E". */
export function readPlace(text: string): { latitude: number; longitude: number } | null {
  const found = [...text.toUpperCase().matchAll(/(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?/g)]
  if (found.length < 2) return null
  const [latitude, longitude] = found.map(([, n, side]) => Number(n) * (side === 'S' || side === 'W' ? -1 : 1))
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ')

/** The sky over one place at one moment, as if lying on your back with your head to the north. */
export function starMap(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const { latitude, longitude } = readPlace(texts.position) ?? { latitude: 0, longitude: 0 }
  const [, year, month, day, hour, minute] = (/^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(texts.time) ?? [0, 2000, 1, 1, 0, 0]).map(Number)
  const time = new Date(Date.UTC(year, month - 1, day, hour, minute) - v.zone * 3_600_000)

  const paths: Point[][] = []
  const unit = Math.min(width, height * 0.72) / 100
  const captionRoom = texts.title || texts.place ? unit * 30 : unit * 4
  const outer = Math.min(width, height - captionRoom) / 2
  const [cx, cy] = [width / 2, outer + Math.max(0, height - captionRoom - outer * 2) * 0.4]
  const r = outer - unit * 6

  // Keeps shapes in the sky undistorted, unlike squeezing it flat. East is on the left, because we look up.
  const place = (p: SkyPoint): (Point & { isUp: boolean }) => {
    const { height: up, direction } = overPlace(p, time, latitude, longitude)
    const away = Math.tan(((90 - up) / 2) * DEGREE) * r
    return { x: cx - Math.sin(direction * DEGREE) * away, y: cy - Math.cos(direction * DEGREE) * away, isUp: up > 0 }
  }
  /** The part of a line in the sky that's inside the circle. */
  const drawSky = (points: SkyPoint[], gap = 0, dash = 0) => {
    let current: Point[] = []
    const flush = () => {
      if (current.length > 1) paths.push(current)
      current = []
    }
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [place(points[i - 1]), place(points[i])]
      if (!a.isUp && !b.isUp) {
        flush()
        continue
      }
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length <= gap) continue
      const inside = (t: number) => Math.hypot(a.x + (b.x - a.x) * t - cx, a.y + (b.y - a.y) * t - cy) < r
      const end = Math.min(gap / length, 0.22)
      let [from, to] = [end, 1 - end]
      const cut = (hidden: number, shown: number) => {
        for (let k = 0; k < 20; k++) {
          const middle = (hidden + shown) / 2
          if (inside(middle)) shown = middle
          else hidden = middle
        }
        return shown
      }
      if (!inside(from)) from = cut(from, to)
      if (!inside(to)) to = cut(to, from)
      const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      if (gap > 0 || dash > 0) flush()
      if (current.length === 0) current.push(at(from))
      current.push(at(to))
      if (gap > 0 || (dash > 0 && i % dash !== 0)) flush()
      else if (dash > 0) current = []
    }
    flush()
  }

  const bodies = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'].map((name) => ({ name, ...place(planetFromEarth(name, time)) }))
  const theMoon = moon(time)
  const moonAt = place(theMoon)

  const shown = readStars().flatMap((star, i) => {
    const p = place(star)
    const isDrawn = star.magnitude <= v.faintest && p.isUp && Math.hypot(p.x - cx, p.y - cy) <= r - 0.6
    return isDrawn ? [{ ...p, magnitude: star.magnitude, name: STAR_NAMES[i] ?? '' }] : []
  })

  const taken: { x: number; y: number; w: number; h: number }[] = []
  /** Writes a name beside its spot, where it covers no other name and as few stars as possible. */
  const label = (text: string, x: number, y: number, size: number, away: number, spacing = 0) => {
    const strokes = lettering(text, { x: 0, y: 0, size, spacing })
    const w = Math.max(...strokes.flat().map((p) => p.x), 0)
    let best: { box: (typeof taken)[number]; dx: number; dy: number; covered: number } | null = null
    const diagonal = away * 0.75
    const spots = [
      [away, size / 2],
      [-away - w, size / 2],
      [diagonal, -diagonal],
      [diagonal, diagonal + size],
      [-diagonal - w, -diagonal],
      [-diagonal - w, diagonal + size],
      [-w / 2, -away],
      [-w / 2, away + size],
    ]
    for (const [dx, dy] of spots) {
      const box = { x: x + dx - 0.6, y: y + dy - size - 0.6, w: w + 1.2, h: size + 1.8 }
      const isInside = [[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => Math.hypot(box.x + box.w * i - cx, box.y + box.h * j - cy) < r - 0.5)
      if (!isInside || taken.some((o) => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h)) continue
      const covered = shown.filter((p) => p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h).length
      if (!best || covered < best.covered) best = { box, dx, dy, covered }
    }
    if (!best) return
    const { box, dx, dy } = best
    taken.push(box)
    paths.push(...strokes.map((path) => path.map((p) => ({ x: p.x + x + dx, y: p.y + y + dy }))))
  }
  const reserve = (x: number, y: number, size: number) => taken.push({ x: x - size, y: y - size, w: size * 2, h: size * 2 })

  // Frame with a compass.
  paths.push(arc(cx, cy, r), arc(cx, cy, r + unit * 1.1))
  for (let a = 0; a < 360; a += 5) {
    const [sin, cos] = [Math.sin(a * DEGREE), -Math.cos(a * DEGREE)]
    const [from, to] = [r + unit * 1.1, r + unit * (a % 15 === 0 ? 2.4 : 1.8)]
    if (a % 90 !== 0) paths.push([{ x: cx + sin * from, y: cy + cos * from }, { x: cx + sin * to, y: cy + cos * to }])
  }
  for (const [letter, dx, dy] of [['N', 0, -1], ['E', -1, 0], ['S', 0, 1], ['W', 1, 0]] as const) {
    const size = unit * 2.6
    paths.push(...lettering(letter, { x: cx + dx * (r + unit * 3.6), y: cy + dy * (r + unit * 3.6) + size / 2, size, align: 'middle' }))
  }

  if (v.ecliptic) drawSky(Array.from({ length: 361 }, (_, i) => fromEcliptic(i, 0)), 0, 2)
  if (moonAt.isUp) reserve(moonAt.x, moonAt.y, unit * 2.6)
  for (const body of bodies) if (body.isUp) reserve(body.x, body.y, unit * 1.3)

  const lines = CONSTELLATIONS.map(([name, text]) => ({
    name,
    strokes: text.split('|').map((line) => {
      const numbers = line.split(' ').map(Number)
      return numbers.flatMap((n, i): SkyPoint[] => (i % 2 ? [] : [{ ra: n / 10, dec: numbers[i + 1] / 10 }]))
    }),
  }))
  if (v.lines) for (const { strokes } of lines) for (const stroke of strokes) drawSky(stroke, unit * 1.1)

  for (const p of shown) {
    const size = Math.max(0.12, unit * 0.95 * 10 ** (-0.13 * (p.magnitude + 1)))
    paths.push(dot(p.x, p.y, size))
    if (p.magnitude < 1.3) {
      // The brightest ones sparkle.
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        for (const way of [1, -1]) {
          const [from, to] = [size + unit * 0.25, size + unit * 1.1]
          paths.push([{ x: p.x + dx * from * way, y: p.y + dy * from * way }, { x: p.x + dx * to * way, y: p.y + dy * to * way }])
        }
      }
      reserve(p.x, p.y, size + unit * 0.8)
      if (v.names && p.name) label(p.name, p.x, p.y, unit * 1.5, size + unit * 1.6)
    }
  }
  for (const { name, x, y, isUp } of bodies) {
    if (!isUp || Math.hypot(x - cx, y - cy) > r - unit) continue
    paths.push(arc(x, y, unit * 0.9), dot(x, y, unit * 0.35))
    label(name, x, y, unit * 1.7, unit * 2.8)
  }
  if (moonAt.isUp && Math.hypot(moonAt.x - cx, moonAt.y - cy) < r - unit * 3) {
    const size = unit * 2.2
    paths.push(arc(moonAt.x, moonAt.y, size))
    // Hatching on the dark side, up to the curved edge of the light.
    const edge = Math.cos(theMoon.phase * Math.PI * 2)
    for (let y = -size + 0.45; y < size; y += 0.45) {
      const half = Math.sqrt(size * size - y * y)
      const [from, to] = theMoon.phase < 0.5 ? [-half, half * edge] : [-half * edge, half]
      if (to - from > 0.15) paths.push([{ x: moonAt.x + from, y: moonAt.y + y }, { x: moonAt.x + to, y: moonAt.y + y }])
    }
    label('Moon', moonAt.x, moonAt.y, unit * 1.7, unit * 4.2)
  }
  if (v.constellations) {
    for (const { name, strokes } of lines) {
      const points = strokes.flat().map(place)
      if (points.some((p) => !p.isUp)) continue
      const x = points.reduce((sum, p) => sum + p.x, 0) / points.length
      const y = points.reduce((sum, p) => sum + p.y, 0) / points.length
      label(name.toUpperCase(), x, y, unit * 1.25, unit * 0.8, 0.15)
    }
  }

  // Captions, from the bottom up.
  const maxWidth = width * 0.94
  const line = (text: string, y: number, size: number, font: 'script' | 'sans', spacing = 0) =>
    text && paths.push(...lettering(text, { x: cx, y, size, align: 'middle', maxWidth, font, spacing }))
  const bottom = height - Math.max(0, height - captionRoom - outer * 2) * 0.25
  const side = (n: number, plus: string, minus: string) => `${Math.abs(n).toFixed(2)} ${n < 0 ? minus : plus}`
  line(texts.title, bottom - unit * 15.5, unit * 6.5, 'script')
  line(texts.place.toUpperCase(), bottom - unit * 8, unit * 2.6, 'sans', 0.35)
  if (texts.title || texts.place) {
    const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    line(`${day} ${MONTHS[month - 1]} ${year}   ${clock}`, bottom - unit * 4, unit * 2, 'sans', 0.15)
    line(`${side(latitude, 'N', 'S')}   ${side(longitude, 'E', 'W')}`, bottom - unit * 0.6, unit * 1.7, 'sans', 0.15)
  }
  return paths
}

