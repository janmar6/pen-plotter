import { arc, box, line } from './draw-shapes'
import { lettering } from './lettering'
import { clipToPage, createRandom, joinEnds } from './pattern-tools'
import type { Point } from './scene-model'

export const SASHIKO_IDS = ['asanoha', 'seigaiha', 'shippo', 'kikko', 'higaki', 'yabane', 'masu', 'nowaki'] as const
export type SashikoId = (typeof SASHIKO_IDS)[number]

type Stitching = { id: SashikoId; name: string; draw: (w: number, h: number, u: number, random: () => number) => Point[][] }

const steps = (length: number, unit: number) => Array.from({ length: Math.ceil(length / unit) + 2 }, (_, i) => i - 1)

/** The old stitch patterns, each as the lines the thread follows. u is the size of one repeat. */
const STITCHES: Stitching[] = [
  {
    id: 'asanoha',
    name: 'Asanoha (hemp leaf)',
    draw: (w, h, u) => {
      const [paths, r, rise] = [[] as Point[][], u * 1.1, (u * 1.1 * Math.sqrt(3)) / 2]
      for (const j of steps(h, rise)) {
        for (const i of steps(w, r)) {
          const [x, y] = [(i + (Math.abs(j) % 2) / 2) * r, j * rise]
          const [a, b, c, d] = [{ x, y }, { x: x + r, y }, { x: x + r / 2, y: y + rise }, { x: x + r * 1.5, y: y + rise }]
          paths.push([a, b], [a, c], [b, c])
          for (const [p, q, o] of [[a, b, c], [b, d, c]]) {
            const m = { x: (p.x + q.x + o.x) / 3, y: (p.y + q.y + o.y) / 3 }
            paths.push([p, m], [q, m], [o, m])
          }
        }
      }
      return paths
    },
  },
  {
    id: 'seigaiha',
    name: 'Seigaiha (blue sea waves)',
    draw: (w, h, u) => {
      const [paths, r] = [[] as Point[][], u * 0.75]
      for (const j of steps(h + r, r / 2)) {
        for (const i of steps(w + r, r * 2)) {
          const [x, y] = [(i * 2 + (Math.abs(j) % 2)) * r, (j * r) / 2 + r / 2]
          for (const k of [1, 0.7, 0.4]) {
            // Only the part that the two scales in front leave free.
            const whole = arc(x, y, r * k, Math.PI, Math.PI * 2)
            const isFree = (p: Point) => [-1, 1].every((d) => Math.hypot(p.x - x - d * r, p.y - y - r / 2) > r - 0.01) && Math.hypot(p.x - x, p.y - y - r) > r - 0.01
            paths.push(whole.filter(isFree))
          }
        }
      }
      return paths
    },
  },
  {
    id: 'shippo',
    name: 'Shippo (seven treasures)',
    draw: (w, h, u) => {
      const [paths, r] = [[] as Point[][], u * 0.7]
      for (const j of steps(h, r)) {
        for (const i of steps(w, r)) if ((i + j) % 2 === 0) for (let q = 0; q < 4; q++) paths.push(arc(i * r, j * r, r, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2))
      }
      return paths
    },
  },
  {
    id: 'kikko',
    name: 'Kikko (tortoiseshell)',
    draw: (w, h, u) => {
      const [paths, r] = [[] as Point[][], u * 0.62]
      const wide = r * Math.sqrt(3)
      for (const j of steps(h, r * 1.5)) {
        for (const i of steps(w, wide)) {
          const [x, y] = [(i + (Math.abs(j) % 2) / 2) * wide, j * r * 1.5]
          const corner = (k: number, size: number) => ({ x: x + Math.sin((k * Math.PI) / 3) * size, y: y - Math.cos((k * Math.PI) / 3) * size })
          for (let k = 0; k < 6; k++) {
            if (k < 3) paths.push([corner(k, r), corner(k + 1, r)])
            paths.push([corner(k, r * 0.55), corner(k + 1, r * 0.55)])
          }
        }
      }
      return paths
    },
  },
  {
    id: 'higaki',
    name: 'Higaki (cypress fence)',
    draw: (w, h, u) => {
      const [paths, s] = [[] as Point[][], u * 0.36]
      // Slanted boards, three wide, laid like bricks in turn.
      for (const j of steps(h, s * 2)) {
        for (const i of steps(w + h, s * 4)) {
          const x = i * s * 4 + (Math.abs(j) % 2) * s * 2
          const y = j * s * 2
          const side = Math.abs(j) % 2 ? -1 : 1
          for (const k of [0, 1, 2]) paths.push(line(x + k * s * 1.33, y, x + k * s * 1.33 + side * s * 2, y + s * 2))
          paths.push(line(x, y, x + s * 4, y))
        }
      }
      return paths
    },
  },
  {
    id: 'yabane',
    name: 'Yabane (arrow feathers)',
    draw: (w, h, u) => {
      const [paths, s] = [[] as Point[][], u * 0.6]
      for (const i of steps(w, s)) {
        paths.push(line(i * s, 0, i * s, h))
        for (const j of steps(h + s, s * 0.35)) {
          if (((j % 6) + 6) % 6 > 3) continue
          const y = j * s * 0.35
          paths.push(i % 2 === 0 ? line(i * s, y, (i + 1) * s, y + s * 0.6) : line(i * s, y + s * 0.6, (i + 1) * s, y))
        }
      }
      return paths
    },
  },
  {
    id: 'masu',
    name: 'Masu (nested boxes)',
    draw: (w, h, u) => {
      const paths: Point[][] = []
      for (const j of steps(h, u)) {
        for (const i of steps(w, u)) {
          for (const k of [0.5, 0.33, 0.16]) {
            const [x, y, r] = [(i + 0.5) * u, (j + 0.5) * u, k * u]
            const c = [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]].map(([a, b]) => ({ x: x + a, y: y + b }))
            for (let n = 0; n < (k === 0.5 ? 2 : 4); n++) paths.push([c[n], c[n + 1]])
          }
        }
      }
      return paths
    },
  },
  {
    id: 'nowaki',
    name: 'Nowaki (grasses in the wind)',
    draw: (w, h, u) => {
      const [paths, r] = [[] as Point[][], u * 0.8]
      for (const j of steps(h + r, r * 0.8)) {
        for (const i of steps(w + r, r * 2)) {
          const [x, y] = [i * r * 2 + (Math.abs(j) % 2) * r, j * r * 0.8 + r]
          for (const k of [1, 0.78, 0.56, 0.34]) paths.push(arc(x + (1 - k) * r, y, r * k, Math.PI, Math.PI * 1.72))
        }
      }
      return paths
    },
  },
]

/** Running stitches along a line, with whole stitches at both ends. */
export function sew(path: Point[], stitch: number): Point[][] {
  const at = [0]
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y))
  const length = at[at.length - 1]
  if (!(length > stitch * 0.5)) return []
  const pitch = stitch * 1.55
  const count = Math.max(1, Math.round(length / pitch))
  const spot = (d: number) => {
    const i = Math.max(1, at.findIndex((a) => a >= d - 1e-9))
    const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1)
    return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t }
  }
  return Array.from({ length: count }, (_, i) => {
    const [a, b] = [((i + 0.18) * length) / count, ((i + 0.82) * length) / count]
    return [spot(a), ...path.filter((_, k) => at[k] > a + 0.05 && at[k] < b - 0.05), spot(b)]
  })
}

/** One-way stitching: every row starts up or down, and steps and crosses appear by themselves. */
function oneWay(w: number, h: number, stitch: number, random: () => number, isMirrored: boolean): Point[][] {
  const s = stitch * 1.15
  const [columns, rows] = [Math.max(1, Math.floor(w / s)), Math.max(1, Math.floor(h / s))]
  const [ox, oy] = [(w - columns * s) / 2, (h - rows * s) / 2]
  const bits = (n: number) => {
    const list = Array.from({ length: n + 1 }, () => (random() < 0.5 ? 0 : 1))
    return isMirrored ? list.map((_, i) => list[Math.min(i, n - i)]) : list
  }
  const [across, down] = [bits(rows), bits(columns)]
  const paths: Point[][] = []
  for (let j = 0; j <= rows; j++) for (let i = across[j]; i < columns; i += 2) paths.push(line(ox + (i + 0.08) * s, oy + j * s, ox + (i + 0.92) * s, oy + j * s))
  for (let i = 0; i <= columns; i++) for (let j = down[i]; j < rows; j += 2) paths.push(line(ox + i * s, oy + (j + 0.08) * s, ox + i * s, oy + (j + 0.92) * s))
  return paths
}

/** One pattern over a whole area, from its top left corner. */
export function sashikoPattern(id: SashikoId, width: number, height: number, unit: number): Point[][] {
  const lines = STITCHES.find((s) => s.id === id)!.draw(width, height, unit, () => 0.5)
  return joinEnds(lines.filter((path) => path.length > 1))
}

/** The one-stitch pattern over a whole area; every seed gives other steps and crosses. */
export function hitomezashi(width: number, height: number, stitch: number, seed: number): Point[][] {
  return oneWay(width, height, stitch, createRandom(seed), false)
}

/** A patched cloth, every patch sewn with another traditional pattern. */
export function sashiko(width: number, height: number, seed: number, v: Record<string, number>): Point[][] {
  const random = createRandom(seed)
  const paths: Point[][] = []
  type Patch = { x: number; y: number; w: number; h: number }
  let patches: Patch[] = [{ x: 0, y: 0, w: width, h: height }]
  // Always cut the largest patch, the long way.
  while (patches.length < Math.round(v.patches)) {
    patches.sort((a, b) => b.w * b.h - a.w * a.h)
    const [{ x, y, w, h }, ...rest] = patches
    const t = 0.34 + random() * 0.32
    const isSideways = w > h * (0.85 + random() * 0.3)
    patches = isSideways
      ? [...rest, { x, y, w: w * t, h }, { x: x + w * t, y, w: w * (1 - t), h }]
      : [...rest, { x, y, w, h: h * t }, { x, y: y + h * t, w, h: h * (1 - t) }]
  }
  patches.sort((a, b) => a.y - b.y || a.x - b.x)
  const order: number[] = []
  const kinds = STITCHES.length + 2
  while (order.length < patches.length) {
    const round = Array.from({ length: kinds }, (_, i) => i)
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[round[i], round[j]] = [round[j], round[i]]
    }
    order.push(...round)
  }
  patches.forEach(({ x, y, w, h }, i) => {
    const seam = 1
    const kind = order[i]
    const inner = { x: x + seam + 1.6, y: y + seam + 1.6, w: w - seam * 2 - 3.2, h: h - seam * 2 - 3.2 }
    paths.push(box(x + seam, y + seam, w - seam * 2, h - seam * 2))
    const label = v.names ? 4 : 0
    if (inner.w < 4 || inner.h - label < 4) return
    const roomy = inner.h - label
    const isOneWay = kind >= STITCHES.length
    const unit = v.size * (0.9 + random() * 0.25)
    const stitches = isOneWay
      ? oneWay(inner.w, roomy, v.stitch, random, kind === STITCHES.length)
      : clipToPage(STITCHES[kind].draw(inner.w, roomy, unit, random).filter((path) => path.length > 1), inner.w, roomy).flatMap((path) => sew(path, v.stitch))
    paths.push(...stitches.map((path) => path.map((p) => ({ x: p.x + inner.x, y: p.y + inner.y }))))
    if (!label) return
    const name = isOneWay ? 'Hitomezashi (one stitch)' : STITCHES[kind].name
    paths.push(...lettering(name, { x: x + w / 2, y: y + h - seam - 1.5, size: 1.9, align: 'middle', maxWidth: inner.w }))
  })
  return clipToPage(paths, width, height)
}
