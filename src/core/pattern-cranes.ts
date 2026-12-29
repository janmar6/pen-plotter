import { clipToPage, createNoise, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

/** Forward, up and to the side; the body is about one unit long. */
type Corner = [number, number, number]

/** A folded paper crane as flat triangles of paper. */
function craneFolds(wingLift: number): Corner[][] {
  const reach = Math.cos(wingLift) * 1.15
  const rise = Math.sin(wingLift) * 1.15
  const [beak, head, crown]: Corner[] = [[1.2, 0.6, 0], [0.96, 0.92, 0], [0.86, 0.72, 0]]
  const [keel, back, tail]: Corner[] = [[0, -0.3, 0], [0, 0.3, 0], [-1.12, 0.8, 0]]
  const folds: Corner[][] = []
  for (const side of [-1, 1]) {
    const flank: Corner = [0, 0.06, side * 0.2]
    const front: Corner = [0.42, 0.08, side * 0.06]
    const rear: Corner = [-0.42, 0.08, side * 0.06]
    const tip: Corner = [-0.12, 0.06 + rise, side * (0.2 + reach)]
    folds.push(
      // The body: below the wing, and the hump between the wings.
      [keel, front, flank],
      [keel, flank, rear],
      [back, front, flank],
      [back, flank, rear],
      // The wing, creased from its root to its tip.
      [front, tip, flank],
      [flank, tip, rear],
      // Neck and tail taper to a point, each creased along the middle.
      [[0.1, -0.24, 0], head, front],
      [front, head, [0.24, 0.16, 0]],
      [[-0.1, -0.24, 0], tail, rear],
      [rear, tail, [-0.24, 0.16, 0]],
    )
  }
  folds.push([head, beak, crown])
  return folds
}

type Pose = { x: number; y: number; size: number; yaw: number; tilt: number; pitch: number; wingLift: number }
/** `light` is brighter the more a piece of paper faces the light. */
type Facet = { outline: Point[]; depth: number; light: number }
export const IN_SHADE = 0.32

/** The crane's pieces of paper as seen on the page, nearest first. */
export function craneFacets({ x, y, size, yaw, tilt, pitch, wingLift }: Pose): Facet[] {
  const unit = size / 2.3
  const project = ([forward, up, aside]: Corner): Corner => {
    const across = forward * Math.cos(yaw) + aside * Math.sin(yaw)
    const near = aside * Math.cos(yaw) - forward * Math.sin(yaw)
    const height = up * Math.cos(pitch) - near * Math.sin(pitch)
    return [
      across * Math.cos(tilt) - height * Math.sin(tilt),
      height * Math.cos(tilt) + across * Math.sin(tilt),
      near * Math.cos(pitch) + up * Math.sin(pitch),
    ]
  }
  return craneFolds(wingLift)
    .map((outline) => {
      const corners = outline.map(project)
      const [a, b, c] = corners
      const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
      // The side of the paper that faces us, lit from the upper left.
      const facing = Math.sign(normal[2]) / (Math.hypot(...normal) || 1)
      const light =
        (normal[0] * -0.62 + normal[1] * 0.62 + normal[2] * 0.48) * facing
      return {
        outline: corners.map(([cx, cy]) => ({ x: x + cx * unit, y: y - cy * unit })),
        depth: corners.reduce((sum, corner) => sum + corner[2], 0) / corners.length,
        light,
      }
    })
    .sort((a, b) => b.depth - a.depth)
}

/** Lines across a triangle, parallel to its longest side. */
export function hatch([a, b, c]: Point[], gap: number): Point[][] {
  const sides: [Point, Point, Point][] = [[a, b, c], [b, c, a], [c, a, b]]
  const length = ([p, q]: Point[]) => Math.hypot(q.x - p.x, q.y - p.y)
  const [from, to, peak] = sides.reduce((best, side) => (length(side) > length(best) ? side : best))
  const base = length([from, to])
  const height = Math.abs((to.x - from.x) * (peak.y - from.y) - (to.y - from.y) * (peak.x - from.x)) / (base || 1)
  const lines: Point[][] = []
  const between = (p: Point, q: Point, t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
  for (let d = gap; d < height - gap * 0.4; d += gap) {
    const line = [between(from, peak, d / height), between(to, peak, d / height)]
    lines.push(lines.length % 2 ? line.reverse() : line)
  }
  return lines
}

type Shape = { outline: Point[]; minX: number; maxX: number; minY: number; maxY: number }
const SQUARE = 5
const squareAt = (x: number, y: number) => Math.floor(y / SQUARE) * 10_000 + Math.floor(x / SQUARE)

/** Everything drawn so far, which hides whatever comes after it. */
export class Cover {
  private readonly step = 0.4
  private readonly sea: Float64Array
  /** Pieces of paper by the squares of the page they touch. */
  private readonly squares = new Map<number, Shape[]>()

  constructor(width: number, height: number) {
    this.sea = new Float64Array(Math.ceil(width / this.step) + 2).fill(height + 1)
  }

  addWave(crest: (x: number) => number) {
    this.sea.forEach((y, i) => (this.sea[i] = Math.min(y, crest(i * this.step))))
  }

  addShape(outline: Point[]) {
    const xs = outline.map((p) => p.x)
    const ys = outline.map((p) => p.y)
    const shape = {
      outline,
      minX: Math.min(...xs) - 0.05,
      maxX: Math.max(...xs) + 0.05,
      minY: Math.min(...ys) - 0.05,
      maxY: Math.max(...ys) + 0.05,
    }
    for (let y = Math.floor(shape.minY / SQUARE); y <= Math.floor(shape.maxY / SQUARE); y++) {
      for (let x = Math.floor(shape.minX / SQUARE); x <= Math.floor(shape.maxX / SQUARE); x++) {
        const key = y * 10_000 + x
        const list = this.squares.get(key)
        if (list) list.push(shape)
        else this.squares.set(key, [shape])
      }
    }
  }

  hides({ x, y }: Point): boolean {
    const column = Math.max(0, Math.min(this.sea.length - 1.001, x / this.step))
    const i = Math.floor(column)
    if (y > this.sea[i] + (this.sea[i + 1] - this.sea[i]) * (column - i)) return true
    return (this.squares.get(squareAt(x, y)) ?? []).some((s) => {
      if (x < s.minX || x > s.maxX || y < s.minY || y > s.maxY) return false
      let isInside = false
      for (let k = 0, j = s.outline.length - 1; k < s.outline.length; j = k++) {
        const [a, b] = [s.outline[j], s.outline[k]]
        const [dx, dy] = [b.x - a.x, b.y - a.y]
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
        // Edges count as covered, so a fold shared by two pieces is drawn once.
        if (Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < 0.04) return true
        if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / dy) * dx) isInside = !isInside
      }
      return isInside
    })
  }

  /** The parts of a line that nothing covers. */
  visible(path: Point[]): Point[][] {
    const parts: Point[][] = []
    let part: Point[] = []
    let last = path[0]
    let wasHidden = this.hides(last)
    if (!wasHidden) part.push(last)
    const flush = () => {
      if (part.length > 1) parts.push(part)
      part = []
    }
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]]
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.4))
      for (let k = 1; k <= steps; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps }
        const isHidden = this.hides(p)
        if (isHidden !== wasHidden) {
          let [low, high] = [last, p]
          for (let n = 0; n < 7; n++) {
            const middle = { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 }
            if (this.hides(middle) === wasHidden) low = middle
            else high = middle
          }
          part.push(isHidden ? low : high)
          if (isHidden) flush()
        }
        if (!isHidden && k === steps) part.push(p)
        last = p
        wasHidden = isHidden
      }
    }
    flush()
    return parts
  }
}

export function cranes(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const noise = createNoise(seed)
  const cover = new Cover(width, height)
  const paths: Point[][] = []
  const draw = (path: Point[]) => paths.push(...cover.visible(path))
  const between = (from: number, to: number) => from + (to - from) * random()

  const shadeGap = v.shade > 0 ? 2.2 - v.shade * 0.016 : 0
  const drawCrane = (pose: Pose) => {
    for (const { outline, light } of craneFacets(pose)) {
      draw([...outline, outline[0]])
      // On small cranes the lines would run together.
      if (light < IN_SHADE && shadeGap > 0 && pose.size > shadeGap * 18) hatch(outline, shadeGap).forEach(draw)
      cover.addShape(outline)
    }
  }

  const horizon = height * (v.sky / 100)
  /** 0 at the horizon, 1 at the front. */
  const scaleAt = (depth: number) => 0.4 + 0.6 * depth
  const depths: number[] = []
  for (let y = height; y > horizon; ) {
    const depth = (y - horizon) / (height - horizon)
    depths.push(depth)
    y -= Math.max(3, (v.waveHeight * 0.9 + 5) * scaleAt(depth))
  }
  depths.push(0)

  // Each crane gets a row, more of them where the sea is wider.
  const rows: number[] = depths.map(() => 0)
  for (let i = 0; i < Math.round(v.cranes); i++) {
    rows[Math.min(depths.length - 1, Math.floor(((i + random()) / v.cranes) * depths.length))]++
  }

  const afloat: Point[] = []
  // Front to back, so whatever is nearer hides the rest.
  depths.forEach((depth, row) => {
    const scale = scaleAt(depth)
    const level = horizon + (height - horizon) * depth
    const length = v.wavelength * scale
    const phase = random() * Math.PI * 2
    const swell = (x: number) => 0.75 + 0.5 * noise(x / (length * 1.7), row * 3.7)
    const crest = (x: number, sunk = 0) => {
      const a = (x / length) * Math.PI * 2 + phase + noise(x / (length * 2.2) + 50, row * 2.3) * 2.4
      // Narrow peaks and wide troughs, like real waves.
      const shape = (1 - Math.abs(Math.sin(a / 2))) ** 1.35 * 1.3 - 0.35
      const calm = Math.exp(-sunk / (v.waveHeight * 1.6 * scale + 1))
      return level + sunk - v.waveHeight * scale * swell(x) * shape * calm
    }
    const lineAt = (sunk: number) => {
      const line: Point[] = []
      const steps = Math.ceil(width / 0.6)
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * width
        line.push({ x, y: crest(x, sunk) })
      }
      return line
    }
    const deepest = v.waveHeight * 2 + 12
    for (let sunk = 0, k = 0; sunk < deepest; sunk += v.spacing * (0.6 + 0.4 * scale) * (1 + k * 0.12), k++) {
      const line = lineAt(sunk)
      draw(k % 2 ? line.reverse() : line)
    }
    cover.addWave((x) => crest(x))

    const size = v.size * scale
    for (let i = 0; i < rows[row]; i++) {
      // Of several free spots, the one furthest from the cranes already there.
      const room = (x: number) =>
        Math.min(...afloat.map((c) => Math.hypot((c.x - x) / size, ((c.y - level) / size) * 1.4)), 9)
      const spots = Array.from({ length: 12 }, () => width * between(0.06, 0.94))
      const x = spots.reduce((best, spot) => (room(spot) > room(best) ? spot : best))
      afloat.push({ x, y: level })
      const slope = Math.atan2(crest(x - size * 0.2) - crest(x + size * 0.2), size * 0.4)
      drawCrane({
        x,
        y: crest(x) - size * 0.05,
        size: size * between(0.88, 1.12),
        yaw: between(-0.75, 0.75) + (random() < 0.5 ? Math.PI : 0),
        tilt: slope * 0.6 + between(-0.08, 0.08),
        pitch: between(0.2, 0.4),
        wingLift: between(0.75, 1.15),
      })
    }
  })

  const flying = Math.round(v.flying)
  for (let i = 0; i < flying; i++) {
    const size = v.size * between(0.45, 0.75)
    drawCrane({
      x: ((i + between(0.25, 0.75)) / flying) * width,
      y: Math.max(size * 0.5, horizon * between(0.2, 0.75)),
      size,
      yaw: between(-0.9, 0.9) + (random() < 0.8 ? 0 : Math.PI),
      tilt: between(-0.05, 0.3),
      pitch: between(0.3, 0.6),
      wingLift: between(0.1, 0.6),
    })
  }

  if (v.sun > 0) {
    const r = v.sun / 2
    const centre = { x: width * between(0.3, 0.7), y: Math.max(r, horizon - r * 0.35) }
    draw(
      Array.from({ length: 121 }, (_, i) => {
        const a = (i / 120) * Math.PI * 2
        return { x: centre.x + Math.cos(a) * r, y: centre.y + Math.sin(a) * r }
      }),
    )
  }
  return clipToPage(paths, width, height)
}

export const PILE_SHAPES = ['Whole page', 'Rolling waves', 'The great wave']

/** Outlines after Hokusai's print, in its own 1920 × 1200 units. */
export const GREAT_WAVE = [
  [-200, 560], [0, 485], [160, 400], [290, 265], [420, 165], [560, 100], [700, 75], [810, 100], [930, 165],
  [985, 260], [1090, 310], [1150, 395], [1125, 490], [1060, 535], [960, 470], [880, 405], [805, 430], [768, 530],
  [775, 640], [835, 770], [910, 850], [1010, 915], [1120, 955], [1300, 965], [1500, 905], [1690, 775], [1800, 655],
  [1920, 520], [2120, 380], [2120, 4000], [-200, 4000],
]
/** The parts in shadow: the hollow of the wave, and the sides of the swells in front. */
const SHADOWS = [
  [
    [430, 320], [560, 240], [740, 215], [850, 330], [795, 430], [760, 530], [765, 640], [830, 770], [890, 840],
    [780, 780], [650, 690], [560, 760], [440, 830], [250, 740], [150, 640], [330, 590], [560, 570], [520, 440],
  ],
  [[1010, 930], [1300, 985], [1560, 920], [1800, 730], [1960, 590], [1960, 760], [1700, 960], [1400, 1080], [1130, 1040]],
  [[760, 960], [900, 1010], [1010, 1200], [820, 1200], [740, 1080]],
  [[20, 1060], [180, 1010], [340, 1040], [400, 1200], [420, 1400], [0, 1400]],
]
const FUJI = [[960, 960], [1090, 830], [1195, 722], [1236, 712], [1272, 726], [1370, 822], [1520, 965]]
const SNOW = [[1100, 820], [1135, 868], [1165, 815], [1200, 878], [1240, 812], [1275, 872], [1310, 815], [1368, 820]]

export function isInside(outline: number[][], x: number, y: number): boolean {
  let inside = false
  for (let k = 0, j = outline.length - 1; k < outline.length; j = k++) {
    const [[ax, ay], [bx, by]] = [outline[j], outline[k]]
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside
  }
  return inside
}

/** Nothing but paper cranes, piled up until no gap is left. */
export function cranePile(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const noise = createNoise(seed)
  const cover = new Cover(width, height)
  const paths: Point[][] = []
  const between = (from: number, to: number) => from + (to - from) * random()
  const draw = (path: Point[]) => {
    for (const part of cover.visible(path)) {
      let length = 0
      for (let i = 1; i < part.length; i++) length += Math.hypot(part[i].x - part[i - 1].x, part[i].y - part[i - 1].y)
      // Specks of a crane deep in the pile aren't worth lifting the pen for.
      if (length > 1) paths.push(part)
    }
  }

  const shape = Math.round(v.shape)
  // The print is wide. On a tall page it's stretched a little, with more pile below.
  const stretchX = width / 1920
  const stretchY = Math.min(height / 1200, stretchX * 1.5)
  const top = (height - 1200 * stretchY) * 0.5
  const inPrint = (outlines: number[][], x: number, y: number) =>
    isInside(outlines, x / stretchX, (y - top) / stretchY)

  const swell = Math.max(v.size * 1.6, height * 0.2)
  const crestAt = (x: number, row: number) => {
    const a = (x / (width * 0.62)) * Math.PI * 2 + row * 2.1 + seed + noise(x / width + 9, row * 3.3) * 1.5
    return height * 0.2 + row * swell - (1 - Math.abs(Math.sin(a / 2))) ** 1.3 * swell * 0.85
  }

  /** What the pile looks like at a spot: which wave it's in, how large and how dark the cranes are. */
  const pileAt = (x: number, y: number): { row: number; scale: number; tone: number } | null => {
    if (shape === 1) {
      if (y < crestAt(x, 0)) return null
      let row = 0
      while (y >= crestAt(x, row + 1) && row < 40) row++
      const depth = (y - crestAt(x, row)) / swell
      return { row, scale: 0.6 + (y / height) * 0.4, tone: Math.min(1, Math.max(0, depth * 1.5 - 0.25)) }
    }
    if (shape === 2) {
      if (!inPrint(GREAT_WAVE, x, y)) return null
      const isDark = SHADOWS.some((outline) => inPrint(outline, x, y))
      return { row: 0, scale: 0.5 + 0.35 * Math.max(0, Math.min(1, (y - top) / (1200 * stretchY))), tone: isDark ? 1 : 0 }
    }
    // White, shaded or dark paper, so each crane stands out from the ones around it.
    const paper = random()
    return { row: 0, scale: 1, tone: paper < 0.5 ? 0 : paper < 0.78 ? 0.4 : 1 }
  }

  const drawCrane = (pose: Pose, tone: number) => {
    const fine = 2.4 - v.shade * 0.015
    for (const { outline, light } of craneFacets(pose)) {
      draw([...outline, outline[0]])
      if (v.shade > 0) {
        const isShaded = light < IN_SHADE
        // In the shadow of a wave all paper is dark; in the light only the folds that face away.
        if (tone > 0.5) hatch(outline, isShaded ? fine * 0.5 : fine * 0.75).forEach(draw)
        else if (isShaded && tone > 0.2) hatch(outline, fine).forEach(draw)
      }
      cover.addShape(outline)
    }
  }
  const poseAt = (x: number, y: number, scale: number): Pose => ({
    x,
    y,
    size: v.size * scale * between(0.85, 1.15),
    // Mostly from the side, so head and tail stick out of the pile.
    yaw: between(-0.6, 0.6) + (random() < 0.5 ? Math.PI : 0),
    tilt: between(-0.35, 0.35),
    pitch: between(0.15, 0.5),
    wingLift: between(0.45, 1.15),
  })

  if (shape === 2) {
    // Spray: single cranes thrown off the tip of the wave.
    const thrown = Math.round(v.spray)
    for (let i = 0; i < thrown; i++) {
      const t = (i + random()) / thrown
      const x = (1130 + t * 640) * stretchX
      const y = top + (between(200, 480) + t * between(0, 220)) * stretchY
      drawCrane({ ...poseAt(x, y, between(0.45, 0.7) * (1 - t * 0.35)), wingLift: between(0.1, 0.6) }, 0)
    }
  }

  // The front of the pile: evenly scattered, the lowest ones nearest.
  const spots: { x: number; y: number; row: number; scale: number; tone: number; order: number }[] = []
  for (let tries = Math.round(((width * height) / v.size ** 2) * 60); tries > 0; tries--) {
    const [x, y] = [between(-0.1, 1.1) * width, between(0, 1) * (height + v.size * 0.5)]
    const pile = pileAt(x, y)
    if (!pile) continue
    const apart = v.size * pile.scale * 0.52
    // Rows may stand closer than neighbours, because heads and wings point up.
    if (spots.some((s) => Math.abs(s.x - x) < apart && Math.hypot(s.x - x, (s.y - y) * 1.35) < apart)) continue
    spots.push({ x, y, ...pile, order: pile.row * height * 4 + y })
  }
  spots.sort((a, b) => b.order - a.order)
  for (const { x, y, scale, tone } of spots) drawCrane(poseAt(x, y, scale), tone)

  // Then more cranes behind, wherever a patch of paper still shows through.
  const patch = v.size * 0.035
  const gaps: Point[] = []
  for (let y = patch; y < height; y += patch * 1.5) {
    for (let x = patch; x < width; x += patch * 1.5) gaps.push({ x, y })
  }
  for (let i = gaps.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[gaps[i], gaps[j]] = [gaps[j], gaps[i]]
  }
  for (const { x, y } of gaps) {
    const pile = pileAt(x, y)
    if (!pile) continue
    const around = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    if (around.some(([dx, dy]) => cover.hides({ x: x + dx * patch, y: y + dy * patch }))) continue
    drawCrane(poseAt(x, y, pile.scale), pile.tone)
  }

  if (shape === 2) {
    for (const line of [FUJI, SNOW]) draw(line.map(([x, y]) => ({ x: x * stretchX, y: top + y * stretchY })))
  }
  return clipToPage(paths, width, height)
}
