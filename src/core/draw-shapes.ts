import { lettering } from './lettering'
import { joinEnds } from './pattern-tools'
import type { Point } from './scene-model'

/** Part of a circle, or all of it; angles in radians, clockwise from the right. */
export const arc = (x: number, y: number, r: number, from = 0, to = Math.PI * 2): Point[] => {
  const steps = Math.max(8, Math.ceil((Math.abs(to - from) * Math.max(r, 1)) / 0.5))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }
  })
}

export const box = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
  { x, y },
]

export const line = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  { x: x1, y: y1 },
  { x: x2, y: y2 },
]

/** A size between two spots, with arrows, its text in the middle and always readable. */
export function measureLine(a: Point, b: Point, label: string, size: number): Point[][] {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (length < 0.01) return []
  const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length]
  const at = (along: number, off = 0) => ({ x: a.x + ux * along - uy * off, y: a.y + uy * along + ux * off })
  let angle = Math.atan2(uy, ux)
  if (angle > Math.PI / 2 - 0.01) angle -= Math.PI
  if (angle < -Math.PI / 2 - 0.01) angle += Math.PI
  const wide = Math.max(...lettering(label, { x: 0, y: 0, size }).flat().map((p) => p.x), 0)
  const fits = length > wide + size * 4
  const half = wide / 2 + size * 0.6
  const middle = at(length / 2)
  const drop = fits ? size / 2 : -size * 0.5
  const spot = { x: middle.x - Math.sin(angle) * drop, y: middle.y + Math.cos(angle) * drop }
  return [
    ...(fits ? [[at(0), at(length / 2 - half)], [at(length / 2 + half), at(length)]] : [[at(0), at(length)]]),
    [at(size * 0.9, -size * 0.27), at(0), at(size * 0.9, size * 0.27)],
    [at(length - size * 0.9, -size * 0.27), at(length), at(length - size * 0.9, size * 0.27)],
    ...lettering(label, { ...spot, size, align: 'middle', angle }),
  ]
}

/** Rounds the corners of a line by cutting them off a few times. */
export function smooth(path: Point[], passes = 3): Point[] {
  for (let pass = 0; pass < passes && path.length > 2; pass++) {
    const cut = [path[0]]
    for (let i = 1; i < path.length; i++) {
      const [p, q] = [path[i - 1], path[i]]
      if (i > 1) cut.push({ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 })
      if (i < path.length - 1) cut.push({ x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 })
    }
    cut.push(path[path.length - 1])
    path = cut
  }
  return path
}

/** Where a grid of heights crosses one level, as long lines. */
export function levelLines(heights: Float32Array, columns: number, cell: number, level: number): Point[][] {
  const rows = heights.length / columns
  const pieces: Point[][] = []
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c + 1 < columns; c++) {
      const corners = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]].map(([x, y]) => ({ x, y, h: heights[y * columns + x] - level + 1e-6 }))
      const crossings: Point[] = []
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % 4]
        if (a.h > 0 === b.h > 0) return
        const t = a.h / (a.h - b.h)
        crossings.push({ x: (a.x + (b.x - a.x) * t) * cell, y: (a.y + (b.y - a.y) * t) * cell })
      })
      for (let i = 0; i + 1 < crossings.length; i += 2) pieces.push([crossings[i], crossings[i + 1]])
    }
  }
  return joinEnds(pieces)
}
