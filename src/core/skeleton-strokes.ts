import type { Point } from './scene-model'

/**
 * Turns a one-pixel-wide skeleton into pen strokes. Where lines meet, the straightest
 * continuation is followed, so an "x" becomes two strokes rather than four stubs.
 */

type Edge = { pixels: number[]; from: number; to: number }

const NO_NODE = -1

const NEIGHBOURS = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [-1, 1], [-1, -1], [1, -1],
]

function neighboursOf(p: number, on: Uint8Array, w: number, h: number): number[] {
  const x = p % w
  const y = (p - x) / w
  const out: number[] = []
  for (const [dx, dy] of NEIGHBOURS) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < w && ny < h && on[ny * w + nx]) out.push(ny * w + nx)
  }
  return out
}

export type SkeletonOptions = {
  /** Loose ends shorter than this are thinning artefacts. */
  spurPx: number
  /** Junctions joined by less than this are really one crossing. */
  bridgePx: number
  /** How far along a line its direction is measured. */
  directionPx: number
}

export function skeletonToStrokes(
  on: Uint8Array,
  w: number,
  h: number,
  { spurPx, bridgePx, directionPx }: SkeletonOptions,
): Point[][] {
  const toPoint = (p: number): Point => ({ x: p % w, y: Math.floor(p / w) })

  // Junction pixels that touch form one node.
  const nodeOf = new Int32Array(w * h).fill(NO_NODE)
  const parent: number[] = []
  const find = (n: number): number => (parent[n] === n ? n : (parent[n] = find(parent[n])))
  const nodePixels: number[][] = []
  const isJunction = new Uint8Array(w * h)
  for (let p = 0; p < on.length; p++) {
    if (on[p] && neighboursOf(p, on, w, h).length >= 3) isJunction[p] = 1
  }
  for (let p = 0; p < on.length; p++) {
    if (!isJunction[p] || nodeOf[p] !== NO_NODE) continue
    const id = nodePixels.length
    const pixels: number[] = []
    const stack = [p]
    nodeOf[p] = id
    while (stack.length > 0) {
      const q = stack.pop()!
      pixels.push(q)
      for (const n of neighboursOf(q, isJunction, w, h)) {
        if (nodeOf[n] === NO_NODE) {
          nodeOf[n] = id
          stack.push(n)
        }
      }
    }
    parent.push(id)
    nodePixels.push(pixels)
  }

  // Follow every line between nodes and loose ends.
  const visited = new Uint8Array(w * h)
  let edges: Edge[] = []
  const follow = (start: number, from: number): Edge => {
    const pixels = [start]
    visited[start] = 1
    let current = start
    for (;;) {
      const near = neighboursOf(current, on, w, h)
      const next = near.find((n) => !visited[n] && !isJunction[n])
      const node = near.find((n) => isJunction[n] && (pixels.length > 1 || nodeOf[n] !== from))
      if (node !== undefined) return { pixels, from, to: nodeOf[node] }
      if (next === undefined) return { pixels, from, to: NO_NODE }
      visited[next] = 1
      pixels.push(next)
      current = next
    }
  }
  nodePixels.forEach((pixels, id) => {
    for (const p of pixels) {
      for (const n of neighboursOf(p, on, w, h)) {
        if (!isJunction[n] && !visited[n]) edges.push(follow(n, id))
      }
    }
  })
  for (let p = 0; p < on.length; p++) {
    if (on[p] && !isJunction[p] && !visited[p] && neighboursOf(p, on, w, h).length <= 1) {
      edges.push(follow(p, NO_NODE))
    }
  }
  for (let p = 0; p < on.length; p++) {
    if (!on[p] || isJunction[p] || visited[p]) continue
    const loop = follow(p, NO_NODE)
    loop.pixels.push(p)
    edges.push(loop)
  }

  const isLoose = (e: Edge) => (e.from === NO_NODE) !== (e.to === NO_NODE)
  edges = edges.filter((e) => !(isLoose(e) && e.pixels.length < spurPx))
  edges = edges.filter((e) => {
    const bridges = e.from !== NO_NODE && e.to !== NO_NODE && e.pixels.length < bridgePx
    if (bridges) parent[find(e.from)] = find(e.to)
    return !bridges
  })

  const centres = new Map<number, Point>()
  const members = new Map<number, number[]>()
  nodePixels.forEach((pixels, id) => {
    const root = find(id)
    members.set(root, [...(members.get(root) ?? []), ...pixels])
  })
  for (const [root, pixels] of members) {
    const points = pixels.map(toPoint)
    centres.set(root, {
      x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
      y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
    })
  }

  // Pair up line ends at each node, straightest first.
  const lines = edges.map((e) => e.pixels.map(toPoint))
  type End = { edge: number; atStart: boolean }
  const partner = new Map<string, End>()
  const key = (end: End) => `${end.edge}:${end.atStart}`
  const endsAt = new Map<number, End[]>()
  edges.forEach((e, edge) => {
    if (e.from !== NO_NODE) {
      const root = find(e.from)
      endsAt.set(root, [...(endsAt.get(root) ?? []), { edge, atStart: true }])
    }
    if (e.to !== NO_NODE) {
      const root = find(e.to)
      endsAt.set(root, [...(endsAt.get(root) ?? []), { edge, atStart: false }])
    }
  })
  const heading = ({ edge, atStart }: End): Point => {
    const line = lines[edge]
    const near = atStart ? line[0] : line[line.length - 1]
    const reach = Math.min(line.length - 1, Math.round(directionPx))
    const far = atStart ? line[reach] : line[line.length - 1 - reach]
    const length = Math.hypot(far.x - near.x, far.y - near.y) || 1
    return { x: (far.x - near.x) / length, y: (far.y - near.y) / length }
  }
  for (const ends of endsAt.values()) {
    const pairs: { a: End; b: End; bend: number }[] = []
    ends.forEach((a, i) => {
      for (const b of ends.slice(i + 1)) {
        const u = heading(a)
        const v = heading(b)
        // -1 when the two lines continue straight through the node.
        pairs.push({ a, b, bend: u.x * v.x + u.y * v.y })
      }
    })
    pairs.sort((p, q) => p.bend - q.bend)
    for (const { a, b, bend } of pairs) {
      if (partner.has(key(a)) || partner.has(key(b))) continue
      if (ends.length > 2 && bend > -0.55) continue
      partner.set(key(a), b)
      partner.set(key(b), a)
    }
  }

  const used = new Uint8Array(edges.length)
  const nodeAt = ({ edge, atStart }: End): Point | null => {
    const id = atStart ? edges[edge].from : edges[edge].to
    return id === NO_NODE ? null : centres.get(find(id))!
  }
  /** Walks from one end of an edge through every paired edge after it. */
  const walk = (start: End): Point[] => {
    const out: Point[] = []
    const first = partner.has(key(start)) ? null : nodeAt(start)
    if (first) out.push(first)
    let end = start
    while (!used[end.edge]) {
      used[end.edge] = 1
      const line = lines[end.edge]
      for (const p of end.atStart ? line : [...line].reverse()) out.push(p)
      const exit = { edge: end.edge, atStart: !end.atStart }
      const next = partner.get(key(exit))
      if (!next) {
        const last = nodeAt(exit)
        if (last) out.push(last)
        break
      }
      if (used[next.edge]) {
        out.push(out[0])
        break
      }
      end = next
    }
    return out
  }

  const strokes: Point[][] = []
  edges.forEach((_, edge) => {
    for (const atStart of [true, false]) {
      if (!used[edge] && !partner.has(key({ edge, atStart }))) strokes.push(walk({ edge, atStart }))
    }
  })
  edges.forEach((_, edge) => {
    if (!used[edge]) strokes.push(walk({ edge, atStart: true }))
  })
  // A crossing with nothing left around it is just a blob.
  for (const [root, centre] of centres) if (!endsAt.has(root)) strokes.push([centre])
  return strokes
}
