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
