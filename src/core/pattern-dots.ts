import { createRandom } from './pattern-tools'
import type { Point } from './scene-model'

type Disc = { x: number; y: number; r: number }

const PEN_MM = 0.4
const inside = (p: Point, d: Disc) => Math.hypot(p.x - d.x, p.y - d.y) < d.r

/** One dot: a tap of the pen when small, otherwise a spiral that fills it. */
function drawDot(p: Point, diameter: number): Point[] {
  const reach = (diameter - PEN_MM) / 2
  if (reach < 0.08) return [p, { x: p.x + 0.1, y: p.y }]
  const turns = Math.ceil(reach / (PEN_MM * 0.9))
  const steps = turns * 10
  const path: Point[] = []
  for (let i = 0; i <= steps + 10; i++) {
    const r = reach * Math.min(1, i / steps)
    const angle = (i / 10) * Math.PI * 2
    path.push({ x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r })
  }
  return path
}

export function dotScreen(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const gap = v.spacing
  const dot = Math.min(v.dot, gap * 0.95)
  const half = Math.min(width, height) / 2
  const radius = (half * v.size) / 100
  const centre = { x: width / 2, y: height / 2 }
  const turn = random() * Math.PI * 2
  const disc = (angle: number, distance: number, r: number): Disc => ({
    x: centre.x + Math.cos(turn + angle) * distance * radius,
    y: centre.y + Math.sin(turn + angle) * distance * radius,
    r: r * radius,
  })
  // Two large discs slightly apart make the outline; smaller ones are cut out or darkened.
  const body = [disc(0, 0.12, 0.88), disc(Math.PI, 0.12, 0.88)]
  const holes = [
    disc(0.4 + random() * 0.8, 0.55 + random() * 0.15, 0.16 + random() * 0.1),
    disc(2.6 + random() * 1.4, 0.5 + random() * 0.25, 0.12 + random() * 0.12),
  ]
  const darkSize = 0.35 + (v.dark / 100) * 0.45
  const dark = disc(3.4 + random(), 0.2, darkSize)
  const light = disc(0.6 + random() * 0.8, 0.25, darkSize * (0.45 + random() * 0.25))
  const pupil = disc(0.6 + random() * 1.2, 0.18 + random() * 0.15, darkSize * 0.3)
  const inBody = (p: Point) => body.some((d) => inside(p, d))

  const dots: Point[] = []
  const screen = (dx: number, dy: number, keep: (p: Point) => boolean) => {
    const rowHeight = (gap * Math.sqrt(3)) / 2
    const rows = Math.floor(height / rowHeight)
    for (let row = 0; row <= rows; row++) {
      const line: Point[] = []
      for (let x = (row % 2) * (gap / 2) + dx; x <= width; x += gap) {
        const p = { x, y: row * rowHeight + dy }
        if (keep(p)) line.push(p)
      }
      dots.push(...(row % 2 ? line.reverse() : line))
    }
  }
  screen(0, 0, (p) => inBody(p) && !holes.some((h) => inside(p, h)))
  if (v.dark > 0) {
    // The second screen fills the gaps of the first.
    screen(
      gap / 2,
      gap / (2 * Math.sqrt(3)),
      (p) =>
        inside(p, dark) &&
        inBody(p) &&
        !holes.some((h) => inside(p, h)) &&
        (!inside(p, light) || inside(p, pupil)),
    )
  }

  const step = gap * 1.6
  const mark = (p: Point) => {
    if (!inBody(p)) dots.push(p)
  }
  const cross = (x: number, y: number, arm: number) => {
    for (let i = -arm; i <= arm; i++) mark({ x: x + i * step, y })
    for (let i = -arm; i <= arm; i++) if (i !== 0) mark({ x, y: y + i * step })
  }
  if (v.marks > 0) {
    const inset = step * 3
    for (const x of [inset, width - inset]) {
      for (const y of [height * 0.18, height * 0.82]) cross(x, y, 2)
    }
    const axis = centre.x + (random() - 0.5) * radius * 0.5
    for (let y = height * 0.06; y < height * 0.94; y += step) mark({ x: axis, y })
    const bars = Math.round((v.marks / 100) * 5)
    for (let i = 0; i < bars; i++) {
      const y = height * (0.12 + (0.76 * (i + random() * 0.6)) / bars)
      const arm = Math.floor(3 + (random() * width) / step / 3)
      for (let k = -arm; k <= arm; k++) if (k !== 0) mark({ x: axis + k * step, y })
    }
    // Loose trails wander off from two sides, like constellations.
    const direction = -Math.PI / 4 - random() * 0.6
    for (const side of [0, Math.PI]) {
      for (let i = 0; i < Math.round(v.marks / 3); i++) {
        const distance = radius * (0.9 + random() * 1.3)
        const spread = (random() - 0.5) * radius * 0.22
        const angle = direction + side
        mark({
          x: centre.x + Math.cos(angle) * distance - Math.sin(angle) * spread,
          y: centre.y + Math.sin(angle) * distance + Math.cos(angle) * spread,
        })
      }
    }
  }
  const edge = dot / 2 + 0.1
  return dots
    .filter((p) => p.x >= edge && p.y >= edge && p.x <= width - edge && p.y <= height - edge)
    .map((p) => drawDot(p, dot))
}
