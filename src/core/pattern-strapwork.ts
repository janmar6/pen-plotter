import { arc } from './draw-shapes'
import { isInside } from './pattern-cranes'
import type { Point } from './scene-model'

type Tile = { x: number; y: number; sides: number; /** Direction of the middle of the first side. */ turn: number }

export const TILINGS = ['Eight-pointed stars', 'Twelve and three', 'Twelve, six and four', 'Six-pointed stars']
export const WINDOWS = ['Page', 'Arch', 'Circle']

const DEGREE = Math.PI / 180
/** From the middle of a tile to the middle of a side, when sides are 1 long. */
const apothem = (sides: number) => 0.5 / Math.tan(Math.PI / sides)

/** Regular tiles that cover the plane edge to edge, with sides of length 1. */
export function layTiles(kind: number, reachX: number, reachY: number): Tile[] {
  const tiles: Tile[] = []
  const lattice = (step: number, isSquare: boolean, place: (x: number, y: number) => Tile[]) => {
    const rise = isSquare ? step : (step * Math.sqrt(3)) / 2
    const [m, n] = [Math.ceil(reachX / step) + 2, Math.ceil(reachY / rise) + 2]
    for (let j = -n; j <= n; j++) {
      for (let i = -m; i <= m; i++) tiles.push(...place((i + (isSquare || j % 2 === 0 ? 0 : 0.5)) * step, j * rise))
    }
  }
  const around = (x: number, y: number, far: number, turns: number[], sides: number, face: number): Tile[] =>
    turns.map((t) => ({ x: x + Math.cos(t * DEGREE) * far, y: y + Math.sin(t * DEGREE) * far, sides, turn: (t + face) * DEGREE }))
  if (kind === 0) {
    const step = apothem(8) * 2
    lattice(step, true, (x, y) => [{ x, y, sides: 8, turn: 0 }, ...around(x, y, step * Math.SQRT1_2, [45], 4, 180)])
  } else if (kind === 1) {
    const step = apothem(12) * 2
    lattice(step, false, (x, y) => [{ x, y, sides: 12, turn: 0 }, ...around(x, y, step / Math.sqrt(3), [30, 90], 3, 180)])
  } else if (kind === 2) {
    const step = apothem(12) * 2 + 1
    lattice(step, false, (x, y) => [
      { x, y, sides: 12, turn: 0 },
      ...around(x, y, step / Math.sqrt(3), [30, 90], 6, 180),
      ...around(x, y, step / 2, [0, 60, 120], 4, 180),
    ])
  } else lattice(apothem(6) * 2, false, (x, y) => [{ x, y, sides: 6, turn: 0 }])
  return tiles
}

/** Stars from the old way of drawing them: two lines leave the middle of every side, and meet their neighbours. */
export function strapwork(width: number, height: number, _seed: number, v: Record<string, number>): Point[][] {
  const paths: Point[][] = []
  const kind = Math.round(v.tiling)
  const side = v.size
  const [cx, cy] = [width / 2, height / 2]
  const tilt = v.lean * DEGREE
  const strap = Math.min(v.strap, side * 0.3) / 2
  // Larger tiles need steeper lines for the same kind of point.
  const contact = v.point * DEGREE

  // The window the pattern is seen through.
  const window = Math.round(v.window)
  const rim = window === 0 ? 0 : 2.2
  const outline = (inset: number): Point[] => {
    if (window === 2) return arc(cx, cy, Math.min(width, height) / 2 - inset)
    const [l, r, t, b] = [inset, width - inset, inset, height - inset]
    if (window === 0) return [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }, { x: l, y: t }]
    // A pointed arch: each side is part of a circle around a spot beyond the middle.
    const half = (r - l) / 2
    const [far, tall] = [half * 1.35, Math.sqrt((half * 1.35) ** 2 - (half * 0.35) ** 2)]
    const spring = Math.min(b - 1, t + tall)
    const squash = (spring - t) / tall
    const top = Math.acos(0.35 / 1.35)
    const curve = Array.from({ length: 41 }, (_, i) => {
      const a = (top * i) / 40
      return { x: l + far - Math.cos(a) * far, y: spring - Math.sin(a) * far * squash }
    })
    const other = curve.map((p) => ({ x: l + r - p.x, y: p.y })).reverse()
    return [{ x: l, y: b }, ...curve, ...other, { x: r, y: b }, { x: l, y: b }]
  }
  const frame = outline(rim).map((p) => [p.x, p.y])
  const isOpen = (p: Point) => (window === 0 ? p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height : isInside(frame, p.x, p.y))
  /** Keeps what shows through the window, ending exactly on its edge. */
  const draw = (path: Point[]) => {
    let part: Point[] = []
    for (let i = 0; i < path.length; i++) {
      const [p, last] = [path[i], path[i - 1]]
      const isIn = isOpen(p)
      const steps = last ? Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 0.5)) : 1
      for (let k = 1; k <= steps; k++) {
        const q = last ? { x: last.x + ((p.x - last.x) * k) / steps, y: last.y + ((p.y - last.y) * k) / steps } : p
        const before = last ? { x: last.x + ((p.x - last.x) * (k - 1)) / steps, y: last.y + ((p.y - last.y) * (k - 1)) / steps } : p
        const [a, b] = [isOpen(before), isOpen(q)]
        if (a !== b) {
          let [low, high] = [before, q]
          for (let n = 0; n < 9; n++) {
            const middle = { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 }
            if (isOpen(middle) === a) low = middle
            else high = middle
          }
          if (a) part.push(low)
          if (part.length > 1) paths.push(part)
          part = a ? [] : [high]
        }
      }
      if (isIn) part.push(p)
    }
    if (part.length > 1) paths.push(part)
  }

  const reach = Math.hypot(width, height) / 2 / side
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)]
  const seen = new Set<string>()
  for (const tile of layTiles(kind, reach, reach)) {
    const key = `${Math.round(tile.x * 50)},${Math.round(tile.y * 50)}`
    if (seen.has(key)) continue
    seen.add(key)
    const [x, y] = [cx + (tile.x * cos - tile.y * sin) * side, cy + (tile.x * sin + tile.y * cos) * side]
    const { sides } = tile
    const radius = (side / 2) / Math.sin(Math.PI / sides)
    if (x < -radius || y < -radius || x > width + radius || y > height + radius) continue
    const inner = apothem(sides) * side
    const spot = (a: number, r: number) => ({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r })
    const step = (Math.PI * 2) / sides
    // From the middle of a side, a line leans over by the contact angle and meets the next side's halfway round.
    const lean = Math.PI / 2 - contact
    const meet = (inner * Math.sin(lean)) / Math.sin(Math.PI - lean - step / 2)
    // Straps cross at the middle of each side; the one leaving is on top, the one arriving goes under.
    const cross = Math.PI - 2 * contact
    const trim = (off: number) => (strap + off * Math.cos(cross)) / Math.abs(Math.sin(cross))
    for (let i = 0; i < sides; i++) {
      const a = tile.turn + tilt + i * step
      const [from, corner, to] = [spot(a, inner), spot(a + step / 2, meet), spot(a + step, inner)]
      const [ux, uy] = [corner.x - from.x, corner.y - from.y]
      const [wx, wy] = [to.x - corner.x, to.y - corner.y]
      const length = Math.hypot(ux, uy)
      const [d1, d2] = [{ x: ux / length, y: uy / length }, { x: wx / length, y: wy / length }]
      // Where the offset lines on both sides of a bend meet.
      const bend = d1.x * d2.y - d1.y * d2.x
      const along = Math.abs(bend) < 1e-6 ? 0 : (1 - (d1.x * d2.x + d1.y * d2.y)) / bend
      for (const off of strap > 0.05 ? [strap, -strap] : [0]) {
        const start = { x: from.x - d1.y * off, y: from.y + d1.x * off }
        const mid = { x: corner.x - d1.y * off - d1.x * off * along, y: corner.y + d1.x * off - d1.y * off * along }
        const cut = strap > 0.05 ? Math.min(length * 0.9, Math.max(0, trim(off))) : 0
        const end = { x: to.x - d2.y * off - d2.x * cut, y: to.y + d2.x * off - d2.y * cut }
        draw([start, mid, end])
      }
    }
    // Smaller stars inside, turned step by step.
    if (sides > 4 && v.rings > 0) {
      const star = Array.from({ length: sides * 2 + 1 }, (_, i) => ({ a: tile.turn + tilt + (i * step) / 2, r: i % 2 ? meet : inner }))
      const clear = Math.min(inner, meet) - strap * 2.2
      for (let ring = 1; ring <= v.rings; ring++) {
        const k = (clear / Math.max(inner, meet)) * (1 - (ring - 1) / (v.rings + 0.6))
        if (k * inner < 0.8) break
        draw(star.map(({ a, r }) => spot(a, r * k)))
      }
    }
  }
  if (window > 0) paths.push(outline(rim), outline(rim - 0.8), outline(0))
  return paths
}
