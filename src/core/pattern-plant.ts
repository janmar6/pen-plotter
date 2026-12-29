import { textToPaths } from '@/fonts/hershey'
import { createRandom } from './pattern-tools'
import type { Point } from './scene-model'

/** How many panels stand in each row, for one to six stages. */
const LAYOUTS = [[1], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3]]
const DEGREE = Math.PI / 180

/** What a plant is drawn with. Each line grows on from its last point. */
type Pen = {
  paths: Point[][]
  /** Starts a new line at the end of another one. */
  sprout: (from: Point[]) => Point[]
  forward: (path: Point[], direction: number, distance: number) => void
  /** A number around 1, further off the more irregular the plant is. */
  vary: (amount: number) => number
  /** Scales every branching angle; 1 is the plant's natural shape. */
  spread: number
  lean: number
}

type Species = { label: string; grow: (pen: Pen, stem: Point[], iterations: number) => void }

/** A pointed leaf at the end of a line, drawn without lifting the pen. */
function leaf(path: Point[], direction: number, length: number) {
  const base = path[path.length - 1]
  const at = (along: number, aside: number): Point => ({
    x: base.x + (Math.sin(direction) * along + Math.cos(direction) * aside) * length,
    y: base.y - (Math.cos(direction) * along - Math.sin(direction) * aside) * length,
  })
  path.push(at(0.25, 0.17), at(0.55, 0.2), at(1, 0), at(0.55, -0.2), at(0.25, -0.17), base)
}

function feather(pen: Pen, stem: Point[], iterations: number) {
  const angle = 6.8 * pen.spread * DEGREE
  const branch = (path: Point[], direction: number, length: number, depth: number) => {
    if (depth === 0) {
      pen.forward(path, direction, length * pen.vary(0.6))
      return
    }
    for (let k = 5; k <= 7; k++) {
      pen.forward(path, direction, length * 0.24 * pen.vary(0.6))
      const node = [path[path.length - 1]]
      for (const turn of [k, 2 - k]) {
        const side = pen.sprout(node)
        branch(side, direction + turn * angle * pen.vary(0.8), length * 0.46 * pen.vary(0.6), depth - 1)
      }
      direction += pen.lean * angle * pen.vary(0.8)
    }
    branch(path, direction, length * 0.48, depth - 1)
  }
  branch(stem, 0, 100, iterations)
}

function fern(pen: Pen, stem: Point[], iterations: number) {
  // The tip keeps growing and leaves a pair of younger fronds behind at every step.
  const frond = (path: Point[], direction: number, age: number, step: number, bend: number, level: number) => {
    for (let left = age; left > 0; left--) {
      pen.forward(path, direction, step * pen.vary(0.4) * (0.45 + (0.55 * left) / age))
      direction += bend * pen.vary(0.8)
      const young = left - (level === 0 ? 4 : 2)
      if (level === 2 || young < 1) continue
      const node = [path[path.length - 1]]
      for (const side of [-1, 1]) {
        const out = direction + side * 62 * pen.spread * DEGREE * pen.vary(0.3)
        // Leaflets are short enough not to reach the next frond.
        frond(pen.sprout(node), out, young, step * (level === 0 ? 0.55 : 0.1), -side * 1.6 * DEGREE, level + 1)
      }
    }
  }
  if (iterations === 0) pen.forward(stem, 0, 10)
  else frond(stem, 0, 2 + iterations * 5, 10, pen.lean * 1.1 * DEGREE, 0)
}

/** Where a tree's branches leave the one they grow on: how far along, at what angle and how long. */
const BOUGHS = [
  [0.34, -52, 0.5],
  [0.46, 46, 0.52],
  [0.62, -40, 0.44],
  [0.76, 36, 0.38],
]

function tree(pen: Pen, stem: Point[], iterations: number) {
  const branch = (path: Point[], direction: number, length: number, depth: number, side: number) => {
    if (depth === 0) {
      pen.forward(path, direction, length * pen.vary(0.6))
      if (iterations > 0) leaf(path, direction, length * 0.8)
      return
    }
    let grown = 0
    for (const [along, angle, share] of BOUGHS) {
      pen.forward(path, direction, length * (along - grown) * pen.vary(0.6))
      grown = along
      const out = direction + side * angle * pen.spread * DEGREE * pen.vary(0.8)
      branch(pen.sprout(path), out, length * share * pen.vary(0.8), depth - 1, -side)
      direction += (side * Math.sign(-angle) * 5 + pen.lean) * DEGREE * pen.vary(1)
    }
    branch(path, direction, length * 0.32, depth - 1, side)
  }
  branch(stem, 0, 100, iterations, 1)
}

function parsley(pen: Pen, stem: Point[], iterations: number) {
  /** Thin stalks fanning out from one point, each with a smaller fan or a blossom. */
  const umbel = (path: Point[], direction: number, size: number, rings: number) => {
    const node = [path[path.length - 1]]
    const rays = rings > 1 ? 8 : 4
    for (let i = 0; i < rays; i++) {
      const aside = (i / (rays - 1)) * 2 - 1
      const ray = pen.sprout(node)
      const out = direction + aside * 58 * pen.spread * DEGREE * pen.vary(0.2)
      pen.forward(ray, out, size * (1 - 0.18 * aside * aside) * pen.vary(0.3))
      if (rings > 1) umbel(ray, out, size * 0.32, rings - 1)
      else {
        const { x, y } = ray[ray.length - 1]
        const r = 0.75
        for (let k = 0; k <= 8; k++) {
          const a = out + (k / 8) * Math.PI * 2
          ray.push({ x: x + Math.sin(out) * r - Math.sin(a) * r, y: y - Math.cos(out) * r + Math.cos(a) * r })
        }
      }
    }
  }
  const stalk = (path: Point[], direction: number, length: number, depth: number, side: number) => {
    const sway = pen.lean * 2 * DEGREE
    if (depth <= 1) {
      for (let i = 0; i < 4; i++) pen.forward(path, (direction += sway * 0.4), length * 0.25 * pen.vary(0.4))
      if (depth === 1) umbel(path, direction, 15, Math.min(2, iterations))
      return
    }
    pen.forward(path, direction, length * 0.45 * pen.vary(0.5))
    const out = direction + side * 38 * pen.spread * DEGREE * pen.vary(0.5)
    stalk(pen.sprout(path), out, length * 0.8 * pen.vary(0.5), depth - 1, -side)
    stalk(path, direction - side * 10 * DEGREE + sway, length * 0.85, depth - 1, -side)
  }
  stalk(stem, 0, 60, iterations, 1)
}

/** Rewrites every F by the rule, again and again, then walks along the result. */
const rewriting = (rule: string, angle: number, leaves: boolean) =>
  function (pen: Pen, stem: Point[], iterations: number) {
    const turn = angle * pen.spread * DEGREE
    const walk = (path: Point[], direction: number, depth: number): number => {
      if (depth === 0) {
        pen.forward(path, direction, pen.vary(0.6))
        return direction
      }
      const saved: [Point[], number][] = []
      for (const symbol of rule) {
        if (symbol === 'F') direction = walk(path, direction, depth - 1)
        else if (symbol === '+') direction += turn * pen.vary(0.8)
        else if (symbol === '-') direction -= turn * pen.vary(0.8)
        else if (symbol === '[') {
          saved.push([path, direction])
          path = pen.sprout(path)
        } else {
          if (leaves && depth === 1) leaf(path, direction, 1.5)
          ;[path, direction] = saved.pop()!
        }
      }
      return direction + pen.lean * 0.25 * DEGREE
    }
    const direction = walk(stem, 0, iterations)
    if (leaves && iterations > 0) leaf(stem, direction, 1.5)
  }

/** Saved drawings refer to these by position, so add new ones at the end. */
export const SPECIES: Species[] = [
  { label: 'Feather grass', grow: feather },
  { label: 'Fern', grow: fern },
  { label: 'Tree', grow: tree },
  { label: 'Cow parsley', grow: parsley },
  { label: 'Seaweed', grow: rewriting('FF-[-F+F+F]+[+F-F-F]', 22.5, false) },
  { label: 'Leafy bush', grow: rewriting('F[+F]F[-F]F', 25.7, true) },
]

/** Grows one plant from (0, 0) upwards. Main stems come out as long unbroken lines. */
function grow(iterations: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const stem: Point[] = [{ x: 0, y: 0 }]
  const paths = [stem]
  const pen: Pen = {
    paths,
    sprout: (from) => {
      const path = [from[from.length - 1]]
      paths.push(path)
      return path
    },
    forward: (path, direction, distance) => {
      const from = path[path.length - 1]
      path.push({ x: from.x + Math.sin(direction) * distance, y: from.y - Math.cos(direction) * distance })
    },
    vary: (amount) => 1 + ((random() - 0.5) * amount * v.wild) / 100,
    // Drawings saved before there were several plants have an angle in degrees instead.
    spread: (v.spread / 100) * ((v.angle ?? 6.8) / 6.8),
    lean: v.lean,
  }
  const species = SPECIES[Math.round(v.species)] ?? SPECIES[0]
  species.grow(pen, stem, iterations)
  return paths.filter((path) => path.length > 1)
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
  const stages = Math.min(iterations + 1, Math.round(v.stages))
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
