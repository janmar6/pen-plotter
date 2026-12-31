import type { Point } from './scene-model'

/** How dark it must be for each round of strokes, and which way they run (degrees). */
const LAYERS = [
  { darkness: 0.52, angle: 45, shift: 0 },
  { darkness: 0.68, angle: 45, shift: 0.5 },
  { darkness: 0.85, angle: -45, shift: 0 },
]
const SHORTEST_MM = 1.6
/** Strokes closer together than this (mm) run into one black patch. */
export const LEAST_GAP_MM = 0.95

/**
 * Diagonal pen strokes in the dark parts, denser where it is darker. `tone` is 0–1 per pixel,
 * already smoothed; pixels in `skip` stay empty. Gives strokes in pixels. With `isOpen` paper
 * always shows between them, so whatever else is drawn there can still be read.
 */
export function shadeStrokes(tone: Float32Array, skip: Uint8Array, width: number, height: number, amount: number, spacing: number, pixel: number, isOpen = false): Point[][] {
  const strokes: Point[][] = []
  // More shading starts at lighter tones and puts the strokes closer together.
  const lift = (amount - 0.5) * 0.36
  const wanted = spacing * (1.35 - amount * 0.7)
  const pitch = (isOpen ? Math.max(LEAST_GAP_MM, wanted) : wanted) / pixel
  const reach = Math.hypot(width, height) / 2
  for (const { darkness, angle, shift } of LAYERS) {
    const limit = 1 - darkness + lift
    if (limit <= 0) continue
    // Every further round halves the paper that is left.
    if (isOpen && ((shift > 0 && pitch * pixel < LEAST_GAP_MM * 2) || angle < 0)) continue
    const [ux, uy] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
    for (let k = -Math.ceil(reach / pitch); k <= reach / pitch; k++) {
      const off = (k + shift) * pitch
      const [x0, y0] = [width / 2 - uy * off, height / 2 + ux * off]
      let start: Point | null = null
      let last: Point | null = null
      const finish = () => {
        if (start && last && Math.hypot(last.x - start.x, last.y - start.y) * pixel >= SHORTEST_MM) strokes.push([start, last])
        start = null
      }
      for (let t = -reach; t <= reach; t++) {
        const p = { x: x0 + ux * t, y: y0 + uy * t }
        const [px, py] = [Math.round(p.x), Math.round(p.y)]
        const i = py * width + px
        // Once begun, a stroke goes on a little further, so it doesn't flicker on and off.
        const isDark = px >= 0 && py >= 0 && px < width && py < height && !skip[i] && tone[i] < limit + (start ? 0.03 : 0)
        if (!isDark) finish()
        else {
          start ??= p
          last = p
        }
      }
      finish()
    }
  }
  return strokes
}
