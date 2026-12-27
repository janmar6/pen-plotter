import type { Point } from './scene-model'

export type PatternKind = 'terrain' | 'ribbons' | 'flow'

/** Saved with the generated artwork so it can be reopened and adjusted. */
export type PatternSettings = {
  kind: PatternKind
  seed: number
  values: Record<string, number>
}

export type PatternParam = {
  key: string
  label: string
  min: number
  max: number
  step: number
  default: number
  unit?: string
}

type PatternDefinition = {
  label: string
  hint: string
  params: PatternParam[]
  generate: (width: number, height: number, seed: number, v: Record<string, number>) => Point[][]
}

/** Smooth 2D noise in roughly -1…1 (gradient noise on a shuffled lattice). */
function createNoise(seed: number): (x: number, y: number) => number {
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
function layeredNoise(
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

export const PATTERNS: Record<PatternKind, PatternDefinition> = {
  terrain: {
    label: 'Mountains',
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
    hint: 'Evenly spaced lines that follow invisible currents.',
    params: [
      { key: 'spacing', label: 'Line spacing', min: 0.8, max: 8, step: 0.1, default: 1.8, unit: 'mm' },
      { key: 'scale', label: 'Swirl size', min: 15, max: 250, step: 1, default: 80, unit: 'mm' },
      { key: 'swirl', label: 'Swirl strength', min: 0.2, max: 4, step: 0.1, default: 1.6 },
      { key: 'length', label: 'Line length', min: 5, max: 300, step: 1, default: 120, unit: 'mm' },
    ],
    generate: flow,
  },
}

export const PATTERN_KINDS = Object.keys(PATTERNS) as PatternKind[]

export function defaultPattern(kind: PatternKind, seed: number): PatternSettings {
  const values = Object.fromEntries(PATTERNS[kind].params.map((p) => [p.key, p.default]))
  return { kind, seed, values }
}

/** Paths in mm within a width × height area. The same settings always give the same result. */
export function generatePattern(
  { kind, seed, values }: PatternSettings,
  widthMm: number,
  heightMm: number,
): Point[][] {
  const definition = PATTERNS[kind]
  return definition.generate(widthMm, heightMm, seed, { ...defaultPattern(kind, seed).values, ...values })
}
