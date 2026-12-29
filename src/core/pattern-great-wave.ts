import { DIRECTIONS, OUTLINES, TONES } from './great-wave-data'
import { Cover, craneFacets, GREAT_WAVE, hatch, IN_SHADE, isInside } from './pattern-cranes'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

const [PRINT_WIDTH, PRINT_HEIGHT] = [1920, 1200]
const [TONE_COLUMNS, TONE_ROWS] = [480, 300]
const [TURN_COLUMNS, TURN_ROWS] = [96, 60]

type Print = { outlines: Point[][]; tones: Uint8Array; turns: Uint8Array }
let print: Print | null = null

const bytesOf = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

function readPrint(): Print {
  if (print) return print
  const packed = bytesOf(OUTLINES)
  let at = 0
  const next = () => {
    let [value, shift] = [0, 0]
    for (;;) {
      const byte = packed[at++]
      value |= (byte & 127) << shift
      if (byte < 128) return value & 1 ? -(value + 1) / 2 : value / 2
      shift += 7
    }
  }
  const outlines: Point[][] = []
  let [x, y] = [0, 0]
  while (at < packed.length) {
    outlines.push(Array.from({ length: next() }, () => ({ x: (x += next()), y: (y += next()) })))
  }
  const tones = new Uint8Array(TONE_COLUMNS * TONE_ROWS)
  let filled = 0
  for (const run of bytesOf(TONES)) {
    const length = (run & 31) + 1
    tones.fill(run >> 5, filled, filled + length)
    filled += length
  }
  print = { outlines, tones, turns: bytesOf(DIRECTIONS) }
  return print
}

/** Lines that run along with the water, closer together where the print is darker. */
function flowLines(
  { tones, turns }: Print,
  width: number,
  height: number,
  toPrint: (p: Point) => Point,
  spacing: number,
  random: () => number,
): Point[][] {
  /** Distance between lines at a spot, or 0 where the paper stays white. */
  const gapAt = (p: Point) => {
    if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return 0
    const { x, y } = toPrint(p)
    const column = Math.max(0, Math.min(TONE_COLUMNS - 1, Math.round(x / 4)))
    const row = Math.max(0, Math.min(TONE_ROWS - 1, Math.round(y / 4)))
    const tone = tones[row * TONE_COLUMNS + column]
    return tone < 3 ? 0 : spacing * [1, 1, 1, 3.4, 2.9, 2.2, 1.35, 1][tone]
  }
  const directionAt = (p: Point) => {
    const { x, y } = toPrint(p)
    const [u, v] = [x / 20 - 0.5, y / 20 - 0.5]
    const [column, row] = [Math.floor(u), Math.floor(v)]
    let [cos, sin] = [0, 0]
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = Math.max(0, Math.min(TURN_COLUMNS - 1, column + dx))
      const r = Math.max(0, Math.min(TURN_ROWS - 1, row + dy))
      const weight = (dx ? u - column : 1 - u + column) * (dy ? v - row : 1 - v + row)
      // Doubled, because a line has no front or back.
      const angle = (turns[r * TURN_COLUMNS + c] / 128) * Math.PI
      cos += Math.cos(angle) * weight
      sin += Math.sin(angle) * weight
    }
    return Math.atan2(sin, cos) / 2
  }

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
    let last = directionAt(p) + (way < 0 ? Math.PI : 0)
    for (let i = 0; i < 1500; i++) {
      let angle = directionAt(p)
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
      const angle = directionAt(path[i])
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

/** Cuts the corners off a traced line, twice, so it curves like a brush stroke. */
function rounded(path: Point[]): Point[] {
  for (let pass = 0; pass < 2 && path.length > 2; pass++) {
    const [first, last] = [path[0], path[path.length - 1]]
    const isLoop = first.x === last.x && first.y === last.y
    const cut: Point[] = isLoop ? [] : [first]
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]]
      // Long straight lines, like the title's frame, keep their corners.
      const t = Math.min(0.25, 5 / (Math.hypot(b.x - a.x, b.y - a.y) || 1))
      const at = (k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
      if (isLoop || i > 1) cut.push(at(t))
      if (isLoop || i < path.length - 1) cut.push(at(1 - t))
    }
    cut.push(isLoop ? cut[0] : last)
    path = cut
  }
  return path
}

/** Hokusai's wave in pen lines, with spray that turns into paper cranes. */
export function greatWave(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const between = (from: number, to: number) => from + (to - from) * random()
  const source = readPrint()

  // Fills the page; on a tall one the sides fall away.
  const scale = Math.max(width / PRINT_WIDTH, height / PRINT_HEIGHT)
  const left = (width - PRINT_WIDTH * scale) * (v.position / 100)
  const top = (height - PRINT_HEIGHT * scale) / 2
  const toPage = ({ x, y }: Point) => ({ x: left + x * scale, y: top + y * scale })
  const toPrint = ({ x, y }: Point) => ({ x: (x - left) / scale, y: (y - top) / scale })

  const cover = new Cover(width, height)
  const paths: Point[][] = []
  const draw = (path: Point[]) => paths.push(...cover.visible(path))

  // Foam breaks off the claws as drops, and the further it flies the more it is a bird.
  const birds: (Point & { size: number })[] = []
  const count = Math.round(v.cranes)
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const size = (44 + 150 * t ** 1.4) * (v.size / 100)
    for (let tries = 0; tries < 60; tries++) {
      const spread = 60 + 170 * t
      const x = 1190 + 640 * t + between(-60, 60)
      const y = 470 - 300 * Math.sin(t * 1.5) + between(-spread, spread)
      // Clear of the page's edge, the swell on the right and the birds already there.
      const p = toPage({ x, y })
      const room = size * scale * 0.5
      const isOff = p.x < room || p.x > width - room || p.y < room || y > 640 - Math.max(0, x - 1500) * 0.6
      if (isOff || birds.some((b) => Math.hypot(b.x - x, b.y - y) < (b.size + size) * 0.48)) continue
      birds.push({ x, y, size })
      break
    }
  }
  for (const { x, y, size } of birds) {
    const pose = {
      ...toPage({ x, y }),
      size: size * scale,
      yaw: between(-0.7, 0.7),
      tilt: between(0, 0.4),
      pitch: between(0.25, 0.6),
      wingLift: between(0.1, 0.9),
    }
    for (const { outline, light } of craneFacets(pose)) {
      draw([...outline, outline[0]])
      if (light < IN_SHADE && pose.size > 9) hatch(outline, 0.8).forEach(draw)
      cover.addShape(outline)
    }
  }
  const drops = Math.round(v.drops)
  for (let i = 0; i < drops; i++) {
    const t = random() ** 1.6
    const centre = toPage({ x: 800 + 620 * t + between(-20, 60), y: 620 + between(-190, 150) - 160 * t })
    const r = Math.max(0.2, between(1.5, 5) * scale)
    const { x, y } = toPrint(centre)
    if (isInside(GREAT_WAVE, x, y) || cover.hides(centre)) continue
    draw(Array.from({ length: 9 }, (_, k) => ({
      x: centre.x + Math.cos((k / 8) * Math.PI * 2) * r,
      y: centre.y + Math.sin((k / 8) * Math.PI * 2) * r,
    })))
  }

  for (const outline of source.outlines) draw(rounded(outline).map(toPage))
  if (v.shade > 0) {
    const spacing = 1.5 - v.shade * 0.01
    for (const line of flowLines(source, width, height, toPrint, spacing, random)) draw(line)
  }
  return clipToPage(paths, width, height)
}
