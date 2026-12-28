import { clipToPage } from '../pattern-tools'
import type { Point } from '../scene-model'

export type Path = [number, number][]
export type StoneTile = {
  /** Blocks per side before the pattern repeats. */
  span: number
  /** For each block of the tile: the stones' outlines, and shading along their undersides. */
  blocks: { outlines: Path[]; shading: Path[] }[]
}

/** Numbers that only depend on their place in the list, so walls look the same every time. */
const chance = (i: number) => {
  const x = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

/** The part of a convex shape on the near side of a line with outward normal (nx, ny). */
function cut(shape: Point[], nx: number, ny: number, limit: number): Point[] {
  const kept: Point[] = []
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length]
    const [a, b] = [p.x * nx + p.y * ny - limit, q.x * nx + q.y * ny - limit]
    if (a <= 0) kept.push(p)
    if (a < 0 !== b < 0) kept.push({ x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) })
  })
  return kept
}

/** Cuts off corners twice, which makes a polygon look round. */
function round(shape: Point[]): Point[] {
  let points = shape
  for (let n = 0; n < 2; n++) {
    points = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]
      return [0.25, 0.75].map((t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }))
    })
  }
  return points
}

const tiles = new Map<string, StoneTile>()

/**
 * Rounded stones of different sizes with a dark gap between them. Every stone gets the
 * area closest to its centre, made a little smaller. The tile repeats without seams.
 */
export function cobbleTile(blockMm: number, shadeGapMm: number): StoneTile {
  const stoneMm = Math.max(3.1, blockMm / 2.7)
  const span = blockMm > 6 ? 2 : 3
  const count = Math.max(4, Math.round(((span * blockMm) / stoneMm) ** 2))
  const key = [count, span, blockMm.toFixed(2), shadeGapMm.toFixed(2)].join()
  const known = tiles.get(key)
  if (known) return known

  let centres = Array.from({ length: count }, (_, i) => ({ x: chance(i * 2) * span, y: chance(i * 2 + 1) * span }))
  const cells = (inset: number) => {
    const everywhere = centres.flatMap((c) =>
      [-span, 0, span].flatMap((dx) => [-span, 0, span].map((dy) => ({ x: c.x + dx, y: c.y + dy }))),
    )
    return centres.map((c) => {
      let shape = [
        { x: c.x - span, y: c.y - span },
        { x: c.x + span, y: c.y - span },
        { x: c.x + span, y: c.y + span },
        { x: c.x - span, y: c.y + span },
      ]
      for (const other of everywhere) {
        const distance = Math.hypot(other.x - c.x, other.y - c.y)
        if (distance < 1e-9) continue
        const [nx, ny] = [(other.x - c.x) / distance, (other.y - c.y) / distance]
        shape = cut(shape, nx, ny, c.x * nx + c.y * ny + distance / 2 - inset)
      }
      return shape
    })
  }
  // Moving centres to the middle of their stone evens the sizes out; twice keeps some variety.
  for (let n = 0; n < 2; n++) {
    centres = cells(0).map((shape) => ({
      x: shape.reduce((sum, p) => sum + p.x, 0) / shape.length,
      y: shape.reduce((sum, p) => sum + p.y, 0) / shape.length,
    }))
  }

  const outlines: Point[][] = []
  const shading: Point[][] = []
  const gap = shadeGapMm / blockMm
  for (const shape of cells(0.27 / blockMm)) {
    if (shape.length < 3) continue
    const stone = round(shape)
    outlines.push([...stone, stone[0]])
    if (gap <= 0) continue
    const [low, high] = [Math.min(...stone.map((p) => p.y)), Math.max(...stone.map((p) => p.y))]
    for (let y = low + gap * 0.8; y < low + (high - low) * 0.6; y += gap) {
      const xs = stone.flatMap((p, i) => {
        const q = stone[(i + 1) % stone.length]
        return p.y < y !== q.y < y ? [p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)] : []
      })
      if (xs.length === 2) shading.push([{ x: Math.min(...xs), y }, { x: Math.max(...xs), y }])
    }
  }
  const inBlock = (paths: Point[][], column: number, row: number): Path[] => {
    const copies = paths.flatMap((path) =>
      [-span, 0, span].flatMap((dx) =>
        [-span, 0, span].map((dy) => path.map((p) => ({ x: p.x + dx - column, y: p.y + dy - row }))),
      ),
    )
    return clipToPage(copies, 1, 1)
      .filter((path) => path.length > 1)
      .map((path) => path.map((p): [number, number] => [p.x, p.y]))
  }
  const tile = {
    span,
    blocks: Array.from({ length: span * span }, (_, n) => {
      const [column, row] = [n % span, Math.floor(n / span)]
      return { outlines: inBlock(outlines, column, row), shading: inBlock(shading, column, row) }
    }),
  }
  if (tiles.size > 40) tiles.clear()
  tiles.set(key, tile)
  return tile
}
