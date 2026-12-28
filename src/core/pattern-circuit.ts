import { createRandom, joinEnds } from './pattern-tools'
import type { Point } from './scene-model'

/**
 * Square tiles whose lines always leave each side at the same places, so they
 * join up whichever way the tiles are turned.
 */
export function circuit(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const cols = Math.max(1, Math.round(width / v.size))
  const size = Math.min(width / cols, height)
  const rows = Math.max(1, Math.floor(height / size + 1e-9))
  const left = (width - cols * size) / 2
  const top = (height - rows * size) / 2
  const lines = Math.round(v.lines)
  const pieces: Point[][] = []
  const circles: Point[][] = []

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const at = (x: number, y: number): Point => ({ x: left + (col + x) * size, y: top + (row + y) * size })
      const flip = random() < 0.5
      const straight = random() * 100 < v.straight
      const hatched = random() * 100 < v.hatch
      const pads = random() * 100 < v.pads
      const swap = random() < 0.5
      if (straight) {
        for (let i = 0; i < lines; i++) {
          const t = (i + 0.5) / lines
          pieces.push(flip ? [at(t, 0), at(t, 1)] : [at(0, t), at(1, t)])
        }
        continue
      }
      // Two bundles cut off opposite corners. Mirrored tiles use the other two corners.
      const place = (x: number, y: number) => at(flip ? 1 - x : x, y)
      for (const far of [false, true]) {
        const corner = (x: number, y: number) => (far ? place(1 - x, 1 - y) : place(x, y))
        const special = far === swap
        for (let i = 0; i < lines; i++) {
          const t = (i + 0.5) / lines
          if (special && hatched) {
            // Lines run straight on to the middle, crossing each other on the way.
            pieces.push([corner(t, 0), corner(t, 1 - t)], [corner(0, t), corner(1 - t, t)])
          } else if (special && pads && i === lines - 1) {
            const radius = (0.32 / lines) * size
            for (let k = 0; k < lines; k++) {
              const along = (k + 0.5) / lines
              const centre = corner(along * t, (1 - along) * t)
              const ring: Point[] = []
              for (let step = 0; step <= 12; step++) {
                const angle = ((step % 12) / 12) * Math.PI * 2
                ring.push({ x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius })
              }
              circles.push(ring)
            }
          } else {
            pieces.push([corner(t, 0), corner(0, t)])
          }
        }
      }
    }
  }
  const [x1, y1, x2, y2] = [left, top, left + cols * size, top + rows * size]
  const frame = [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
    { x: x1, y: y1 },
  ]
  return [...joinEnds(pieces), ...circles, frame]
}
