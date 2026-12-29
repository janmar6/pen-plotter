import { arc } from './draw-shapes'
import { lettering } from './lettering'
import { isInside } from './pattern-cranes'
import { clipToPage, createRandom, joinEnds } from './pattern-tools'
import type { Point } from './scene-model'

export const MAZE_SHAPES = ['The name', 'Page', 'Heart', 'Circle']

export type Maze = {
  columns: number
  rows: number
  /** Which squares belong to the maze. */
  isIn: (x: number, y: number) => boolean
  /** Open sides between squares, as "x,y,h" to the right and "x,y,v" downwards. */
  open: Set<string>
  start: [number, number]
  end: [number, number]
}

/** Every square can be reached in exactly one way. */
export function planMaze(columns: number, rows: number, isIn: Maze['isIn'], random: () => number): Maze {
  const walls: { x: number; y: number; isLevel: boolean; order: number }[] = []
  let squares: [number, number][] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (!isIn(x, y)) continue
      squares.push([x, y])
      for (const isLevel of [true, false]) {
        const [u, v] = isLevel ? [x + 1, y] : [x, y + 1]
        if (u >= columns || v >= rows || !isIn(u, v)) continue
        walls.push({ x, y, isLevel, order: random() })
      }
    }
  }
  // Take walls away in that order, but never where it would make a loop.
  const parent = Int32Array.from({ length: columns * rows }, (_, i) => i)
  const root = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const open = new Set<string>()
  walls.sort((a, b) => a.order - b.order)
  for (const { x, y, isLevel } of walls) {
    const [a, b] = [root(y * columns + x), root(isLevel ? y * columns + x + 1 : (y + 1) * columns + x)]
    if (a === b) continue
    parent[a] = b
    open.add(`${x},${y},${isLevel ? 'h' : 'v'}`)
  }
  // Corners that touch the rest nowhere are left out.
  const sizes = new Map<number, number>()
  for (const [x, y] of squares) sizes.set(root(y * columns + x), (sizes.get(root(y * columns + x)) ?? 0) + 1)
  const main = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0]
  const belongs = (x: number, y: number) => x >= 0 && y >= 0 && x < columns && y < rows && isIn(x, y) && root(y * columns + x) === main
  squares = squares.filter(([x, y]) => belongs(x, y))
  const start = squares[0] ?? [0, 0]
  return { columns, rows, isIn: belongs, open, start, end: squares[squares.length - 1] ?? [0, 0] }
}

/** The one way from start to end. */
export function solveMaze({ columns, open, start, end }: Maze): [number, number][] {
  const key = ([x, y]: [number, number]) => y * columns + x
  const from = new Map<number, [number, number] | null>([[key(start), null]])
  const queue = [start]
  for (const [x, y] of queue) {
    if (x === end[0] && y === end[1]) break
    const ways: [number, number, string][] = [[x + 1, y, `${x},${y},h`], [x - 1, y, `${x - 1},${y},h`], [x, y + 1, `${x},${y},v`], [x, y - 1, `${x},${y - 1},v`]]
    for (const [u, v, side] of ways) {
      if (!open.has(side) || from.has(key([u, v]))) continue
      from.set(key([u, v]), [x, y])
      queue.push([u, v])
    }
  }
  const path: [number, number][] = []
  for (let at: [number, number] | null | undefined = end; at; at = from.get(key(at))) path.unshift(at)
  return path
}

/** A maze in the shape of a name, a heart or the page. */
export function nameMaze(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const unit = Math.min(width, height) / 100
  const caption = texts.caption ? unit * 12 : 0
  const kind = Math.round(v.shape)
  const side = Math.min(width, height - caption)
  const area = kind > 1 ? { w: side, h: side } : { w: width, h: height - caption }
  const [columns, rows] = [Math.max(6, Math.floor(area.w / v.corridor)), Math.max(6, Math.floor(area.h / v.corridor))]
  const s = Math.min(area.w / columns, area.h / rows)
  const [left, top] = [(width - columns * s) / 2, (height - caption - rows * s) / 2]
  const heart = Array.from({ length: 120 }, (_, i) => {
    const t = (i / 120) * Math.PI * 2
    return [0.5 + (Math.sin(t) ** 3 * 16) / 32, 0.44 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 30]
  })

  const name = new Set<number>()
  const words = texts.name.split('\n').map((word) => word.trim().toUpperCase()).filter(Boolean)
  const isName = kind === 0 && words.length > 0
  if (isName) {
    // Fat letters: every square near a stroke. Each word fills the width, as long as all of them fit.
    const fill = (stroke: Point[], thick: number) => {
      for (let i = 1; i < stroke.length; i++) {
        const [a, b] = [stroke[i - 1], stroke[i]]
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 3) + 1
        for (let k = 0; k <= steps; k++) {
          const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps }
          for (let y = Math.floor(p.y - thick); y <= p.y + thick; y++) {
            for (let x = Math.floor(p.x - thick); x <= p.x + thick; x++) {
              if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= thick && x >= 0 && y >= 0 && x < columns && y < rows) name.add(y * columns + x)
            }
          }
        }
      }
    }
    const weight = 0.07 + v.weight / 700
    const measured = words.map((word) => {
      const strokes = lettering(word, { x: 0, y: 0, size: 1, spacing: weight * 2.1 })
      const xs = strokes.flat().map((p) => p.x)
      const [from, to] = [Math.min(...xs), Math.max(...xs)]
      return { strokes, from, wide: to - from + weight * 2 }
    })
    const gap = 0.42
    const sizes = measured.map(({ wide }) => (columns - 1) / wide)
    const total = sizes.reduce((sum, size) => sum + size, 0)
    const extra = weight * 2 + gap
    const fit = Math.min(1, (rows - 1) / (total * (1 + extra)))
    // Letters grow taller where there's room left.
    const stretch = Math.max(1, Math.min(2.1, (rows - 1) / (total * fit) - extra))
    const tall = total * (stretch + extra)
    let y = (rows - tall * fit) / 2
    const bars: { from: number; to: number; y: number }[] = []
    measured.forEach(({ strokes, from, wide }, i) => {
      const size = sizes[i] * fit
      const x = (columns - wide * size) / 2 + (weight - from) * size
      const base = y + (stretch + weight) * size
      for (const stroke of strokes) fill(stroke.map((p) => ({ x: x + p.x * size, y: base + p.y * size * stretch })), weight * size)
      // A bar under each word ties its letters together, so the way leads through all of them.
      const bar = Math.round(base + weight * size * 0.7)
      const ends = [Math.max(0, Math.floor((columns - wide * size) / 2)), Math.min(columns - 1, Math.ceil((columns + wide * size) / 2) - 1)]
      const deep = Math.max(2, Math.round(size * 0.1))
      for (let row = bar; row < Math.min(rows, bar + deep); row++) for (let c = ends[0]; c <= ends[1]; c++) name.add(row * columns + c)
      bars.push({ from: ends[0], to: ends[1], y: bar })
      y += size * (stretch + extra)
    })
    // And from each bar a way down into the next word.
    bars.slice(1).forEach((bar, i) => {
      const above = bars[i]
      for (const c of [Math.max(above.from, bar.from), Math.min(above.to, bar.to)]) {
        const isLeft = c === Math.max(above.from, bar.from)
        for (let row = above.y; row < bar.y; row++) {
          const spots = isLeft ? [c, c + 1] : [c - 1, c]
          if (row > above.y + 2 && spots.some((x) => name.has(row * columns + x))) break
          for (const x of spots) name.add(row * columns + x)
        }
      }
    })
  }
  const isIn = (x: number, y: number) => {
    if (isName) return name.has(y * columns + x)
    const [u, w] = [(x + 0.5) / columns, (y + 0.5) / rows]
    if (kind === 2) return isInside(heart, u, w)
    return kind !== 3 || Math.hypot(u - 0.5, w - 0.5) < 0.5
  }
  const maze = planMaze(columns, rows, isIn, createRandom(seed))
  const at = (x: number, y: number) => ({ x: left + x * s, y: top + y * s })

  // Walls as long straight lines, joined at the corners.
  const [sx, sy] = maze.start
  const [ex, ey] = maze.end
  const pieces: Point[][] = []
  const has = maze.isIn
  for (let y = 0; y <= rows; y++) {
    for (let x = 0, from = -1; x <= columns; x++) {
      const isGate = (x === sx && y === sy) || (x === ex && y === ey + 1)
      const isWall = x < columns && (has(x, y - 1) || has(x, y)) && !isGate && !(has(x, y - 1) && has(x, y) && maze.open.has(`${x},${y - 1},v`))
      if (isWall && from < 0) from = x
      if (!isWall && from >= 0) {
        pieces.push([at(from, y), at(x, y)])
        from = -1
      }
    }
  }
  for (let x = 0; x <= columns; x++) {
    for (let y = 0, from = -1; y <= rows; y++) {
      const isWall = y < rows && (has(x - 1, y) || has(x, y)) && !(has(x - 1, y) && has(x, y) && maze.open.has(`${x - 1},${y},h`))
      if (isWall && from < 0) from = y
      if (!isWall && from >= 0) {
        pieces.push([at(x, from), at(x, y)])
        from = -1
      }
    }
  }
  paths.push(...joinEnds(pieces))

  // An arrow goes in, a ring is where it comes out.
  const arrow = Math.min(s * 0.32, 1)
  const [into, out] = [at(sx + 0.5, sy + 0.5), at(ex + 0.5, ey + 0.5)]
  paths.push([{ x: into.x - arrow, y: into.y - arrow * 0.6 }, { x: into.x, y: into.y + arrow * 0.8 }, { x: into.x + arrow, y: into.y - arrow * 0.6 }])
  paths.push(arc(out.x, out.y, arrow * 0.8))
  if (v.solution) paths.push(solveMaze(maze).map(([x, y]) => at(x + 0.5, y + 0.5)))
  if (caption) paths.push(...lettering(texts.caption, { x: width / 2, y: height - unit * 1.5, size: unit * 5, align: 'middle', maxWidth: width, font: 'script' }))
  return clipToPage(paths, width, height)
}
