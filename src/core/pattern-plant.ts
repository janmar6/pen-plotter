import { textToPaths } from '@/fonts/hershey'
import { createRandom } from './pattern-tools'
import type { Point } from './scene-model'

/** How many panels stand in each row, for one to five stages. */
const LAYOUTS = [[1], [1, 1], [2, 1], [2, 2], [3, 2]]

/** Grows one plant from (0, 0) upwards. Main stems come out as long unbroken lines. */
function grow(iterations: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const degree = Math.PI / 180
  const vary = (amount: number) => 1 + ((random() - 0.5) * amount * v.wild) / 100
  const paths: Point[][] = []

  const branch = (path: Point[], direction: number, length: number, depth: number) => {
    const forward = (distance: number) => {
      const from = path[path.length - 1]
      path.push({ x: from.x + Math.sin(direction) * distance, y: from.y - Math.cos(direction) * distance })
    }
    if (depth === 0) {
      forward(length * vary(0.6))
      return
    }
    for (let k = 5; k <= 7; k++) {
      forward(length * 0.24 * vary(0.6))
      const node = path[path.length - 1]
      for (const turn of [k, 2 - k]) {
        const side: Point[] = [node]
        paths.push(side)
        branch(side, direction + turn * v.angle * degree * vary(0.8), length * 0.46 * vary(0.6), depth - 1)
      }
      direction += v.lean * v.angle * degree * vary(0.8)
    }
    branch(path, direction, length * 0.48, depth - 1)
  }
  const stem: Point[] = [{ x: 0, y: 0 }]
  paths.push(stem)
  branch(stem, 0, 100, iterations)
  return paths
}

/** Scales a plant to fill a box, standing on its bottom edge. */
function fit(paths: Point[][], left: number, top: number, width: number, height: number): Point[][] {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const path of paths) {
    for (const p of path) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
  }
  const scale = Math.min(width / Math.max(1e-6, maxX - minX), height / Math.max(1e-6, maxY - minY))
  const dx = left + width / 2 - ((minX + maxX) / 2) * scale
  const dy = top + height - maxY * scale
  return paths.map((path) => path.map((p) => ({ x: p.x * scale + dx, y: p.y * scale + dy })))
}

export function plant(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const iterations = Math.round(v.iterations)
  const stages = Math.min(iterations, Math.round(v.stages))
  if (stages === 1) return fit(grow(iterations, seed, v), 0, 0, width, height)

  const gap = Math.min(width, height) * 0.05
  const layout = LAYOUTS[stages - 1]
  // Later stages have more to show, so the lower row is taller.
  const rowHeights = [0.42, 0.58].map((share) => (height - gap) * share)
  const paths: Point[][] = []
  let stage = iterations - stages + 1
  let top = 0
  layout.forEach((count, row) => {
    const w = (width - gap * (count - 1)) / count
    const h = rowHeights[row]
    for (let i = 0; i < count; i++, stage++) {
      const left = i * (w + gap)
      paths.push([
        { x: left, y: top },
        { x: left + w, y: top },
        { x: left + w, y: top + h },
        { x: left, y: top + h },
        { x: left, y: top },
      ])
      const pad = Math.min(w, h) * 0.07
      const text = Math.max(1.6, Math.min(3, w / 22))
      const label = textToPaths(`Iterations = ${stage}`, text)
      paths.push(...label.map((path) => path.map((p) => ({ x: p.x + left + pad / 2, y: p.y + top + pad / 2 }))))
      const room = text * 2 + pad / 2
      paths.push(...fit(grow(stage, seed, v), left + pad, top + room, w - pad * 2, h - room))
    }
    top += h + gap
  })
  return paths
}
