import { hitomezashi, SASHIKO_IDS, sashikoPattern, sew, type SashikoId } from './pattern-sashiko'
import type { Circle, Drawable, Point, Polygon, Rectangle } from './scene-model'

export type FillPatternId =
  | 'none'
  | 'dots'
  | 'hex'
  | 'hexLines'
  | 'square'
  | 'circles'
  | 'labyrinth'
  | SashikoId
  | 'hitomezashi'

export const isSashiko = (pattern: FillPatternId): pattern is SashikoId => (SASHIKO_IDS as readonly string[]).includes(pattern)

/** Patterns that come out differently every time. */
export const isRandomFill = (pattern: FillPatternId | undefined) => pattern === 'labyrinth' || pattern === 'hitomezashi'

export type FillStyle = {
  pattern: Exclude<FillPatternId, 'none'>
  /** Grid pitch / spacing (mm). */
  sizeMm: number
  /** Circle radius for the circles pattern (mm). */
  circleSizeMm?: number
  /** Dot diameter for the dots/hex patterns (mm) — real pen motion, not a single touch. */
  dotSizeMm?: number
  /** Pattern shift in mm — range ±sizeMm. */
  offsetX?: number
  offsetY?: number
  /** Hide shape outline; plot/export fill pattern only. */
  hideOutline?: boolean
  /** Sashiko patterns as separate stitches instead of whole lines. */
  isStitched?: boolean
  /** Random seed for the labyrinth and one-stitch patterns. */
  labyrinthSeed?: number
}

export const DEFAULT_PATTERN_SIZE_MM = 5
export const DEFAULT_CIRCLE_SIZE_MM = 2
export const DEFAULT_DOT_SIZE_MM = 0.25

/** Length of one stitch in sashiko patterns. */
const STITCH_MM = 1.8

/** Cap on maze grid cols/rows — bounds worst-case cost for very fine spacing on large shapes. */
const LABYRINTH_MAX_CELLS = 300

const CIRCLE_BOUNDARY_SEGMENTS = 64
const CHAIN_EPS = 0.05

export type FillPath = {
  points: Point[]
  closed?: boolean
  dot?: boolean
}

export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x
    const yi = polygon[i].y
    const xj = polygon[j].x
    const yj = polygon[j].y
    const intersect =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function segmentIntersection(a: Point, b: Point, c: Point, d: Point): number | null {
  const denom = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)
  if (Math.abs(denom) < 1e-9) return null
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denom
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / denom
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return t
  return null
}

function clipSegmentToPolygon(a: Point, b: Point, polygon: Point[]): Point[][] {
  const ts = new Set<number>()
  if (pointInPolygon(a, polygon)) ts.add(0)
  if (pointInPolygon(b, polygon)) ts.add(1)

  for (let i = 0; i < polygon.length; i++) {
    const c = polygon[i]
    const d = polygon[(i + 1) % polygon.length]
    const t = segmentIntersection(a, b, c, d)
    if (t !== null) ts.add(t)
  }

  const sorted = [...ts].sort((x, y) => x - y)
  const out: Point[][] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const t0 = sorted[i]
    const t1 = sorted[i + 1]
    const mid = lerpPoint(a, b, (t0 + t1) / 2)
    if (pointInPolygon(mid, polygon)) {
      out.push([lerpPoint(a, b, t0), lerpPoint(a, b, t1)])
    }
  }
  return out
}

function boundsOfPolygon(polygon: Point[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of polygon) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { minX, minY, maxX, maxY }
}

function circlePolyline(center: Point, radius: number, segments = 24): Point[] {
  const pts: Point[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    pts.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    })
  }
  return pts
}

function near(a: Point, b: Point, eps = CHAIN_EPS): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= eps
}

function pushClippedPolyline(paths: FillPath[], points: Point[], boundary: Point[]) {
  for (const chain of clipPolylineToPolygon(points, boundary)) {
    if (chain.length < 2) continue
    let len = 0
    for (let i = 1; i < chain.length; i++) {
      len += Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y)
    }
    if (len < 0.05) continue
    const closed = chain.length >= 3 && near(chain[0], chain[chain.length - 1])
    paths.push({ points: chain, closed })
  }
}

/** Chain clipped segments into continuous polylines. */
function clipPolylineToPolygon(points: Point[], polygon: Point[]): Point[][] {
  const chains: Point[][] = []
  let current: Point[] = []

  for (let i = 0; i < points.length - 1; i++) {
    for (const seg of clipSegmentToPolygon(points[i], points[i + 1], polygon)) {
      if (seg.length < 2) continue
      if (current.length === 0) {
        current = [seg[0], seg[1]]
      } else if (near(current[current.length - 1], seg[0])) {
        current.push(seg[1])
      } else {
        if (current.length >= 2) chains.push(current)
        current = [seg[0], seg[1]]
      }
    }
  }

  if (current.length >= 2) chains.push(current)
  return chains
}

function gridLines(min: number, max: number, origin: number, pitch: number): number[] {
  const n0 = Math.floor((min - origin) / pitch)
  const n1 = Math.ceil((max - origin) / pitch) + 1
  const lines: number[] = []
  for (let n = n0; n <= n1; n++) {
    lines.push(origin + n * pitch)
  }
  return lines
}

function squareGridPoints(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pitch: number,
  originX = 0,
  originY = 0,
): Point[] {
  const pts: Point[] = []
  const x0 = Math.floor((minX - originX) / pitch) * pitch + originX
  const y0 = Math.floor((minY - originY) / pitch) * pitch + originY
  for (let y = y0; y <= maxY + pitch * 0.01; y += pitch) {
    for (let x = x0; x <= maxX + pitch * 0.01; x += pitch) {
      pts.push({ x, y })
    }
  }
  return pts
}

function hexagonVertices(center: Point, radius: number): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6
    pts.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    })
  }
  return pts
}

function hexGridPoints(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pitch: number,
  originX = 0,
  originY = 0,
): Point[] {
  const pts: Point[] = []
  const rowH = pitch * (Math.sqrt(3) / 2)
  const y0 = Math.floor((minY - originY) / rowH) * rowH + originY
  let row = Math.round((y0 - originY) / rowH)
  for (let y = y0; y <= maxY + rowH * 0.01; y += rowH, row++) {
    const xOffset = row % 2 === 0 ? 0 : pitch / 2
    const x0 = Math.floor((minX - xOffset - originX) / pitch) * pitch + xOffset + originX
    for (let x = x0; x <= maxX + pitch * 0.01; x += pitch) {
      pts.push({ x, y })
    }
  }
  return pts
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const LABYRINTH_NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const

/**
 * Recursive backtracker, iterative (explicit stack) so grid size isn't bounded
 * by JS call-stack depth — needed once fine pattern spacing pushes cols/rows
 * well past what a recursive version could safely carve.
 */
function carveLabyrinth(
  rows: number,
  cols: number,
  rand: () => number,
  removeWall: (r: number, c: number, nr: number, nc: number) => void,
) {
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false))
  type Frame = { r: number; c: number; dirs: (readonly [number, number])[]; i: number }

  const stack: Frame[] = [{ r: 0, c: 0, dirs: shuffle([...LABYRINTH_NEIGHBORS], rand), i: 0 }]
  visited[0][0] = true

  while (stack.length > 0) {
    const top = stack[stack.length - 1]
    if (top.i >= top.dirs.length) {
      stack.pop()
      continue
    }
    const [dr, dc] = top.dirs[top.i]
    top.i++
    const nr = top.r + dr
    const nc = top.c + dc
    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
      removeWall(top.r, top.c, nr, nc)
      visited[nr][nc] = true
      stack.push({ r: nr, c: nc, dirs: shuffle([...LABYRINTH_NEIGHBORS], rand), i: 0 })
    }
  }
}

type WallEdge = { a: string; b: string; pa: Point; pb: Point }

/**
 * Decomposes a graph's edges into the minimum number of pen-down trails.
 *
 * A plain Hierholzer walk only reconstructs a valid trail when a component has
 * 0 or 2 odd-degree vertices — maze wall graphs usually have many more, and
 * walking through those anyway silently "connects" unrelated leaf branches
 * with straight lines that were never real edges (the diagonal artifacts).
 *
 * Standard fix (T-join): within each connected component, pair up the odd
 * vertices with temporary "virtual" edges so every vertex has even degree —
 * now a single Hierholzer walk finds a true Eulerian circuit. Cutting that
 * circuit at each virtual edge splits it back into real-edge-only trails,
 * exactly oddCount/2 of them per component (the proven minimum).
 */
function decomposeIntoTrails(edges: WallEdge[]): Point[][] {
  type AdjEntry = { edgeId: number; to: string }
  const adjacency = new Map<string, AdjEntry[]>()
  const pointOf = new Map<string, Point>()
  const used: boolean[] = []
  const isVirtual: boolean[] = []
  let nextEdgeId = 0

  function addEdge(a: string, b: string, virtual: boolean) {
    const id = nextEdgeId++
    used.push(false)
    isVirtual.push(virtual)
    if (!adjacency.has(a)) adjacency.set(a, [])
    if (!adjacency.has(b)) adjacency.set(b, [])
    adjacency.get(a)!.push({ edgeId: id, to: b })
    adjacency.get(b)!.push({ edgeId: id, to: a })
  }

  for (const e of edges) {
    addEdge(e.a, e.b, false)
    pointOf.set(e.a, e.pa)
    pointOf.set(e.b, e.pb)
  }

  // Connected components over the real graph only (before virtual edges exist).
  const visited = new Set<string>()
  const components: string[][] = []
  for (const start of adjacency.keys()) {
    if (visited.has(start)) continue
    const comp: string[] = []
    const queue = [start]
    visited.add(start)
    while (queue.length > 0) {
      const v = queue.shift()!
      comp.push(v)
      for (const { to } of adjacency.get(v) ?? []) {
        if (!visited.has(to)) {
          visited.add(to)
          queue.push(to)
        }
      }
    }
    components.push(comp)
  }

  for (const comp of components) {
    const odd = comp.filter((v) => (adjacency.get(v)?.length ?? 0) % 2 === 1)
    for (let i = 0; i + 1 < odd.length; i += 2) {
      addEdge(odd[i], odd[i + 1], true)
    }
  }

  /** Full Eulerian circuit of one component (all-even after virtual pairing). */
  function circuit(start: string): { vertices: string[]; edgeIds: (number | null)[] } {
    const vertexStack = [start]
    const edgeStack: number[] = []
    const poppedVertices: string[] = []
    const poppedEdges: (number | null)[] = []

    while (vertexStack.length > 0) {
      const v = vertexStack[vertexStack.length - 1]
      const next = (adjacency.get(v) ?? []).find(({ edgeId }) => !used[edgeId])
      if (next) {
        used[next.edgeId] = true
        vertexStack.push(next.to)
        edgeStack.push(next.edgeId)
      } else {
        poppedVertices.push(vertexStack.pop()!)
        poppedEdges.push(edgeStack.length > 0 ? edgeStack.pop()! : null)
      }
    }

    poppedVertices.reverse()
    poppedEdges.reverse()
    return { vertices: poppedVertices, edgeIds: poppedEdges }
  }

  const trails: string[][] = []

  for (const comp of components) {
    const { vertices, edgeIds } = circuit(comp[0])

    // `vertices` is a closed loop — vertices[0] === vertices[m] (m = edge count)
    // — so rotating must work over the m distinct steps, not the m+1-length
    // array with its duplicated endpoint, or the splice below would land on
    // the same vertex twice and stitch in a self-loop.
    const m = vertices.length - 1
    const base = vertices.slice(0, m)
    const stepEdge = edgeIds.slice(1) // stepEdge[i] connects base[i] to base[(i+1) % m]

    if (m === 0) continue

    const k = stepEdge.findIndex((id) => id !== null && isVirtual[id])

    if (k === -1) {
      // No cuts needed — the whole component is one closed loop.
      trails.push([...base, base[0]])
      continue
    }

    // Re-linearize starting right after the cut at stepEdge[k], so the trail
    // that would otherwise wrap across the array boundary stays one piece.
    const linearVerts = Array.from({ length: m + 1 }, (_, j) => base[(k + 1 + j) % m])
    const linearEdges = Array.from({ length: m + 1 }, (_, j) =>
      j === 0 ? null : stepEdge[(k + j) % m],
    )

    let current: string[] = [linearVerts[0]]
    for (let j = 1; j <= m; j++) {
      const id = linearEdges[j]
      if (id !== null && isVirtual[id]) {
        if (current.length >= 2) trails.push(current)
        current = [linearVerts[j]]
      } else {
        current.push(linearVerts[j])
      }
    }
    if (current.length >= 2) trails.push(current)
  }

  return trails.map((path) => path.map((v) => pointOf.get(v)!))
}

/** Perfect maze via recursive backtracker; returns merged wall trails in mm coords. */
function generateLabyrinthTrails(
  x0: number,
  y0: number,
  cols: number,
  rows: number,
  pitch: number,
  seed: number,
): Point[][] {
  const rand = seededRandom(seed)
  const hWall = Array.from({ length: rows + 1 }, () => Array(cols).fill(true))
  const vWall = Array.from({ length: rows }, () => Array(cols + 1).fill(true))

  function removeWall(r: number, c: number, nr: number, nc: number) {
    if (nr === r - 1) hWall[r][c] = false
    if (nr === r + 1) hWall[nr][c] = false
    if (nc === c - 1) vWall[r][c] = false
    if (nc === c + 1) vWall[r][nc] = false
  }

  carveLabyrinth(rows, cols, rand, removeWall)

  const vertexKey = (r: number, c: number) => `${r},${c}`
  const edges: WallEdge[] = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!hWall[r][c] || r === 0 || r === rows) continue
      edges.push({
        a: vertexKey(r, c),
        b: vertexKey(r, c + 1),
        pa: { x: x0 + c * pitch, y: y0 + r * pitch },
        pb: { x: x0 + (c + 1) * pitch, y: y0 + r * pitch },
      })
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols; c++) {
      if (!vWall[r][c] || c === 0 || c === cols) continue
      edges.push({
        a: vertexKey(r, c),
        b: vertexKey(r + 1, c),
        pa: { x: x0 + c * pitch, y: y0 + r * pitch },
        pb: { x: x0 + c * pitch, y: y0 + (r + 1) * pitch },
      })
    }
  }

  return decomposeIntoTrails(edges)
}

export function generateFillPattern(boundary: Point[], fill: FillStyle): FillPath[] {
  if (boundary.length < 3 || fill.sizeMm <= 0) return []

  const pitch = fill.sizeMm
  const ox = fill.offsetX ?? 0
  const oy = fill.offsetY ?? 0
  const { minX, minY, maxX, maxY } = boundsOfPolygon(boundary)
  const paths: FillPath[] = []

  const x0 = Math.floor(minX / pitch) * pitch + ox
  const y0 = Math.floor(minY / pitch) * pitch + oy

  switch (fill.pattern) {
    case 'square': {
      for (const y of gridLines(minY - 1, maxY + pitch, y0, pitch)) {
        for (const seg of clipSegmentToPolygon({ x: minX - 1, y }, { x: maxX + 1, y }, boundary)) {
          if (Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) >= 0.05) {
            paths.push({ points: seg })
          }
        }
      }
      for (const x of gridLines(minX - 1, maxX + pitch, x0, pitch)) {
        for (const seg of clipSegmentToPolygon({ x, y: minY - 1 }, { x, y: maxY + 1 }, boundary)) {
          if (Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) >= 0.05) {
            paths.push({ points: seg })
          }
        }
      }
      break
    }
    case 'dots': {
      const dotR = (fill.dotSizeMm ?? DEFAULT_DOT_SIZE_MM) / 2
      for (const p of squareGridPoints(minX - pitch, minY - pitch, maxX + pitch, maxY + pitch, pitch, ox, oy)) {
        if (pointInPolygon(p, boundary)) pushClippedPolyline(paths, circlePolyline(p, dotR), boundary)
      }
      break
    }
    case 'hex': {
      const dotR = (fill.dotSizeMm ?? DEFAULT_DOT_SIZE_MM) / 2
      for (const p of hexGridPoints(minX - pitch, minY - pitch, maxX + pitch, maxY + pitch, pitch, ox, oy)) {
        if (pointInPolygon(p, boundary)) pushClippedPolyline(paths, circlePolyline(p, dotR), boundary)
      }
      break
    }
    case 'hexLines': {
      const hexR = pitch * 0.5
      for (const center of hexGridPoints(
        minX - hexR - pitch,
        minY - hexR - pitch,
        maxX + hexR + pitch,
        maxY + hexR + pitch,
        pitch,
        ox,
        oy,
      )) {
        const verts = hexagonVertices(center, hexR)
        pushClippedPolyline(paths, [...verts, verts[0]], boundary)
      }
      break
    }
    case 'circles': {
      const r = fill.circleSizeMm ?? DEFAULT_CIRCLE_SIZE_MM
      for (const p of squareGridPoints(
        minX - r - pitch,
        minY - r - pitch,
        maxX + r + pitch,
        maxY + r + pitch,
        pitch,
        ox,
        oy,
      )) {
        pushClippedPolyline(paths, circlePolyline(p, r), boundary)
      }
      break
    }
    case 'labyrinth': {
      // x0/y0 snap to the pitch grid and can land up to a full pitch before
      // minX/minY — measuring cols/rows from minX/minY (instead of x0/y0)
      // under-counts by that offset and leaves a gap at the far edge. Pad by
      // an extra pitch too, same as the other patterns, then let clipping
      // trim the overshoot down to the real boundary.
      const cols = Math.min(LABYRINTH_MAX_CELLS, Math.max(2, Math.ceil((maxX + pitch - x0) / pitch)))
      const rows = Math.min(LABYRINTH_MAX_CELLS, Math.max(2, Math.ceil((maxY + pitch - y0) / pitch)))
      const seed = fill.labyrinthSeed ?? 1
      const trails = generateLabyrinthTrails(x0, y0, cols, rows, pitch, seed)
      for (const trail of trails) {
        pushClippedPolyline(paths, trail, boundary)
      }
      break
    }
    default: {
      // Whole repeats before the shape, so moving the pattern never leaves a gap.
      const unit = Math.max(2, pitch * 2)
      const start = { x: minX - unit * 2 + ox, y: minY - unit * 2 + oy }
      const [w, h] = [maxX - minX + unit * 4, maxY - minY + unit * 4]
      const lines = isSashiko(fill.pattern)
        ? sashikoPattern(fill.pattern, w, h, unit)
        : hitomezashi(w, h, Math.max(1, pitch * 0.6), fill.labyrinthSeed ?? 1)
      for (const line of lines) {
        pushClippedPolyline(paths, line.map((p) => ({ x: p.x + start.x, y: p.y + start.y })), boundary)
      }
      if (isSashiko(fill.pattern) && fill.isStitched) {
        return paths.flatMap((path) => sew(path.points, STITCH_MM).map((points) => ({ points })))
      }
      break
    }
  }

  return paths
}

export function rectangleBoundary(rect: Rectangle): Point[] {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const hw = Math.abs(rect.width) / 2
  const hh = Math.abs(rect.height) / 2
  const rad = (rect.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ]
  return corners.map(({ x, y }) => ({
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  }))
}

export function circleBoundary(circle: Circle): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < CIRCLE_BOUNDARY_SEGMENTS; i++) {
    const angle = (i / CIRCLE_BOUNDARY_SEGMENTS) * Math.PI * 2
    pts.push({
      x: circle.center.x + Math.cos(angle) * circle.radius,
      y: circle.center.y + Math.sin(angle) * circle.radius,
    })
  }
  return pts
}

export function polygonBoundary(polygon: Polygon): Point[] {
  return polygon.points.length >= 3 ? polygon.points : []
}

export function getShapeBoundary(object: Drawable): Point[] | null {
  switch (object.type) {
    case 'circle':
      return object.radius > 0 ? circleBoundary(object) : null
    case 'rectangle': {
      const w = Math.abs(object.width)
      const h = Math.abs(object.height)
      return w > 0 && h > 0 ? rectangleBoundary(object) : null
    }
    case 'polygon':
      return polygonBoundary(object)
    default:
      return null
  }
}

export function getShapeFillPaths(object: Drawable): FillPath[] {
  const boundary = getShapeBoundary(object)
  if (!boundary || !('fill' in object) || !object.fill) return []
  return generateFillPattern(boundary, object.fill)
}

/** Rectangle outline is drawn in a centered local group — fill paths must match. */
export function rectangleLocalFillPaths(rect: Rectangle, paths: FillPath[]): FillPath[] {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const rad = (-rect.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  return paths.map((path) => ({
    ...path,
    points: path.points.map((p) => {
      const dx = p.x - cx
      const dy = p.y - cy
      return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
    }),
  }))
}
