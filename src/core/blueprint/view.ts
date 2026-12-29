import type { Point } from '../scene-model'
import { cross, dot, type Mesh, meshFromTriangles, minus, type Vec } from './mesh'

/** Where a view looks from: right and up on the page, and the direction towards the viewer. */
export type Direction = { right: Vec; up: Vec; toward: Vec }

const diagonal = Math.SQRT1_2
export const DIRECTIONS = {
  front: { right: [1, 0, 0], up: [0, 0, 1], toward: [0, -1, 0] },
  top: { right: [1, 0, 0], up: [0, 1, 0], toward: [0, 0, 1] },
  left: { right: [0, -1, 0], up: [0, 0, 1], toward: [-1, 0, 0] },
  corner: {
    right: [diagonal, -diagonal, 0],
    up: [1 / Math.sqrt(6), 1 / Math.sqrt(6), 2 / Math.sqrt(6)],
    toward: [-1 / Math.sqrt(3), -1 / Math.sqrt(3), 1 / Math.sqrt(3)],
  },
} satisfies Record<string, Direction>

export type Segment = [Point, Point]
export type Circle = { x: number; y: number; r: number; isHole: boolean }

/** Lines in mm of the model, with y pointing up. */
export type View = { visible: Segment[]; hidden: Segment[]; circles: Circle[]; cut: Segment[] }

export type ViewOptions = {
  /** Edges sharper than this many degrees are drawn. */
  edgeAngle: number
  showHidden: boolean
  /** Cut everything nearer to the viewer than this away. */
  cutAt?: number
}

/** Cuts off the side of the shape that's nearer than a plane, and returns where the material was cut. */
function cutMesh({ points, faces }: Mesh, toward: Vec, at: number): { mesh: Mesh | null; cuts: [Vec, Vec][] } {
  const corners: number[] = []
  const cuts: [Vec, Vec][] = []
  const height = points.map((p) => dot(p, toward) - at)
  // The same edge always gives exactly the same point, whichever triangle asks.
  const crossing = (a: number, b: number): Vec => {
    const [p, q] = a < b ? [a, b] : [b, a]
    const t = height[p] / (height[p] - height[q])
    return points[p].map((x, axis) => x + (points[q][axis] - x) * t) as Vec
  }
  for (let i = 0; i < faces.length; i += 3) {
    const ids = [faces[i], faces[i + 1], faces[i + 2]]
    const kept: Vec[] = []
    const cut: Vec[] = []
    for (let k = 0; k < 3; k++) {
      const [a, b] = [ids[k], ids[(k + 1) % 3]]
      if (height[a] <= 0) kept.push(points[a])
      if (height[a] <= 0 !== height[b] <= 0) {
        const p = crossing(a, b)
        kept.push(p)
        cut.push(p)
      }
    }
    for (let k = 2; k < kept.length; k++) {
      for (const p of [kept[0], kept[k - 1], kept[k]]) corners.push(p[0], p[1], p[2])
    }
    if (cut.length === 2) cuts.push([cut[0], cut[1]])
  }
  return { mesh: corners.length > 0 ? meshFromTriangles(corners) : null, cuts }
}

export function drawView(whole: Mesh, { right, up, toward }: Direction, options: ViewOptions): View {
  const { edgeAngle, showHidden, cutAt } = options
  const cutting = cutAt === undefined ? null : cutMesh(whole, toward, cutAt)
  const flat = (p: Vec): Point => ({ x: dot(p, right), y: dot(p, up) })
  const cut = (cutting?.cuts ?? []).map(([a, b]): Segment => [flat(a), flat(b)])
  const mesh = cutting ? cutting.mesh : whole
  const view: View = { visible: [], hidden: [], circles: [], cut }
  if (!mesh) return view

  const { points, faces } = mesh
  const count = faces.length / 3
  const xs = points.map((p) => dot(p, right))
  const ys = points.map((p) => dot(p, up))
  const zs = points.map((p) => dot(p, toward))
  const extent = (values: number[]) => values.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity])
  const [[minX, maxX], [minY, maxY], [minZ, maxZ]] = [xs, ys, zs].map(extent)
  const size = Math.max(maxX - minX, maxY - minY, maxZ - minZ)
  const [touch, deeper] = [size * 1e-6, size * 2e-4]

  const normals: Vec[] = []
  const edges = new Map<number, number[]>()
  for (let f = 0; f < count; f++) {
    const [a, b, c] = [faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2]]
    const n = cross(minus(points[b], points[a]), minus(points[c], points[a]))
    const length = Math.hypot(...n) || 1
    normals.push([n[0] / length, n[1] / length, n[2] / length])
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(p, q) * points.length + Math.max(p, q)
      const list = edges.get(key)
      if (list) list.push(f)
      else edges.set(key, [f])
    }
  }
  const slope = normals.map((n) => dot(n, toward))

  // Triangles sorted into squares of the page, to find quickly what lies in front of a line.
  const across = Math.max(1, Math.min(900, Math.ceil(Math.sqrt(count) * 1.2)))
  const cell = (size * 1.0001) / across || 1
  const squares: number[][] = Array.from({ length: across * across }, () => [])
  const column = (x: number) => Math.max(0, Math.min(across - 1, Math.floor((x - minX) / cell)))
  const line = (y: number) => Math.max(0, Math.min(across - 1, Math.floor((y - minY) / cell)))
  /** Left, right, bottom, top and nearest point of each triangle. */
  const box = new Float64Array(count * 5)
  for (let f = 0; f < count; f++) {
    if (Math.abs(slope[f]) < 1e-4) continue
    const ids = [faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2]]
    const [fx, fy] = [ids.map((i) => xs[i]), ids.map((i) => ys[i])]
    box.set([Math.min(...fx), Math.max(...fx), Math.min(...fy), Math.max(...fy), Math.max(...ids.map((i) => zs[i]))], f * 5)
    for (let r = line(Math.min(...fy) - touch); r <= line(Math.max(...fy) + touch); r++) {
      for (let c = column(Math.min(...fx) - touch); c <= column(Math.max(...fx) + touch); c++) {
        squares[r * across + c].push(f)
      }
    }
  }

  const checked = new Int32Array(count).fill(-1)
  let check = 0
  /** Which stretches of a line, from 0 to 1, lie behind something. */
  const covered = (p: number, q: number, own: number[], margin: number): [number, number][] => {
    const [ax, ay, az] = [xs[p], ys[p], zs[p]]
    const [dx, dy, dz] = [xs[q] - ax, ys[q] - ay, zs[q] - az]
    const [left0, right0] = [Math.min(ax, ax + dx) - touch, Math.max(ax, ax + dx) + touch]
    const [bottom0, top0] = [Math.min(ay, ay + dy) - touch, Math.max(ay, ay + dy) + touch]
    const lowest = Math.min(az, az + dz)
    const stretches: [number, number][] = []
    check++
    for (const f of own) checked[f] = check
    const pieces = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / cell))
    for (let piece = 0; piece < pieces; piece++) {
      const [x0, x1] = [ax + (dx * piece) / pieces, ax + (dx * (piece + 1)) / pieces]
      const [y0, y1] = [ay + (dy * piece) / pieces, ay + (dy * (piece + 1)) / pieces]
      for (let r = line(Math.min(y0, y1) - touch); r <= line(Math.max(y0, y1) + touch); r++) {
        for (let c = column(Math.min(x0, x1) - touch); c <= column(Math.max(x0, x1) + touch); c++) {
          for (const f of squares[r * across + c]) {
            if (checked[f] === check) continue
            checked[f] = check
            if (
              box[f * 5 + 4] < lowest ||
              box[f * 5] > right0 ||
              box[f * 5 + 1] < left0 ||
              box[f * 5 + 2] > top0 ||
              box[f * 5 + 3] < bottom0
            ) {
              continue
            }
            const ids = [faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2]]
            let [from, to] = [0, 1]
            // Keeps the part of the line where a value that changes evenly is above a limit.
            const keep = (start: number, change: number, limit: number) => {
              if (Math.abs(change) < 1e-15) {
                if (start < limit) to = -1
              } else if (change > 0) from = Math.max(from, (limit - start) / change)
              else to = Math.min(to, (limit - start) / change)
            }
            const spin = Math.sign(slope[f])
            for (let k = 0; k < 3 && from < to; k++) {
              const [a, b] = [ids[k], ids[(k + 1) % 3]]
              const [ex, ey] = [xs[b] - xs[a], ys[b] - ys[a]]
              const length = (Math.hypot(ex, ey) || 1) * spin
              keep((ex * (ay - ys[a]) - ey * (ax - xs[a])) / length, (ex * dy - ey * dx) / length, margin)
            }
            if (from >= to) continue
            const n = normals[f]
            const [nx, ny] = [dot(n, right) / slope[f], dot(n, up) / slope[f]]
            keep(zs[ids[0]] - (ax - xs[ids[0]]) * nx - (ay - ys[ids[0]]) * ny - az, -dx * nx - dy * ny - dz, deeper)
            if (from <= 0 && to >= 1) return [[0, 1]]
            if (from < to) stretches.push([from, to])
          }
        }
      }
    }

    // The cut face itself is solid too.
    if (cut.length > 0) {
      const marks = [0, 1]
      for (const [a, b] of cut) {
        const [ex, ey] = [b.x - a.x, b.y - a.y]
        const across = dx * ey - dy * ex
        if (Math.abs(across) < 1e-12) continue
        const t = ((a.x - ax) * ey - (a.y - ay) * ex) / across
        const s = ((a.x - ax) * dy - (a.y - ay) * dx) / across
        if (t > 0 && t < 1 && s > -0.001 && s < 1.001) marks.push(t)
      }
      marks.sort((a, b) => a - b)
      for (let i = 1; i < marks.length; i++) {
        const t = (marks[i - 1] + marks[i]) / 2
        if (az + dz * t > cutAt! - deeper) continue
        const [x, y] = [ax + dx * t, ay + dy * t]
        let isInside = false
        for (const [a, b] of cut) {
          if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) isInside = !isInside
        }
        if (isInside) stretches.push([marks[i - 1], marks[i]])
      }
    }
    return stretches.sort((a, b) => a[0] - b[0])
  }

  const sharp = Math.cos((edgeAngle * Math.PI) / 180)
  const level = new Map<number, number[]>()
  const seen = new Map<number, number>()
  const wall = new Map<number, number>()
  for (const [key, own] of edges) {
    const [p, q] = [Math.floor(key / points.length), key % points.length]
    const isSharp = own.length !== 2 || dot(normals[own[0]], normals[own[1]]) < sharp
    const isRim = own.length === 2 && slope[own[0]] > 1e-6 !== slope[own[1]] > 1e-6
    if (!isSharp && !isRim) continue
    const [dx, dy] = [xs[q] - xs[p], ys[q] - ys[p]]
    const length = Math.hypot(dx, dy)
    if (length < size * 1e-5) continue

    const part = (from: number, to: number): Segment => [
      { x: xs[p] + dx * from, y: ys[p] + dy * from },
      { x: xs[p] + dx * to, y: ys[p] + dy * to },
    ]
    let at = 0
    let shown = 0
    // The outline of something round has the next facets right beside it; those don't hide it.
    const margin = isSharp ? -touch : touch / 2
    for (const [from, to] of [...covered(p, q, own, margin), [1, 1]]) {
      if ((from - at) * length > size * 1e-4) {
        view.visible.push(part(at, from))
        shown += from - at
      }
      const start = Math.max(at, from)
      if (showHidden && (to - start) * length > size * 1e-4) view.hidden.push(part(start, to))
      at = Math.max(at, to)
    }
    if (isSharp && Math.abs(zs[p] - zs[q]) < deeper && !cutting) {
      for (const [a, b] of [[p, q], [q, p]]) {
        const list = level.get(a)
        if (list) list.push(b)
        else level.set(a, [b])
      }
      seen.set(key, shown)
      wall.set(key, own.reduce((best, f) => (Math.abs(slope[f]) < Math.abs(slope[best]) ? f : best)))
    }
  }

  // Closed loops of edges at one height that are all equally far from their middle are circles.
  const done = new Set<number>()
  for (const [first, next] of level) {
    if (done.has(first) || next.length !== 2) continue
    const loop = [first]
    done.add(first)
    for (let before = first, now = next[0]; now !== first; ) {
      const ways = level.get(now)
      if (!ways || ways.length !== 2 || done.has(now)) {
        loop.length = 0
        break
      }
      done.add(now)
      loop.push(now)
      ;[before, now] = [now, ways[0] === before ? ways[1] : ways[0]]
    }
    if (loop.length < 10) continue
    const x = loop.reduce((sum, i) => sum + xs[i], 0) / loop.length
    const y = loop.reduce((sum, i) => sum + ys[i], 0) / loop.length
    const radii = loop.map((i) => Math.hypot(xs[i] - x, ys[i] - y))
    const r = Math.max(...radii)
    if (r - Math.min(...radii) > r * 0.02) continue
    const keys = loop.map((p, i) => {
      const q = loop[(i + 1) % loop.length]
      return Math.min(p, q) * points.length + Math.max(p, q)
    })
    if (keys.reduce((sum, key) => sum + (seen.get(key) ?? 0), 0) < loop.length * 0.6) continue
    const n = normals[wall.get(keys[0])!]
    const [ox, oy] = [(xs[loop[0]] + xs[loop[1]]) / 2 - x, (ys[loop[0]] + ys[loop[1]]) / 2 - y]
    const isHole = dot(n, right) * ox + dot(n, up) * oy < 0
    if (view.circles.some((c) => Math.hypot(c.x - x, c.y - y) < r * 0.02 && Math.abs(c.r - r) < r * 0.02)) continue
    view.circles.push({ x, y, r, isHole })
  }
  return view
}
