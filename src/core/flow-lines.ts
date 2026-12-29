import type { Point } from './scene-model'

type Flow = {
  width: number
  height: number
  /** The closest any two lines come. */
  spacing: number
  /** Distance between lines at a spot, or 0 where the paper stays white. */
  gapAt: (p: Point) => number
  /** Which way lines run at a spot, in radians; they have no front or back. */
  angleAt: (p: Point) => number
  random: () => number
}

/** Evenly spaced lines that follow a direction, closer together where it's darker. */
export function flowLines({ width, height, spacing, gapAt, angleAt, random }: Flow): Point[][] {
  const cell = spacing * 1.5
  const drawn = new Map<number, (Point & { line: number })[]>()
  const keyAt = (x: number, y: number) => Math.floor(y / cell) * 100_000 + Math.floor(x / cell)
  const isFree = (p: Point, room: number, line = -1) => {
    const reach = Math.ceil(room / cell)
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        for (const q of drawn.get(keyAt(p.x + i * cell, p.y + j * cell)) ?? []) {
          if (q.line !== line && Math.hypot(q.x - p.x, q.y - p.y) < room) return false
        }
      }
    }
    return true
  }

  const step = 0.3
  const lines: Point[][] = []
  const follow = (start: Point, way: 1 | -1): Point[] => {
    const path: Point[] = []
    let p = start
    let last = angleAt(p) + (way < 0 ? Math.PI : 0)
    for (let i = 0; i < 1500; i++) {
      let angle = angleAt(p)
      if (Math.cos(angle - last) < 0) angle += Math.PI
      p = { x: p.x + Math.cos(angle) * step, y: p.y + Math.sin(angle) * step }
      const gap = gapAt(p)
      if (gap === 0 || Math.cos(angle - last) < 0.8 || !isFree(p, gap * 0.7)) break
      // Going round in circles.
      if (i > 20 && Math.hypot(p.x - start.x, p.y - start.y) < step) break
      last = angle
      path.push(p)
    }
    return path
  }

  const seeds: Point[] = []
  for (let y = spacing / 2; y < height; y += spacing) {
    for (let x = spacing / 2; x < width; x += spacing) {
      seeds.push({ x: x + (random() - 0.5) * spacing * 0.6, y: y + (random() - 0.5) * spacing * 0.6 })
    }
  }
  // New lines start right beside earlier ones, which keeps them evenly apart.
  const beside: Point[] = []
  const plant = (seed: Point) => {
    const gap = gapAt(seed)
    if (gap === 0 || !isFree(seed, gap * 0.95)) return
    const path = [...follow(seed, -1).reverse(), seed, ...follow(seed, 1)]
    if (path.length < 7) return
    const line = lines.length
    for (const p of path) {
      const key = keyAt(p.x, p.y)
      const list = drawn.get(key)
      if (list) list.push({ ...p, line })
      else drawn.set(key, [{ ...p, line }])
    }
    lines.push(path)
    for (let i = 0; i < path.length; i += 6) {
      const angle = angleAt(path[i])
      const away = Math.max(gapAt(path[i]), spacing)
      for (const side of [1, -1]) {
        beside.push({ x: path[i].x - Math.sin(angle) * away * side, y: path[i].y + Math.cos(angle) * away * side })
      }
    }
  }
  for (const seed of seeds) {
    plant(seed)
    for (let next = beside.shift(); next; next = beside.shift()) plant(next)
  }
  // Every other point is enough for a smooth curve.
  return lines.map((path) => path.filter((_, i) => i % 2 === 0 || i === path.length - 1))
}
