import { circuit } from './pattern-circuit'
import { cranePile, cranes, PILE_SHAPES } from './pattern-cranes'
import { readPlace, starMap } from './pattern-stars'
import { bookshelf } from './pattern-books'
import { dungeonMap } from './pattern-dungeon'
import { lyricRecord } from './pattern-record'
import { moonCalendar } from './pattern-moons'
import { gearTrain } from './pattern-gears'
import { routePoster } from './pattern-route'
import { readGpx, SAMPLE_ROUTE } from './route-file'
import { BOARDS, KEY_SETS, keyboardDrawing } from './pattern-keyboard'
import { BIKE_KINDS, bicycleDrawing, WHEELS } from './pattern-bicycle'
import { chessGame } from './pattern-chess'
import { readGame } from './chess-game'
import { islandMap } from './pattern-island'
import { MAZE_SHAPES, nameMaze } from './pattern-maze'
import { strapwork, TILINGS, WINDOWS } from './pattern-strapwork'
import { banknote, EMBLEMS } from './pattern-banknote'
import { celticKnot, KNOT_LAYOUTS } from './pattern-knot'
import { sashiko } from './pattern-sashiko'
import { cutawayRooms } from './pattern-rooms'
import { shellPlate } from './pattern-shells'
import { dotScreen } from './pattern-dots'
import { plant, SPECIES } from './pattern-plant'
import { greatWave } from './pattern-great-wave'
import { clipToPage, createNoise, createRandom, joinEnds, layeredNoise } from './pattern-tools'
import type { Point } from './scene-model'

export type PatternKind =
  | 'terrain'
  | 'ribbons'
  | 'flow'
  | 'contours'
  | 'moire'
  | 'lenses'
  | 'tiles'
  | 'spirograph'
  | 'pendulum'
  | 'plant'
  | 'circuit'
  | 'dots'
  | 'cranes'
  | 'pile'
  | 'wave'
  | 'stars'
  | 'books'
  | 'dungeon'
  | 'record'
  | 'moons'
  | 'gears'
  | 'route'
  | 'keyboard'
  | 'bicycle'
  | 'chess'
  | 'island'
  | 'maze'
  | 'strapwork'
  | 'knot'
  | 'sashiko'
  | 'banknote'
  | 'rooms'
  | 'shells'

/** Saved with the generated artwork so it can be reopened and adjusted. */
export type PatternSettings = {
  kind: PatternKind
  seed: number
  values: Record<string, number>
  texts?: Record<string, string>
}

export type PatternParam = {
  key: string
  label: string
  min: number
  max: number
  step: number
  default: number
  unit?: string
  /** Names to pick from in a menu; the value is the position in this list. */
  choices?: string[]
  /** Shown as a tick box; 1 is on. */
  isSwitch?: boolean
}

/** Something to type in, such as a name or a date. */
export type PatternText = {
  key: string
  label: string
  default: string
  kind?: 'text' | 'long' | 'datetime-local' | 'file'
  /** For a file: which ones, and how its text is turned into what's kept. */
  accept?: string
  read?: (text: string) => string
  /** Says what's wrong with the text, or null. */
  check?: (text: string) => string | null
}

export const PATTERN_GROUPS = ['Nature', 'Geometry', 'Japan', 'Personal', 'Technical', 'Games'] as const

type PatternDefinition = {
  label: string
  hint: string
  group: (typeof PATTERN_GROUPS)[number]
  params: PatternParam[]
  texts?: PatternText[]
  /** The same settings always give the same picture, so there's nothing to vary. */
  isFixed?: boolean
  generate: (
    width: number,
    height: number,
    seed: number,
    v: Record<string, number>,
    texts: Record<string, string>,
  ) => Point[][]
}

function terrain(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const noise = createNoise(seed)
  const stepX = 0.4
  const cols = Math.max(2, Math.ceil(width / stepX) + 1)
  const rows = Math.max(1, Math.floor(height / v.spacing) + 1)
  // Extra lines from below the page, so hills at the front edge aren't left hollow.
  const rowsBelow = Math.ceil(v.height / v.spacing)
  const sea = v.water / 100
  /** Highest point drawn so far in each column, starting at the page edge; anything lower is hidden. */
  const skyline = new Float64Array(cols).fill(height + 1e-9)
  const paths: Point[][] = []

  // Front to back, so nearer hills hide the ones behind them.
  for (let row = -rowsBelow; row < rows; row++) {
    const base = height - row * v.spacing
    // Peaks near the top would leave the page; lower them to fit.
    const amplitude = Math.min(v.height, base)
    const ys = new Float64Array(cols)
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * width
      // Distances into the page look foreshortened, so sample them further apart.
      const n = layeredNoise(noise, x / v.scale, (base * 1.7) / v.scale, 6, v.roughness)
      const level = Math.max(0, Math.min(1, 0.5 + n * 0.95))
      const land = Math.max(0, (level - sea) / (1 - sea))
      ys[c] = base - amplitude * land ** 1.4
    }

    let current: Point[] = []
    const flush = () => {
      if (current.length > 1) paths.push(current)
      current = []
    }
    for (let c = 0; c < cols; c++) {
      const x = (c / (cols - 1)) * width
      const above = skyline[c] - ys[c]
      const previousAbove = c > 0 ? skyline[c - 1] - ys[c - 1] : above
      if (c > 0 && above > 0 !== previousAbove > 0) {
        // Meet the hill in front exactly where the lines cross.
        const t = previousAbove / (previousAbove - above)
        const crossing = {
          x: x - (1 - t) * (width / (cols - 1)),
          y: ys[c - 1] + (ys[c] - ys[c - 1]) * t,
        }
        current.push(crossing)
      }
      if (above > 0) current.push({ x, y: ys[c] })
      else flush()
    }
    flush()
    for (let c = 0; c < cols; c++) skyline[c] = Math.min(skyline[c], ys[c])
  }
  return paths
}

function ribbons(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const noise = createNoise(seed)
  const alongX = width >= height
  const length = alongX ? width : height
  const across = alongX ? height : width
  const steps = Math.max(2, Math.ceil(length / 1.2))
  const count = Math.round(v.ribbons)
  const lines: number[][] = []
  let min = Infinity
  let max = -Infinity

  for (let r = 0; r < count; r++) {
    const lane = count === 1 ? 0 : (r / (count - 1) - 0.5) * 0.45
    for (let l = 0; l < v.lines; l++) {
      const s = v.lines > 1 ? l / (v.lines - 1) - 0.5 : 0
      const line: number[] = []
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * (length / v.wavelength)
        const centre = lane + noise(t * 0.55, r * 7.7 + 3) * 0.4
        const breadth = 0.05 + 0.2 * (0.5 + 0.5 * noise(t * 0.7 + 40, r * 5.3)) * (v.width / 50)
        // A sheet seen edge-on: its phase turns along the page, which makes it twist.
        const turn = noise(t * 0.45 + 80, r * 3.1) * Math.PI * v.twist
        const drift = noise(t * 0.8 + 120, s * 1.6 + r * 11) * 0.1
        const y = centre + breadth * Math.sin(turn + s * Math.PI * 1.3) + drift
        line.push(y)
        min = Math.min(min, y)
        max = Math.max(max, y)
      }
      lines.push(line)
    }
  }

  const scale = across / Math.max(1e-6, max - min)
  return lines.map((line) =>
    line.map((y, i) => {
      const a = (i / steps) * length
      const b = (y - min) * scale
      return alongX ? { x: a, y: b } : { x: b, y: a }
    }),
  )
}

/** Evenly spaced streamlines: each grows until it comes too close to another. */
function flow(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const noise = createNoise(seed)
  const gap = v.spacing
  const step = Math.min(0.5, gap / 2)
  const cols = Math.ceil(width / gap) + 1
  const rows = Math.ceil(height / gap) + 1
  const cells: Point[][] = Array.from({ length: cols * rows }, () => [])
  const cellOf = (p: Point) => Math.floor(p.y / gap) * cols + Math.floor(p.x / gap)
  const inside = (p: Point) => p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height

  const isFree = (p: Point, distance: number) => {
    const cx = Math.floor(p.x / gap)
    const cy = Math.floor(p.y / gap)
    for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) {
      for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) {
        for (const q of cells[y * cols + x]) {
          if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 < distance * distance) return false
        }
      }
    }
    return true
  }
  const angleAt = (p: Point) =>
    layeredNoise(noise, p.x / v.scale, p.y / v.scale, 2, 0.4) * Math.PI * v.swirl

  const grow = (start: Point, direction: 1 | -1) => {
    const points: Point[] = []
    let p = start
    while (points.length * step < v.length) {
      const angle = angleAt(p)
      p = {
        x: p.x + Math.cos(angle) * step * direction,
        y: p.y + Math.sin(angle) * step * direction,
      }
      if (!inside(p) || !isFree(p, gap * 0.6)) break
      points.push(p)
    }
    return points
  }

  const paths: Point[][] = []
  const queue: Point[] = [{ x: width / 2, y: height / 2 }]
  // Fallback seeds make sure areas the lines didn't reach still get filled.
  for (let y = gap / 2; y < height; y += gap) {
    for (let x = gap / 2; x < width; x += gap) queue.push({ x, y })
  }
  const next: Point[] = []
  let cursor = 0
  while (next.length > 0 || cursor < queue.length) {
    const start = next.pop() ?? queue[cursor++]
    if (!inside(start) || !isFree(start, gap * 0.98)) continue
    const path = [...grow(start, -1).reverse(), start, ...grow(start, 1)]
    if (path.length * step < Math.max(3, gap * 2)) continue
    paths.push(path)
    for (const p of path) cells[cellOf(p)].push(p)
    for (let i = 0; i < path.length; i += 8) {
      const angle = angleAt(path[i]) + Math.PI / 2
      for (const side of [gap, -gap]) {
        next.push({ x: path[i].x + Math.cos(angle) * side, y: path[i].y + Math.sin(angle) * side })
      }
    }
  }
  return paths
}

/** Height lines of a landscape seen from above, as on a hiking map. */
function contours(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const noise = createNoise(seed)
  const cols = Math.max(2, Math.ceil(width / 0.9))
  const rows = Math.max(2, Math.ceil(height / 0.9))
  const cellW = width / cols
  const cellH = height / rows
  const stride = cols + 1
  const levels = new Float64Array(stride * (rows + 1))
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const n = layeredNoise(noise, (c * cellW) / v.scale, (r * cellH) / v.scale, 4, v.detail)
      // The tiny shift keeps heights off whole numbers, where lines would touch grid corners.
      levels[r * stride + c] = n * v.lines + 1e-7
    }
  }

  const byLevel = new Map<number, Point[][]>()
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const corners = [
        { x: c, y: r, h: levels[r * stride + c] },
        { x: c + 1, y: r, h: levels[r * stride + c + 1] },
        { x: c + 1, y: r + 1, h: levels[(r + 1) * stride + c + 1] },
        { x: c, y: r + 1, h: levels[(r + 1) * stride + c] },
      ]
      const heights = corners.map((p) => p.h)
      const highest = Math.max(...heights)
      for (let level = Math.ceil(Math.min(...heights)); level <= highest; level++) {
        const crossings: Point[] = []
        for (let i = 0; i < 4; i++) {
          const a = corners[i]
          const b = corners[(i + 1) % 4]
          if (a.h > level === b.h > level) continue
          const t = (level - a.h) / (b.h - a.h)
          crossings.push({ x: (a.x + (b.x - a.x) * t) * cellW, y: (a.y + (b.y - a.y) * t) * cellH })
        }
        const pieces = byLevel.get(level) ?? []
        byLevel.set(level, pieces)
        for (let i = 0; i + 1 < crossings.length; i += 2) pieces.push([crossings[i], crossings[i + 1]])
      }
    }
  }
  return [...byLevel.keys()]
    .sort((a, b) => a - b)
    .flatMap((level) => joinEnds(byLevel.get(level)!))
    // Specks smaller than this are only ink dots on paper.
    .filter((path) => path.length > 5)
    .map((path) => path.map((p) => ({ x: Math.min(width, p.x), y: Math.min(height, p.y) })))
}

/** Sets of rings with shifted centres; where they overlap, new shapes appear. */
function moire(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const noise = createNoise(seed)
  const turn = random() * Math.PI * 2
  const layers = Math.round(v.layers)
  const paths: Point[][] = []
  for (let layer = 0; layer < layers; layer++) {
    const direction = turn + (layer / layers) * Math.PI * 2
    const cx = width / 2 + (Math.cos(direction) * v.shift) / 2
    const cy = height / 2 + (Math.sin(direction) * v.shift) / 2
    const reach = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) + v.wobble
    for (let radius = v.spacing; radius < reach; radius += v.spacing) {
      const steps = Math.max(24, Math.ceil((radius * Math.PI * 2) / 0.8))
      const ring: Point[] = []
      for (let i = 0; i <= steps; i++) {
        const angle = ((i % steps) / steps) * Math.PI * 2
        const x = Math.cos(angle)
        const y = Math.sin(angle)
        // Fades in from the centre, so the smallest rings stay round and never cross.
        const wave = noise(x * 1.3 + radius / 60 + layer * 31, y * 1.3 - layer * 17)
        const r = radius + wave * v.wobble * Math.min(1, radius / 40)
        ring.push({ x: cx + x * r, y: cy + y * r })
      }
      paths.push(ring)
    }
  }
  return clipToPage(paths, width, height)
}

/** Straight lines seen through round magnifying glasses. */
function lenses(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const placed: { x: number; y: number; r: number }[] = []
  for (let tries = 0; tries < 600 && placed.length < v.count; tries++) {
    // Later tries are smaller, so there's still room for them.
    const r = (v.size / 2) * (0.45 + 0.55 * random()) * (1 - tries / 900)
    const lens = { x: random() * width, y: random() * height, r }
    if (placed.every((o) => Math.hypot(o.x - lens.x, o.y - lens.y) > o.r + r)) placed.push(lens)
  }
  const steps = Math.max(2, Math.ceil(width / 0.5))
  const count = Math.max(1, Math.floor(height / v.spacing))
  const paths: Point[][] = []
  for (let line = 0; line <= count; line++) {
    const y = (line / count) * height
    const path: Point[] = []
    for (let i = 0; i <= steps; i++) {
      const p = { x: (i / steps) * width, y }
      const lens = placed.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < o.r)
      if (lens) {
        const from = Math.hypot(p.x - lens.x, p.y - lens.y) / lens.r
        const grow = (1 + v.bulge) / (1 + v.bulge * from)
        p.x = lens.x + (p.x - lens.x) * grow
        p.y = lens.y + (p.y - lens.y) * grow
      }
      path.push(p)
    }
    paths.push(line % 2 ? path.reverse() : path)
  }
  return clipToPage(paths, width, height)
}

/** Tiles with bundles of quarter circles, turned at random; the bundles join into woven loops. */
function tiles(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const size = Math.min(v.size, width, height)
  // Enough tiles to cover the page; the outer ones are cut at its edge.
  const cols = Math.ceil(width / size - 1e-9)
  const rows = Math.ceil(height / size - 1e-9)
  const left = (width - cols * size) / 2
  const top = (height - rows * size) / 2
  const lines = Math.round(v.lines)
  const pieces: Point[][] = []

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const turn = Math.floor(random() * 4)
      const arc = (corner: number, radius: number, from: number, to: number) => {
        const cx = corner === 1 || corner === 2 ? 1 : 0
        const cy = corner >= 2 ? 1 : 0
        const steps = Math.max(3, Math.ceil(((to - from) * radius * size) / 0.5))
        const points: Point[] = []
        for (let i = 0; i <= steps; i++) {
          const angle = from + ((to - from) * i) / steps + (corner * Math.PI) / 2
          points.push({
            x: left + (col + cx + Math.cos(angle) * radius) * size,
            y: top + (row + cy + Math.sin(angle) * radius) * size,
          })
        }
        pieces.push(points)
      }
      for (let i = 0; i < lines; i++) {
        const radius = (i + 0.5) / lines
        const quarter = Math.PI / 2
        arc(turn, radius, 0, quarter)
        // The bundle from the opposite corner passes underneath the first one.
        const reach = (1 + radius * radius) / (2 * Math.SQRT2 * radius)
        const under = (turn + 2) % 4
        if (reach >= 1) arc(under, radius, 0, quarter)
        else {
          const hidden = Math.acos(reach)
          arc(under, radius, 0, quarter / 2 - hidden)
          arc(under, radius, quarter / 2 + hidden, quarter)
        }
      }
    }
  }
  return clipToPage(joinEnds(pieces), width, height)
}

/** The toy with gears: a wheel rolling inside a ring, repeated at smaller sizes. */
function spirograph(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const petals = Math.round(v.petals)
  const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b))
  // Only wheels that share no divisor with the ring touch every petal before closing.
  const wheels = Array.from({ length: petals - 1 }, (_, i) => i + 1).filter((w) => divisor(petals, w) === 1)
  const middling = wheels.filter((w) => w > petals * 0.2 && w < petals * 0.7)
  const choices = middling.length > 0 ? middling : wheels
  const wheel = choices[Math.floor(random() * choices.length)]
  const ratio = wheel / petals
  const pen = (ratio * v.reach) / 100
  const start = random() * Math.PI * 2
  const rings = Math.round(v.rings)
  const outer = Math.min(width, height) / 2
  const paths: Point[][] = []
  for (let ring = 0; ring < rings; ring++) {
    const scale = (outer * (1 - (ring / rings) * 0.75)) / (1 - ratio + pen)
    const turn = start + (ring * v.twist * Math.PI) / 180
    const steps = Math.ceil(petals * 60 + wheel * 60)
    const path: Point[] = []
    for (let i = 0; i <= steps; i++) {
      const t = ((i % steps) / steps) * Math.PI * 2 * wheel
      const roll = ((1 - ratio) / ratio) * t
      path.push({
        x: width / 2 + ((1 - ratio) * Math.cos(t + turn) + pen * Math.cos(turn - roll)) * scale,
        y: height / 2 + ((1 - ratio) * Math.sin(t + turn) + pen * Math.sin(turn - roll)) * scale,
      })
    }
    paths.push(path)
  }
  return paths
}

/** A pen hanging from swinging pendulums that slowly come to rest: one unbroken line. */
function pendulum(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const swing = (speed: number, size: number) => {
    // Slightly off a whole ratio, so every round lands beside the last one.
    const rate = speed + (random() < 0.5 ? -1 : 1) * v.drift * 0.001 * (0.5 + random())
    const phase = random() * Math.PI * 2
    return (t: number) => size * Math.sin(rate * t + phase)
  }
  const across = [swing(Math.round(v.across), 1), swing(1, 0.5)]
  const down = [swing(Math.round(v.down), 1), swing(1, 0.5)]
  const steps = Math.round(v.rounds * 60 * Math.max(v.across, v.down))
  const raw: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * v.rounds * Math.PI * 2
    const fade = Math.exp((-i / steps) * v.fade)
    raw.push({
      x: across.reduce((sum, f) => sum + f(t), 0) * fade,
      y: down.reduce((sum, f) => sum + f(t), 0) * fade,
    })
  }
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of raw) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const scale = Math.min(width / (maxX - minX), height / (maxY - minY))
  return [
    raw.map((p) => ({
      x: width / 2 + (p.x - (minX + maxX) / 2) * scale,
      y: height / 2 + (p.y - (minY + maxY) / 2) * scale,
    })),
  ]
}

export const PATTERNS: Record<PatternKind, PatternDefinition> = {
  terrain: {
    label: 'Mountains',
    group: 'Nature',
    hint: 'Stacked lines over a landscape, with flat water in the low parts.',
    params: [
      { key: 'spacing', label: 'Line spacing', min: 0.6, max: 5, step: 0.1, default: 1.5, unit: 'mm' },
      { key: 'height', label: 'Peak height', min: 5, max: 150, step: 1, default: 60, unit: 'mm' },
      { key: 'scale', label: 'Mountain size', min: 20, max: 250, step: 1, default: 90, unit: 'mm' },
      { key: 'roughness', label: 'Roughness', min: 0.1, max: 0.8, step: 0.01, default: 0.45 },
      { key: 'water', label: 'Water', min: 0, max: 80, step: 1, default: 45, unit: '%' },
    ],
    generate: terrain,
  },
  ribbons: {
    label: 'Ribbons',
    group: 'Geometry',
    hint: 'Sheets of lines that bunch up, twist and cross.',
    params: [
      { key: 'lines', label: 'Lines per ribbon', min: 10, max: 150, step: 1, default: 50 },
      { key: 'ribbons', label: 'Ribbons', min: 1, max: 6, step: 1, default: 3 },
      { key: 'width', label: 'Ribbon width', min: 10, max: 150, step: 1, default: 70, unit: '%' },
      { key: 'wavelength', label: 'Wave length', min: 20, max: 200, step: 1, default: 65, unit: 'mm' },
      { key: 'twist', label: 'Twist', min: 0, max: 5, step: 0.1, default: 2 },
    ],
    generate: ribbons,
  },
  flow: {
    label: 'Flow field',
    group: 'Nature',
    hint: 'Evenly spaced lines that follow invisible currents.',
    params: [
      { key: 'spacing', label: 'Line spacing', min: 0.8, max: 8, step: 0.1, default: 1.8, unit: 'mm' },
      { key: 'scale', label: 'Swirl size', min: 15, max: 250, step: 1, default: 80, unit: 'mm' },
      { key: 'swirl', label: 'Swirl strength', min: 0.2, max: 4, step: 0.1, default: 1.6 },
      { key: 'length', label: 'Line length', min: 5, max: 300, step: 1, default: 120, unit: 'mm' },
    ],
    generate: flow,
  },
  contours: {
    label: 'Contours',
    group: 'Nature',
    hint: 'Height lines of hills and valleys, like a hiking map.',
    params: [
      { key: 'lines', label: 'Height steps', min: 4, max: 60, step: 1, default: 22 },
      { key: 'scale', label: 'Hill size', min: 20, max: 250, step: 1, default: 85, unit: 'mm' },
      { key: 'detail', label: 'Roughness', min: 0, max: 0.6, step: 0.01, default: 0.25 },
    ],
    generate: contours,
  },
  moire: {
    label: 'Moiré',
    group: 'Geometry',
    hint: 'Overlapping rings that make new shapes where they cross.',
    params: [
      { key: 'spacing', label: 'Ring spacing', min: 0.8, max: 8, step: 0.1, default: 2, unit: 'mm' },
      { key: 'layers', label: 'Ring sets', min: 1, max: 4, step: 1, default: 2 },
      { key: 'shift', label: 'Shift', min: 0, max: 120, step: 1, default: 24, unit: 'mm' },
      { key: 'wobble', label: 'Wobble', min: 0, max: 30, step: 0.5, default: 0, unit: 'mm' },
    ],
    generate: moire,
  },
  lenses: {
    label: 'Lenses',
    group: 'Geometry',
    hint: 'Straight lines bulging as if seen through glass balls.',
    params: [
      { key: 'spacing', label: 'Line spacing', min: 0.8, max: 8, step: 0.1, default: 2, unit: 'mm' },
      { key: 'count', label: 'Lenses', min: 1, max: 40, step: 1, default: 9 },
      { key: 'size', label: 'Largest lens', min: 10, max: 200, step: 1, default: 85, unit: 'mm' },
      { key: 'bulge', label: 'Bulge', min: 0, max: 5, step: 0.1, default: 1.8 },
    ],
    generate: lenses,
  },
  tiles: {
    label: 'Woven tiles',
    group: 'Geometry',
    hint: 'Randomly turned tiles whose arcs join into woven loops.',
    params: [
      { key: 'size', label: 'Tile size', min: 8, max: 80, step: 1, default: 26, unit: 'mm' },
      { key: 'lines', label: 'Lines per band', min: 1, max: 24, step: 1, default: 9 },
    ],
    generate: tiles,
  },
  spirograph: {
    label: 'Spirograph',
    group: 'Geometry',
    hint: 'A wheel rolling inside a ring. Each variation uses another wheel.',
    params: [
      { key: 'petals', label: 'Petals', min: 3, max: 90, step: 1, default: 37 },
      { key: 'reach', label: 'Pen reach', min: 10, max: 150, step: 1, default: 80, unit: '%' },
      { key: 'rings', label: 'Nested copies', min: 1, max: 12, step: 1, default: 3 },
      { key: 'twist', label: 'Turn per copy', min: 0, max: 45, step: 0.5, default: 5, unit: '°' },
    ],
    generate: spirograph,
  },
  pendulum: {
    label: 'Pendulum',
    group: 'Geometry',
    hint: 'One unbroken line from pendulums slowly coming to rest.',
    params: [
      { key: 'across', label: 'Swings across', min: 1, max: 7, step: 1, default: 2 },
      { key: 'down', label: 'Swings down', min: 1, max: 7, step: 1, default: 3 },
      { key: 'rounds', label: 'Rounds', min: 5, max: 150, step: 1, default: 35 },
      { key: 'drift', label: 'Drift', min: 0, max: 20, step: 0.5, default: 6 },
      { key: 'fade', label: 'Slowing down', min: 0, max: 5, step: 0.1, default: 1.6 },
    ],
    generate: pendulum,
  },
  plant: {
    label: 'Plant',
    group: 'Nature',
    hint: 'One rule repeated: every branch grows into a smaller copy of the plant.',
    params: [
      {
        key: 'species',
        label: 'Plant',
        min: 0,
        max: SPECIES.length - 1,
        step: 1,
        default: 0,
        choices: SPECIES.map((s) => s.label),
      },
      { key: 'iterations', label: 'Iterations', min: 0, max: 5, step: 1, default: 4 },
      { key: 'stages', label: 'Stages shown', min: 1, max: 6, step: 1, default: 5 },
      { key: 'spread', label: 'Branch spread', min: 40, max: 180, step: 1, default: 100, unit: '%' },
      { key: 'lean', label: 'Lean', min: -3, max: 3, step: 0.1, default: 1.3 },
      { key: 'wild', label: 'Irregularity', min: 0, max: 100, step: 1, default: 10, unit: '%' },
    ],
    generate: plant,
  },
  circuit: {
    label: 'Circuit',
    group: 'Geometry',
    hint: 'Bundles of parallel tracks, with solder dots and hatched corners.',
    params: [
      { key: 'size', label: 'Tile size', min: 6, max: 40, step: 0.5, default: 12, unit: 'mm' },
      { key: 'lines', label: 'Lines per bundle', min: 2, max: 14, step: 1, default: 7 },
      { key: 'straight', label: 'Straight tracks', min: 0, max: 100, step: 1, default: 35, unit: '%' },
      { key: 'hatch', label: 'Hatched corners', min: 0, max: 100, step: 1, default: 14, unit: '%' },
      { key: 'pads', label: 'Solder dots', min: 0, max: 100, step: 1, default: 20, unit: '%' },
    ],
    generate: circuit,
  },
  dots: {
    label: 'Dot screen',
    group: 'Geometry',
    hint: 'Round shapes built from dots, darker where two screens overlap.',
    params: [
      { key: 'spacing', label: 'Dot spacing', min: 1, max: 6, step: 0.1, default: 2.4, unit: 'mm' },
      { key: 'dot', label: 'Dot size', min: 0.3, max: 4, step: 0.1, default: 1.7, unit: 'mm' },
      { key: 'size', label: 'Shape size', min: 20, max: 100, step: 1, default: 78, unit: '%' },
      { key: 'dark', label: 'Dark areas', min: 0, max: 100, step: 1, default: 65, unit: '%' },
      { key: 'marks', label: 'Crosses and trails', min: 0, max: 100, step: 1, default: 60, unit: '%' },
    ],
    generate: dotScreen,
  },
  cranes: {
    label: 'Crane sea',
    group: 'Japan',
    hint: 'Origami cranes riding the waves, with a few in the air.',
    params: [
      { key: 'cranes', label: 'Cranes on the water', min: 0, max: 80, step: 1, default: 20 },
      { key: 'flying', label: 'Cranes in the air', min: 0, max: 12, step: 1, default: 3 },
      { key: 'size', label: 'Crane size', min: 12, max: 60, step: 1, default: 36, unit: 'mm' },
      { key: 'shade', label: 'Paper shading', min: 0, max: 100, step: 1, default: 75, unit: '%' },
      { key: 'waveHeight', label: 'Wave height', min: 0, max: 25, step: 0.5, default: 9, unit: 'mm' },
      { key: 'wavelength', label: 'Wave length', min: 15, max: 120, step: 1, default: 48, unit: 'mm' },
      { key: 'spacing', label: 'Line spacing', min: 0.8, max: 4, step: 0.1, default: 1.5, unit: 'mm' },
      { key: 'sky', label: 'Sky', min: 0, max: 60, step: 1, default: 26, unit: '%' },
      { key: 'sun', label: 'Sun size', min: 0, max: 80, step: 1, default: 40, unit: 'mm' },
    ],
    generate: cranes,
  },
  pile: {
    label: 'Crane pile',
    group: 'Japan',
    hint: 'Nothing but origami cranes, stacked until no paper shows.',
    params: [
      {
        key: 'shape',
        label: 'Shape',
        min: 0,
        max: PILE_SHAPES.length - 1,
        step: 1,
        default: 0,
        choices: PILE_SHAPES,
      },
      { key: 'size', label: 'Crane size', min: 12, max: 60, step: 1, default: 30, unit: 'mm' },
      { key: 'shade', label: 'Paper shading', min: 0, max: 100, step: 1, default: 75, unit: '%' },
      { key: 'spray', label: 'Cranes in the spray', min: 0, max: 40, step: 1, default: 14 },
    ],
    generate: cranePile,
  },
  wave: {
    label: 'Great wave',
    group: 'Japan',
    hint: "Hokusai's print in pen lines. The spray turns into paper cranes. Best on a sideways page.",
    params: [
      { key: 'shade', label: 'Darkness', min: 0, max: 100, step: 1, default: 85, unit: '%' },
      { key: 'cranes', label: 'Cranes', min: 0, max: 50, step: 1, default: 22 },
      { key: 'size', label: 'Crane size', min: 50, max: 200, step: 5, default: 100, unit: '%' },
      { key: 'drops', label: 'Drops', min: 0, max: 150, step: 1, default: 60 },
      { key: 'position', label: 'Part shown', min: 0, max: 100, step: 1, default: 55, unit: '%' },
    ],
    generate: greatWave,
  },
  stars: {
    label: 'Star map',
    group: 'Personal',
    hint: 'The real sky over a place at one moment, with the Moon and planets.',
    isFixed: true,
    texts: [
      { key: 'title', label: 'Title', default: 'The night we met' },
      { key: 'place', label: 'Place', default: 'Tallinn, Estonia' },
      {
        key: 'position',
        label: 'Latitude, longitude',
        default: '59.44, 24.75',
        check: (text) => (readPlace(text) ? null : 'Two numbers, like 59.44, 24.75'),
      },
      { key: 'time', label: 'Date and local time', default: '2024-08-12T23:30', kind: 'datetime-local' },
    ],
    params: [
      { key: 'zone', label: 'Hours ahead of UTC', min: -12, max: 14, step: 0.25, default: 3 },
      { key: 'faintest', label: 'Faintest stars', min: 2, max: 6, step: 0.1, default: 4.8 },
      { key: 'lines', label: 'Constellation lines', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'names', label: 'Star names', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'constellations', label: 'Constellation names', min: 0, max: 1, step: 1, default: 0, isSwitch: true },
      { key: 'ecliptic', label: 'Path of the planets', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: starMap,
  },
  books: {
    label: 'Bookshelf',
    group: 'Personal',
    hint: 'Your own favourite books, one title per line.',
    texts: [
      {
        key: 'titles',
        label: 'Books',
        kind: 'long',
        default:
          'Dune\nThe Hobbit\nEmma\nMoby-Dick\nDracula\nFrankenstein\nCrime and Punishment\nThe Odyssey\nTreasure Island\nJane Eyre\nThe Time Machine\nWar and Peace\nLittle Women\nDon Quixote\nMiddlemarch\nThe Trial\nWalden\nSolaris',
      },
      { key: 'caption', label: 'Caption', default: 'One more chapter' },
    ],
    params: [
      { key: 'shelves', label: 'Shelves', min: 1, max: 10, step: 1, default: 4 },
      { key: 'thickness', label: 'Book thickness', min: 4, max: 15, step: 0.5, default: 7, unit: 'mm' },
      { key: 'things', label: 'Plants and other things', min: 0, max: 100, step: 5, default: 50, unit: '%' },
      { key: 'dark', label: 'Dark covers', min: 0, max: 100, step: 5, default: 35, unit: '%' },
      { key: 'grain', label: 'Wood grain', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: bookshelf,
  },
  dungeon: {
    label: 'Dungeon map',
    group: 'Games',
    hint: 'A map for tabletop games. Every room can be reached; S marks a secret door.',
    texts: [
      { key: 'title', label: 'Title', default: 'The Sunken Crypt' },
      { key: 'note', label: 'Small print', default: 'ONE SQUARE = 5 FEET' },
    ],
    params: [
      { key: 'rooms', label: 'Rooms', min: 2, max: 40, step: 1, default: 14 },
      { key: 'square', label: 'Square size', min: 2.5, max: 12, step: 0.5, default: 4.5, unit: 'mm' },
      { key: 'rock', label: 'Width of the rock', min: 0, max: 4, step: 0.1, default: 1.2, unit: 'squares' },
      { key: 'grid', label: 'Floor grid', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'numbers', label: 'Room numbers', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: dungeonMap,
  },
  record: {
    label: 'Lyric record',
    group: 'Personal',
    hint: 'The words of a song as the groove of a record. Paste the lyrics; they always fill it.',
    isFixed: true,
    texts: [
      { key: 'title', label: 'Song', default: 'Auld Lang Syne' },
      { key: 'artist', label: 'By', default: 'Robert Burns' },
      {
        key: 'lyrics',
        label: 'Lyrics',
        kind: 'long',
        default:
          "Should auld acquaintance be forgot,\nand never brought to mind?\nShould auld acquaintance be forgot,\nand auld lang syne?\nFor auld lang syne, my jo,\nfor auld lang syne,\nwe'll tak' a cup o' kindness yet,\nfor auld lang syne.\nAnd surely ye'll be your pint-stoup!\nand surely I'll be mine!\nAnd we'll tak' a cup o' kindness yet,\nfor auld lang syne.",
      },
    ],
    params: [
      { key: 'largest', label: 'Largest letters', min: 1, max: 8, step: 0.1, default: 2.2, unit: 'mm' },
      { key: 'spacing', label: 'Line spacing', min: 1.3, max: 3, step: 0.05, default: 1.75 },
      { key: 'label', label: 'Label size', min: 15, max: 60, step: 1, default: 34, unit: '%' },
    ],
    generate: lyricRecord,
  },
  moons: {
    label: 'Moon calendar',
    group: 'Personal',
    hint: 'Every night of a year with the real Moon. Rays mark the full ones.',
    isFixed: true,
    texts: [{ key: 'title', label: 'Title (empty: the year)', default: '' }],
    params: [
      { key: 'year', label: 'Year', min: 1900, max: 2100, step: 1, default: 2027 },
      { key: 'size', label: 'Moon size', min: 40, max: 95, step: 1, default: 72, unit: '%' },
      { key: 'shade', label: 'Shading spacing', min: 0.25, max: 1, step: 0.05, default: 0.35, unit: 'mm' },
      { key: 'full', label: 'Mark full moons', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'south', label: 'Seen from the south', min: 0, max: 1, step: 1, default: 0, isSwitch: true },
    ],
    generate: moonCalendar,
  },
  gears: {
    label: 'Gear train',
    group: 'Technical',
    hint: 'Real gear teeth that mesh, so it would turn. The list gives turns for one turn of gear 1.',
    texts: [{ key: 'title', label: 'Title', default: 'Gear train' }],
    params: [
      { key: 'gears', label: 'Gears', min: 2, max: 40, step: 1, default: 14 },
      { key: 'module', label: 'Tooth size (module)', min: 0.8, max: 4, step: 0.1, default: 1.4, unit: 'mm' },
      { key: 'largest', label: 'Most teeth', min: 14, max: 90, step: 1, default: 44 },
      { key: 'numbers', label: 'Numbers', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'list', label: 'Parts list', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: gearTrain,
  },
  route: {
    label: 'Route',
    group: 'Personal',
    hint: 'A run, ride or hike from a GPX file. Strava, Garmin and most watches can export one.',
    isFixed: true,
    texts: [
      { key: 'route', label: 'Open GPX file', kind: 'file', accept: '.gpx', read: readGpx, default: SAMPLE_ROUTE },
      { key: 'title', label: 'Title', default: 'Island Half Marathon' },
      { key: 'subtitle', label: 'Place or name', default: 'Example route' },
    ],
    params: [
      { key: 'turn', label: 'Turn the map', min: -180, max: 180, step: 1, default: 20, unit: '°' },
      { key: 'above', label: 'Seen from above', min: 20, max: 90, step: 1, default: 40, unit: '°' },
      { key: 'height', label: 'Height of the hills', min: 0, max: 60, step: 1, default: 24, unit: '%' },
      { key: 'spacing', label: 'Line spacing', min: 0.4, max: 3, step: 0.05, default: 0.8, unit: 'mm' },
      { key: 'markers', label: 'Flag every', min: 0, max: 50, step: 1, default: 5, unit: 'km' },
      { key: 'profile', label: 'Height profile', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'pace', label: 'Speed as', min: 0, max: 1, step: 1, default: 0, choices: ['Time per km', 'km/h'] },
    ],
    generate: routePoster,
  },
  keyboard: {
    label: 'Keyboard',
    group: 'Technical',
    hint: 'A mechanical keyboard in true proportions, with one switch taken apart.',
    isFixed: true,
    texts: [
      { key: 'title', label: 'Name of the board', default: 'Daily driver' },
      { key: 'owner', label: 'Made for', default: 'Your name' },
      { key: 'space', label: 'On the space bar', default: '' },
    ],
    params: [
      { key: 'board', label: 'Size', min: 0, max: 3, step: 1, default: 1, choices: BOARDS },
      { key: 'letters', label: 'Letters', min: 0, max: 2, step: 1, default: 0, choices: KEY_SETS },
      { key: 'tilt', label: 'Typing angle', min: 0, max: 12, step: 1, default: 6, unit: '°' },
    ],
    generate: keyboardDrawing,
  },
  bicycle: {
    label: 'Bicycle',
    group: 'Technical',
    hint: "Copy the numbers from a bike's geometry table to draw that very frame. Best on a sideways page.",
    isFixed: true,
    texts: [
      { key: 'title', label: 'Name of the bike', default: 'Sunday Bike' },
      { key: 'owner', label: 'Made for', default: 'Your name' },
    ],
    params: [
      { key: 'bars', label: 'Bars', min: 0, max: 1, step: 1, default: 0, choices: BIKE_KINDS },
      { key: 'wheel', label: 'Wheels', min: 0, max: 3, step: 1, default: 0, choices: WHEELS.map((w) => w.label) },
      { key: 'stack', label: 'Stack', min: 480, max: 700, step: 1, default: 565, unit: 'mm' },
      { key: 'reach', label: 'Reach', min: 340, max: 520, step: 1, default: 387, unit: 'mm' },
      { key: 'head', label: 'Head angle', min: 62, max: 75, step: 0.1, default: 73, unit: '°' },
      { key: 'seat', label: 'Seat angle', min: 70, max: 79, step: 0.1, default: 73.5, unit: '°' },
      { key: 'seatTube', label: 'Seat tube', min: 380, max: 620, step: 1, default: 520, unit: 'mm' },
      { key: 'headTube', label: 'Head tube', min: 80, max: 230, step: 1, default: 145, unit: 'mm' },
      { key: 'chainstay', label: 'Chainstay', min: 395, max: 470, step: 1, default: 410, unit: 'mm' },
      { key: 'drop', label: 'Crank drop', min: 20, max: 85, step: 1, default: 70, unit: 'mm' },
      { key: 'offset', label: 'Fork offset', min: 35, max: 60, step: 1, default: 45, unit: 'mm' },
      { key: 'saddle', label: 'Saddle height', min: 550, max: 850, step: 1, default: 700, unit: 'mm' },
      { key: 'sizes', label: 'Sizes on the drawing', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: bicycleDrawing,
  },
  chess: {
    label: 'Chess game',
    group: 'Games',
    hint: 'A whole game at once: single lines are white, double lines black, crosses are captures.',
    isFixed: true,
    texts: [
      { key: 'title', label: 'Title', default: 'The Opera Game' },
      { key: 'players', label: 'Players (empty: from the game)', default: '' },
      {
        key: 'pgn',
        label: 'Game (PGN, from Lichess or Chess.com)',
        kind: 'long',
        default:
          '[White "Paul Morphy"]\n[Black "Duke Karl, Count Isouard"]\n[Date "1858"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
        check: (text) => {
          try {
            return readGame(text).moves.length > 0 ? null : 'Paste the moves of a game.'
          } catch (e) {
            return (e as Error).message
          }
        },
      },
    ],
    params: [
      { key: 'moves', label: 'Moves shown', min: 0, max: 100, step: 1, default: 100, unit: '%' },
      { key: 'curve', label: 'Curve of the moves', min: 0, max: 100, step: 1, default: 50, unit: '%' },
      { key: 'hatch', label: 'Dark squares, line spacing', min: 0.6, max: 4, step: 0.1, default: 1.2, unit: 'mm' },
      { key: 'pieces', label: 'Final position', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'score', label: 'List of moves', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'side', label: "Black's side", min: 0, max: 1, step: 1, default: 0, isSwitch: true },
    ],
    generate: chessGame,
  },
  island: {
    label: 'Fantasy island',
    group: 'Games',
    hint: 'A made-up island. Give it your own place names, one per line; the first gets the castle.',
    texts: [
      { key: 'title', label: 'Name (empty: made up)', default: '' },
      { key: 'note', label: 'Small print', default: 'Here be dragons' },
      { key: 'places', label: 'Places (empty: made up)', kind: 'long', default: '' },
    ],
    params: [
      { key: 'size', label: 'Land', min: 0, max: 100, step: 1, default: 50, unit: '%' },
      { key: 'rough', label: 'Broken coast', min: 0, max: 100, step: 1, default: 40, unit: '%' },
      { key: 'mountains', label: 'Mountains', min: 0, max: 100, step: 1, default: 45, unit: '%' },
      { key: 'woods', label: 'Woods', min: 0, max: 100, step: 1, default: 45, unit: '%' },
      { key: 'rivers', label: 'Rivers', min: 0, max: 8, step: 1, default: 3 },
      { key: 'towns', label: 'Towns', min: 0, max: 20, step: 1, default: 7 },
      { key: 'sea', label: 'Lines along the coast', min: 0, max: 8, step: 1, default: 4 },
    ],
    generate: islandMap,
  },
  maze: {
    label: 'Name maze',
    group: 'Personal',
    hint: 'A real maze with exactly one way through, in the shape of a name.',
    texts: [
      { key: 'name', label: 'Name, one word per line', kind: 'long', default: 'MILA\nLEO' },
      { key: 'caption', label: 'Caption', default: 'Can you find the way?' },
    ],
    params: [
      { key: 'shape', label: 'Shape', min: 0, max: 3, step: 1, default: 0, choices: MAZE_SHAPES },
      { key: 'corridor', label: 'Corridor width', min: 1, max: 8, step: 0.1, default: 1.8, unit: 'mm' },
      { key: 'weight', label: 'Letter thickness', min: 10, max: 100, step: 1, default: 50, unit: '%' },
      { key: 'solution', label: 'Draw the way through', min: 0, max: 1, step: 1, default: 0, isSwitch: true },
    ],
    generate: nameMaze,
  },
  strapwork: {
    label: 'Star strapwork',
    group: 'Geometry',
    hint: 'Interlaced stars like those on Moorish walls and doors. Every strap goes over, then under.',
    isFixed: true,
    params: [
      { key: 'tiling', label: 'Stars', min: 0, max: 3, step: 1, default: 2, choices: TILINGS },
      { key: 'window', label: 'Window', min: 0, max: 2, step: 1, default: 1, choices: WINDOWS },
      { key: 'size', label: 'Tile size', min: 5, max: 40, step: 0.5, default: 13, unit: 'mm' },
      { key: 'point', label: 'Sharpness', min: 35, max: 75, step: 1, default: 63, unit: '°' },
      { key: 'strap', label: 'Strap width', min: 0, max: 6, step: 0.1, default: 1.6, unit: 'mm' },
      { key: 'rings', label: 'Stars inside stars', min: 0, max: 8, step: 1, default: 2 },
      { key: 'lean', label: 'Turn', min: 0, max: 90, step: 1, default: 0, unit: '°' },
    ],
    generate: strapwork,
  },
  knot: {
    label: 'Celtic knot',
    group: 'Geometry',
    hint: 'Knotwork that goes over and under all the way round. The frame has room for names.',
    texts: [{ key: 'words', label: 'Words in the frame', kind: 'long', default: 'Aoife\n&\nRory' }],
    params: [
      { key: 'layout', label: 'Shape', min: 0, max: 2, step: 1, default: 0, choices: KNOT_LAYOUTS },
      { key: 'size', label: 'Knot size', min: 3, max: 16, step: 0.1, default: 6, unit: 'mm' },
      { key: 'band', label: 'Band width', min: 1, max: 5, step: 1, default: 2 },
      { key: 'breaks', label: 'Turns', min: 0, max: 80, step: 1, default: 30, unit: '%' },
      { key: 'strap', label: 'Strap width', min: 0, max: 100, step: 1, default: 55, unit: '%' },
      { key: 'vein', label: 'Line down the middle', min: 0, max: 1, step: 1, default: 0, isSwitch: true },
      { key: 'ground', label: 'Dark background', min: 0, max: 100, step: 1, default: 85, unit: '%' },
    ],
    generate: celticKnot,
  },
  sashiko: {
    label: 'Sashiko cloth',
    group: 'Japan',
    hint: 'A patched cloth, each patch sewn in another old Japanese stitch pattern. The pen lifts for every stitch.',
    params: [
      { key: 'patches', label: 'Patches', min: 1, max: 24, step: 1, default: 10 },
      { key: 'size', label: 'Pattern size', min: 6, max: 30, step: 0.5, default: 11, unit: 'mm' },
      { key: 'stitch', label: 'Stitch length', min: 1, max: 5, step: 0.1, default: 1.8, unit: 'mm' },
      { key: 'names', label: 'Names of the patterns', min: 0, max: 1, step: 1, default: 0, isSwitch: true },
    ],
    generate: sashiko,
  },
  banknote: {
    label: 'Play money',
    group: 'Personal',
    hint: 'Notes from a bank of your own, with the fine curves of real ones. Every note gets its own number.',
    texts: [
      { key: 'bank', label: 'Bank', default: 'THE BANK OF GRANDMA' },
      { key: 'value', label: 'Value', default: '10' },
      { key: 'unit', label: 'Of what', default: 'Big Hugs' },
      { key: 'promise', label: 'Small print', default: 'Payable to the bearer on demand, no questions asked' },
    ],
    params: [
      { key: 'notes', label: 'Notes on the sheet', min: 1, max: 5, step: 1, default: 3 },
      { key: 'emblem', label: 'Emblem', min: 0, max: 3, step: 1, default: 0, choices: EMBLEMS },
      { key: 'fineness', label: 'Fineness', min: 0, max: 100, step: 1, default: 50, unit: '%' },
    ],
    generate: banknote,
  },
  rooms: {
    label: 'Little rooms',
    group: 'Technical',
    hint: 'Furnished rooms with the front walls taken away. Knows kitchens, living rooms, bedrooms, bathrooms, studies and music rooms.',
    texts: [
      { key: 'title', label: 'Title', default: 'Home' },
      { key: 'rooms', label: 'Rooms, one per line', kind: 'long', default: 'Kitchen\nLiving room\nBedroom\nBathroom\nStudy\nMusic room' },
    ],
    params: [
      { key: 'shade', label: 'Shading (0 = none)', min: 0, max: 3, step: 0.1, default: 0.7, unit: 'mm' },
      { key: 'labels', label: 'Names under the rooms', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
      { key: 'cat', label: 'A cat somewhere', min: 0, max: 1, step: 1, default: 1, isSwitch: true },
    ],
    generate: cutawayRooms,
  },
  shells: {
    label: 'Shell plate',
    group: 'Nature',
    hint: 'A page from an old book of shells. Each one grows by the rule real shells follow, then gets engraved.',
    texts: [
      { key: 'title', label: 'Title', default: 'Seashells' },
      { key: 'plate', label: 'Under the title', default: 'Plate VII' },
    ],
    params: [
      { key: 'shells', label: 'Shells', min: 1, max: 9, step: 1, default: 6 },
      { key: 'line', label: 'Closest lines', min: 0.4, max: 1.5, step: 0.05, default: 0.55, unit: 'mm' },
      { key: 'darkness', label: 'Darkness', min: 0, max: 100, step: 1, default: 60, unit: '%' },
    ],
    generate: shellPlate,
  },
}

export const PATTERN_KINDS = Object.keys(PATTERNS) as PatternKind[]

export function defaultPattern(kind: PatternKind, seed: number): PatternSettings {
  const values = Object.fromEntries(PATTERNS[kind].params.map((p) => [p.key, p.default]))
  const texts = PATTERNS[kind].texts?.map((t) => [t.key, t.default])
  return { kind, seed, values, ...(texts && { texts: Object.fromEntries(texts) }) }
}

/** Paths in mm within a width × height area. The same settings always give the same result. */
export function generatePattern(
  { kind, seed, values, texts }: PatternSettings,
  widthMm: number,
  heightMm: number,
): Point[][] {
  const definition = PATTERNS[kind]
  const usual = defaultPattern(kind, seed)
  return definition.generate(
    widthMm,
    heightMm,
    seed,
    { ...usual.values, ...values },
    { ...usual.texts, ...texts },
  )
}
