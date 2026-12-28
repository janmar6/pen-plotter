import type { Point } from './scene-model'

/** Smooth 2D noise in roughly -1…1 (gradient noise on a shuffled lattice). */
export function createNoise(seed: number): (x: number, y: number) => number {
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed + 1, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    h = Math.imul(h ^ (h >>> 16), 2246822519)
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296
  }
  const corner = (ix: number, iy: number, dx: number, dy: number) => {
    const angle = hash(ix, iy) * Math.PI * 2
    return Math.cos(angle) * dx + Math.sin(angle) * dy
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  return (x, y) => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = x - ix
    const fy = y - iy
    const u = fade(fx)
    const v = fade(fy)
    const top = corner(ix, iy, fx, fy) * (1 - u) + corner(ix + 1, iy, fx - 1, fy) * u
    const bottom = corner(ix, iy + 1, fx, fy - 1) * (1 - u) + corner(ix + 1, iy + 1, fx - 1, fy - 1) * u
    return (top * (1 - v) + bottom * v) * 1.5
  }
}

/** Several layers of noise, each finer and weaker than the last. */
export function layeredNoise(
  noise: (x: number, y: number) => number,
  x: number,
  y: number,
  octaves: number,
  roughness: number,
): number {
  let sum = 0
  let total = 0
  let weight = 1
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * 2 ** i + i * 17.3, y * 2 ** i - i * 9.1) * weight
    total += weight
    weight *= roughness
  }
  return sum / total
}

/** Repeatable random numbers from 0 to 1. */
export function createRandom(seed: number): () => number {
  let state = Math.imul(seed + 1, 0x9e3779b9)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let h = Math.imul(state ^ (state >>> 15), state | 1)
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61)
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296
  }
}

/** Cuts off everything outside the page, ending lines exactly on its edge. */
export function clipToPage(paths: Point[][], width: number, height: number): Point[][] {
  const clipped: Point[][] = []
  for (const path of paths) {
    let current: Point[] = []
    const flush = () => {
      if (current.length > 1) clipped.push(current)
      current = []
    }
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]
      const b = path[i]
      const dx = b.x - a.x
      const dy = b.y - a.y
      let from = 0
      let to = 1
      for (const [towards, room] of [[-dx, a.x], [dx, width - a.x], [-dy, a.y], [dy, height - a.y]]) {
        if (towards === 0) {
          if (room < 0) to = -1
        } else if (towards < 0) from = Math.max(from, room / towards)
        else to = Math.min(to, room / towards)
      }
      if (from >= to) {
        flush()
        continue
      }
      if (from > 0) flush()
      if (current.length === 0) current.push({ x: a.x + dx * from, y: a.y + dy * from })
      current.push({ x: a.x + dx * to, y: a.y + dy * to })
      if (to < 1) flush()
    }
    flush()
  }
  return clipped
}

/** Joins pieces that meet end to end into long lines, so the pen lifts less often. */
export function joinEnds(pieces: Point[][]): Point[][] {
  const key = (p: Point) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`
  const byEnd = new Map<string, number[]>()
  pieces.forEach((piece, i) => {
    for (const end of [piece[0], piece[piece.length - 1]]) {
      const list = byEnd.get(key(end))
      if (list) list.push(i)
      else byEnd.set(key(end), [i])
    }
  })
  const used = new Uint8Array(pieces.length)
  const extend = (path: Point[]) => {
    for (;;) {
      const end = key(path[path.length - 1])
      const next = byEnd.get(end)?.find((i) => !used[i])
      if (next === undefined) return path
      used[next] = 1
      const piece = key(pieces[next][0]) === end ? pieces[next] : [...pieces[next]].reverse()
      for (let i = 1; i < piece.length; i++) path.push(piece[i])
    }
  }
  const joined: Point[][] = []
  pieces.forEach((piece, i) => {
    if (used[i]) return
    used[i] = 1
    joined.push(extend(extend([...piece]).reverse()))
  })
  return joined
}
