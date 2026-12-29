import { box } from './draw-shapes'
import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

export const KNOT_LAYOUTS = ['Frame', 'Cross', 'Panel']

/** Which way the strands go at a spot: across each other, or turned back by a wall. */
export type KnotSpot = 'cross' | 'upright' | 'level'

/**
 * Spots lie where column + row is odd. Walls stand on the edge of the shape, and a few inside
 * it, mirrored both ways, make the knot more than a plain braid.
 */
export function planKnot(columns: number, rows: number, isIn: (x: number, y: number) => boolean, breaks: number, random: () => number): Map<string, KnotSpot> {
  const spots = new Map<string, KnotSpot>()
  const chosen = new Map<string, KnotSpot>()
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      if ((x + y) % 2 === 0) continue
      const [nw, ne, sw, se] = [isIn(x - 1, y - 1), isIn(x, y - 1), isIn(x - 1, y), isIn(x, y)]
      if (!nw && !ne && !sw && !se) continue
      let spot: KnotSpot = 'cross'
      if (nw !== ne || sw !== se) spot = 'upright'
      else if (nw !== sw) spot = 'level'
      else {
        const twin = `${Math.min(x, columns - x)},${Math.min(y, rows - y)}`
        if (!chosen.has(twin)) chosen.set(twin, random() < breaks ? (random() < 0.5 ? 'upright' : 'level') : 'cross')
        spot = chosen.get(twin)!
      }
      spots.set(`${x},${y}`, spot)
    }
  }
  return spots
}

/** Celtic knotwork, going over and under all the way round, about a name. */
export function celticKnot(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const kind = Math.round(v.layout)
  const even = (n: number) => Math.max(4, Math.floor(n / 2) * 2)
  const margin = 2.4
  const [columns, rows] = [even((width - margin * 2) / v.size), even((height - margin * 2) / v.size)]
  const s = Math.min((width - margin * 2) / columns, (height - margin * 2) / rows)
  const [left, top] = [(width - columns * s) / 2, (height - rows * s) / 2]
  const band = Math.min(Math.round(v.band) * 2, Math.floor((Math.min(columns, rows) - 2) / 4) * 2 || 2)
  // The arms of the cross are as wide as the band, centred on whole squares.
  const wide = Math.max(2, Math.min(even(Math.min(columns, rows) / 2), band * 2 - (((columns / 2 - band) % 2) + 2) % 2 * 2 || 2))
  const armLeft = Math.floor((columns - wide) / 4) * 2
  const armTop = Math.floor((rows * 0.28) / 2) * 2
  const isIn = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= columns || y >= rows) return false
    if (kind === 0) return x < band || y < band || x >= columns - band || y >= rows - band
    if (kind === 1) return (x >= armLeft && x < columns - armLeft) || (y >= armTop && y < armTop + columns - armLeft * 2)
    return true
  }
  const at = (x: number, y: number) => ({ x: left + x * s, y: top + y * s })
  const spots = planKnot(columns, rows, isIn, v.breaks / 100, createRandom(seed))
  const half = s * (0.1 + (v.strap / 100) * 0.19)
  const gap = Math.min(s * 0.09, 0.7)
  const cover = new Cover(width, height)
  const offsets = [half, -half, ...(v.vein ? [0] : [])]

  for (const [key, spot] of spots) {
    const [x, y] = key.split(',').map(Number)
    const c = at(x, y)
    if (spot === 'cross') {
      const isFallingOver = x % 2 === 1
      for (const falls of [true, false]) {
        const [dx, dy] = [Math.SQRT1_2, falls ? Math.SQRT1_2 : -Math.SQRT1_2]
        const reach = s * Math.SQRT1_2
        const isOver = falls === isFallingOver
        for (const off of offsets) {
          const p = (t: number) => ({ x: c.x + dx * t - dy * off, y: c.y + dy * t + dx * off })
          if (isOver) paths.push([p(-reach), p(reach)])
          else if (reach > half + gap) paths.push([p(-reach), p(-half - gap)], [p(half + gap), p(reach)])
        }
        const corner = (t: number, off: number) => ({ x: c.x + dx * t - dy * off, y: c.y + dy * t + dx * off })
        cover.addShape([corner(-reach, half), corner(reach, half), corner(reach, -half), corner(-reach, -half), corner(-reach, half)])
      }
      continue
    }
    // Turned back: a quarter circle on each side of the wall that has room for one.
    const sides = spot === 'upright' ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]]
    for (const [ox, oy] of sides) {
      const isOpen = spot === 'upright' ? isIn(ox < 0 ? x - 1 : x, y) : isIn(x, oy < 0 ? y - 1 : y)
      if (!isOpen) continue
      const middle = { x: c.x + ox * s, y: c.y + oy * s }
      const facing = Math.atan2(-oy, -ox)
      const curve = (r: number) =>
        Array.from({ length: 13 }, (_, i) => {
          const a = facing + ((i / 12 - 0.5) * Math.PI) / 2
          return { x: middle.x + Math.cos(a) * r, y: middle.y + Math.sin(a) * r }
        })
      const r = s * Math.SQRT1_2
      for (const off of offsets) paths.push(curve(r + off))
      const outer = curve(r + half)
      cover.addShape([...outer, ...curve(r - half).reverse(), outer[0]])
    }
  }

  // Dark ground behind the straps.
  if (v.ground > 0) {
    const step = 2.2 - (v.ground / 100) * 1.7
    for (let y = 0; y < rows; y++) {
      for (let x = 0, from = -1; x <= columns; x++) {
        if (isIn(x, y) && from < 0) from = x
        if (isIn(x, y) || from < 0) continue
        for (let k = Math.ceil((y * s) / step); k * step < (y + 1) * s; k++) {
          const [a, b] = [at(from, 0), at(x, 0)]
          paths.push(...cover.visible([{ x: a.x, y: top + k * step }, { x: b.x, y: top + k * step }]))
        }
        from = -1
      }
    }
  }

  // Edges, just outside the shape.
  for (const out of [0, 1.1]) {
    const edge = (l: number, t: number, r: number, b: number, d: number) => box(left + l * s - d, top + t * s - d, (r - l) * s + d * 2, (b - t) * s + d * 2)
    if (kind !== 1) paths.push(edge(0, 0, columns, rows, out))
    if (kind === 0 && columns > band * 2 && rows > band * 2) paths.push(edge(band, band, columns - band, rows - band, -out))
    if (kind === 1) {
      const [l, r, t, b] = [armLeft, columns - armLeft, armTop, armTop + columns - armLeft * 2]
      const corners = [[l, 0, -1, -1], [r, 0, 1, -1], [r, t, 1, -1], [columns, t, 1, -1], [columns, b, 1, 1], [r, b, 1, 1], [r, rows, 1, 1], [l, rows, -1, 1], [l, b, -1, 1], [0, b, -1, 1], [0, t, -1, -1], [l, t, -1, -1], [l, 0, -1, -1]]
      paths.push(corners.map(([x, y, dx, dy]) => ({ x: left + x * s + dx * out, y: top + y * s + dy * out })))
    }
  }

  if (kind === 0) {
    const lines = texts.words.split('\n').map((text) => text.trim()).filter(Boolean)
    const room = { w: (columns - band * 2) * s - 8, h: (rows - band * 2) * s - 8 }
    if (room.w > 6 && room.h > 6 && lines.length > 0) {
      const size = Math.min(room.h / (lines.length * 1.7), room.w / 4)
      lines.forEach((text, i) => {
        const y = height / 2 + (i - (lines.length - 1) / 2) * size * 1.7 + size / 2
        paths.push(...lettering(text, { x: width / 2, y, size, align: 'middle', maxWidth: room.w, font: 'script' }))
      })
    }
  }
  return clipToPage(paths, width, height)
}
