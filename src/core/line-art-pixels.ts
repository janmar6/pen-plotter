import type { Point } from './scene-model'

export const NEIGHBORS: [number, number][] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
]

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function clampTone(v: number): number {
  return Math.max(0, Math.min(255, v))
}

export function buildGrayscale(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  contrast: number,
  brightness: number,
  invert: boolean,
  gamma: number,
  blackPoint: number,
  whitePoint: number,
): Float32Array {
  const bp = Math.max(0, Math.min(254, blackPoint))
  const wp = Math.max(bp + 1, Math.min(255, whitePoint))
  const span = wp - bp
  const g = Math.max(0.2, Math.min(3, gamma))

  const out = new Float32Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    const alpha = data[o + 3] / 255
    const r = data[o] * alpha + 255 * (1 - alpha)
    const gch = data[o + 1] * alpha + 255 * (1 - alpha)
    const b = data[o + 2] * alpha + 255 * (1 - alpha)
    let lum = clampTone(0.299 * r + 0.587 * gch + 0.114 * b)
    lum = clampTone((lum - 128) * contrast + 128 + brightness)
    let norm = clamp01((lum - bp) / span)
    norm = Math.pow(norm, g)
    out[i] = invert ? 1 - norm : norm
  }
  return out
}

/** Zhang–Suen thinning: reduces every stroke to a one-pixel centreline. */
export function thinEdges(edges: Uint8Array, width: number, height: number): Uint8Array {
  const out = edges.slice()
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && out[y * width + x] ? 1 : 0
  let active: number[] = []
  for (let i = 0; i < out.length; i++) if (out[i]) active.push(i)

  for (let changed = true; changed; ) {
    changed = false
    for (let pass = 0; pass < 2; pass++) {
      const remove: number[] = []
      for (const i of active) {
        const x = i % width
        const y = (i / width) | 0
        const n = on(x, y - 1)
        const ne = on(x + 1, y - 1)
        const e = on(x + 1, y)
        const se = on(x + 1, y + 1)
        const s = on(x, y + 1)
        const sw = on(x - 1, y + 1)
        const w = on(x - 1, y)
        const nw = on(x - 1, y - 1)
        const count = n + ne + e + se + s + sw + w + nw
        if (count < 2 || count > 6) continue
        const ring = [n, ne, e, se, s, sw, w, nw]
        let transitions = 0
        for (let k = 0; k < 8; k++) if (!ring[k] && ring[(k + 1) % 8]) transitions++
        if (transitions !== 1) continue
        if (pass === 0 ? (n && e && s) || (e && s && w) : (n && e && w) || (n && s && w)) continue
        remove.push(i)
      }
      if (remove.length > 0) {
        changed = true
        for (const i of remove) out[i] = 0
        active = active.filter((i) => out[i])
      }
    }
  }

  // Cut the corner pixel off each diagonal stair-step; its neighbours still touch.
  for (const i of active) {
    const x = i % width
    const y = (i / width) | 0
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const isCorner =
        on(x + dx, y) && on(x, y + dy) &&
        !on(x - dx, y) && !on(x, y - dy) && !on(x - dx, y - dy)
      if (isCorner) {
        out[i] = 0
        break
      }
    }
  }
  return out
}

/** Pixels of recent path used to judge which way a stroke is heading. */
const HEADING_LOOKBACK = 5

/**
 * Walks one-pixel-wide centrelines into strokes. Starts at line ends so strokes
 * aren't split in the middle, goes straight on at junctions, and closes loops.
 */
export function traceEdgePaths(
  edges: Uint8Array,
  width: number,
  height: number,
  minLenPx: number,
): Point[][] {
  const visited = new Uint8Array(edges.length)
  const paths: Point[][] = []

  const neighbors = (x: number, y: number): Point[] => {
    const found: Point[] = []
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      if (edges[ny * width + nx]) found.push({ x: nx, y: ny })
    }
    return found
  }

  const trace = (start: Point) => {
    const path: Point[] = [start]
    visited[start.y * width + start.x] = 1

    for (;;) {
      const cur = path[path.length - 1]
      const back = path[Math.max(0, path.length - 1 - HEADING_LOOKBACK)]
      const hx = cur.x - back.x
      const hy = cur.y - back.y
      const around = neighbors(cur.x, cur.y)
      let next: Point | null = null
      let best = -Infinity
      for (const p of around) {
        if (visited[p.y * width + p.x]) continue
        const dx = p.x - cur.x
        const dy = p.y - cur.y
        const score = (dx * hx + dy * hy) / Math.hypot(dx, dy)
        if (score > best) {
          best = score
          next = p
        }
      }
      if (!next) {
        // Touch the line we ran into (or our own start) so no gap is left.
        const recent = path.slice(-4)
        const joins = around.filter((p) => !recent.some((r) => r.x === p.x && r.y === p.y))
        const join = joins.find((p) => p.x === start.x && p.y === start.y) ?? joins[0]
        if (join) path.push(join)
        break
      }
      visited[next.y * width + next.x] = 1
      path.push(next)
    }

    if (path.length >= minLenPx) paths.push(path)
  }

  for (const endsOnly of [true, false]) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        if (!edges[i] || visited[i]) continue
        if (endsOnly && neighbors(x, y).length !== 1) continue
        trace({ x, y })
      }
    }
  }
  return paths
}

/** Evens out pixel stair-steps while keeping the ends in place. */
export function smoothPath(points: Point[], passes: number): Point[] {
  let current = points
  for (let pass = 0; pass < passes; pass++) {
    const prev = current
    current = prev.map((p, i) => {
      if (i === 0 || i === prev.length - 1) return p
      return {
        x: (prev[i - 1].x + 2 * p.x + prev[i + 1].x) / 4,
        y: (prev[i - 1].y + 2 * p.y + prev[i + 1].y) / 4,
      }
    })
  }
  return current
}

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y)
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len
}

export function simplifyRdp(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points
  let maxDist = 0
  let maxIdx = 0
  const end = points.length - 1
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end])
    if (d > maxDist) {
      maxDist = d
      maxIdx = i
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyRdp(points.slice(0, maxIdx + 1), epsilon)
    const right = simplifyRdp(points.slice(maxIdx), epsilon)
    return [...left.slice(0, -1), ...right]
  }
  return [points[0], points[end]]
}

export function pathLengthMm(points: Point[]): number {
  let len = 0
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  }
  return len
}

/** Area-averaged downscale. No canvas, so it also runs in a worker. */
export function scaleImageDataToProc(
  imageData: ImageData,
  maxPx: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const { width, height, data } = imageData
  const scale = maxPx / Math.max(width, height)
  if (scale >= 1) return { data, width, height }
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const resizeAxis = (
    src: ArrayLike<number>,
    from: number,
    to: number,
    lines: number,
    srcStep: number,
    srcLine: number,
    dstStep: number,
    dstLine: number,
  ) => {
    const out = new Float32Array(to * lines * 4)
    const ratio = from / to
    for (let i = 0; i < to; i++) {
      const start = i * ratio
      const end = Math.min(from, start + ratio)
      for (let j = Math.floor(start); j < end; j++) {
        const weight = (Math.min(end, j + 1) - Math.max(start, j)) / (end - start)
        for (let line = 0; line < lines; line++) {
          const s = (line * srcLine + j * srcStep) * 4
          const d = (line * dstLine + i * dstStep) * 4
          for (let c = 0; c < 4; c++) out[d + c] += src[s + c] * weight
        }
      }
    }
    return out
  }

  const horizontal = resizeAxis(data, width, w, height, 1, width, 1, w)
  const both = resizeAxis(horizontal, height, h, w, w, 1, w, 1)
  return { data: Uint8ClampedArray.from(both), width: w, height: h }
}

/** Sample luminance composited on white — transparent pixels read as white (no ink). */
export function sampleCompositedLuminance(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cols: number,
  rows: number,
): Float32Array {
  const out = new Float32Array(cols * rows)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor((col * width) / cols)
      const x1 = Math.max(x0 + 1, Math.floor(((col + 1) * width) / cols))
      const y0 = Math.floor((row * height) / rows)
      const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / rows))
      let sum = 0
      let count = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4
          const alpha = data[i + 3] / 255
          const r = data[i] * alpha + 255 * (1 - alpha)
          const g = data[i + 1] * alpha + 255 * (1 - alpha)
          const b = data[i + 2] * alpha + 255 * (1 - alpha)
          sum += 0.299 * r + 0.587 * g + 0.114 * b
          count++
        }
      }
      out[row * cols + col] = count > 0 ? sum / count : 255
    }
  }
  return out
}
