import type { LineArtMaskData } from './line-art-mask'
import { sampleLineArtMask } from './line-art-mask'
import type { LineArt, LineArtBoost, LineArtMask, LineArtSettings, LineArtSource, Point } from './scene-model'
import { PEN_VISUAL_WIDTH } from './scene-model'

export type LineArtLayout = {
  widthMm: number
  heightMm: number
  originX: number
  originY: number
}

export type LineArtProcessInput = LineArtLayout & {
  contrast: number
  brightness: number
  invert: boolean
  settings: LineArtSettings
  mask?: LineArtMaskData | null
  /** Scales suppress mask effect when processing (default 1). */
  maskSuppressStrength?: number
  /** Settings for areas painted with the boost brush. */
  boost?: LineArtBoost
  suppressEnabled?: boolean
  boostEnabled?: boolean
}

/**
 * Pixel-based settings (sigma, smooth, bilateral radius) are expressed at this
 * image size, so a setting looks the same whatever resolution we process at.
 */
const REFERENCE_PX = 480
const MAX_PROC_PX = 1200
/** Half a pen width per pixel is plenty for normal detail. */
const PROC_MM_PER_PX = PEN_VISUAL_WIDTH / 2
/** Below this sigma the blur would be smaller than a pixel and pick up only noise. */
const MIN_SIGMA_PX = 0.5

/** Detail above 100% looks for features smaller than a pixel at the normal size. */
function procSizePx(widthMm: number, heightMm: number, sigma: number): number {
  const wanted = Math.max(widthMm, heightMm) / PROC_MM_PER_PX
  const size = Math.max(REFERENCE_PX, Math.min(MAX_PROC_PX, wanted))
  return Math.round(size * Math.max(1, DETAIL_SIGMA_FINE / sigma))
}

export const DEFAULT_LINE_ART_SETTINGS: LineArtSettings = {
  sigma: 0.8,
  k: 1.85,
  threshold: 0.012,
  smooth: 0,
  simplify: 0.15,
  minLineLength: 1,
  gamma: 1,
  blackPoint: 0,
  whitePoint: 255,
  edgeGain: 1.5,
  bilateralSpatial: 0,
  bilateralRange: 0.12,
  hysteresisLow: 0,
  coherenceFilter: 0,
}

export const DEFAULT_LINE_ART_BOOST: LineArtBoost = {
  detail: 125,
  sensitivity: 2,
  contrast: 2,
  brightness: 0,
}

export function normalizeLineArtSettings(partial?: Partial<LineArtSettings>): LineArtSettings {
  return { ...DEFAULT_LINE_ART_SETTINGS, ...partial }
}

const DETAIL_SIGMA_COARSE = 3
const DETAIL_SIGMA_FINE = 0.4
/** Past 100%, sigma halves for every 50 points. */
const EXTRA_DETAIL_HALVING = 50
export const MAX_DETAIL = 150

/**
 * Settings that must follow sigma. Small features give a weaker edge response, so
 * looking for them with the same threshold and pre-blur would find less, not more.
 */
const DETAIL_CURVE = [
  { sigma: 0.2, threshold: 0.0015, smooth: 0, minLineLength: 0.5 },
  { sigma: 0.4, threshold: 0.004, smooth: 0, minLineLength: 0.8 },
  { sigma: 0.8, threshold: 0.009, smooth: 0, minLineLength: 1 },
  { sigma: 1.4, threshold: 0.03, smooth: 1, minLineLength: 1.5 },
  { sigma: 3, threshold: 0.07, smooth: 2, minLineLength: 3 },
]

function detailCurveAt(sigma: number) {
  const s = Math.max(DETAIL_CURVE[0].sigma, Math.min(DETAIL_SIGMA_COARSE, sigma))
  const hi = Math.max(1, DETAIL_CURVE.findIndex((c) => c.sigma >= s))
  const a = DETAIL_CURVE[hi - 1]
  const b = DETAIL_CURVE[hi]
  const t = (s - a.sigma) / (b.sigma - a.sigma)
  const mix = (x: number, y: number) => x + (y - x) * t
  return {
    threshold: mix(a.threshold, b.threshold),
    smooth: Math.round(mix(a.smooth, b.smooth)),
    minLineLength: mix(a.minLineLength, b.minLineLength),
  }
}

/** Detail level 0–MAX_DETAIL (higher = finer). */
export function lineArtDetail(settings: LineArtSettings): number {
  if (settings.sigma < DETAIL_SIGMA_FINE) {
    const halvings = Math.log2(DETAIL_SIGMA_FINE / settings.sigma)
    return Math.min(MAX_DETAIL, Math.round(100 + halvings * EXTRA_DETAIL_HALVING))
  }
  const t = (DETAIL_SIGMA_COARSE - settings.sigma) / (DETAIL_SIGMA_COARSE - DETAIL_SIGMA_FINE)
  return Math.round(clamp01(t) * 100)
}

/** Moves to a new detail level, keeping any threshold/length tweaks proportionally. */
export function withLineArtDetail(
  settings: LineArtSettings,
  detail: number,
): Partial<LineArtSettings> {
  const base =
    DETAIL_SIGMA_COARSE - clamp01(detail / 100) * (DETAIL_SIGMA_COARSE - DETAIL_SIGMA_FINE)
  const extra = Math.max(0, Math.min(detail, MAX_DETAIL) - 100)
  const sigma = base * 0.5 ** (extra / EXTRA_DETAIL_HALVING)
  const from = detailCurveAt(settings.sigma)
  const to = detailCurveAt(sigma)
  return {
    sigma,
    smooth: to.smooth,
    threshold: Math.max(
      0.0005,
      Math.min(0.15, (settings.threshold * to.threshold) / from.threshold),
    ),
    minLineLength: Math.max(
      0.3,
      Math.min(5, (settings.minLineLength * to.minLineLength) / from.minLineLength),
    ),
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function clampTone(v: number): number {
  return Math.max(0, Math.min(255, v))
}

function buildGrayscale(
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

function boxBlur(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) return src.slice()
  const out = new Float32Array(src.length)
  const diam = radius * 2 + 1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0
      let count = 0
      for (let kx = -radius; kx <= radius; kx++) {
        const sx = Math.max(0, Math.min(width - 1, x + kx))
        sum += src[y * width + sx]
        count++
      }
      out[y * width + x] = sum / count
    }
  }

  const tmp = new Float32Array(out.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let ky = -radius; ky <= radius; ky++) {
        const sy = Math.max(0, Math.min(height - 1, y + ky))
        sum += out[sy * width + x]
      }
      tmp[y * width + x] = sum / diam
    }
  }
  return tmp
}

function gaussianKernel(sigma: number): number[] {
  const radius = Math.max(1, Math.ceil(sigma * 3))
  const kernel: number[] = []
  let sum = 0
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma))
    kernel.push(v)
    sum += v
  }
  return kernel.map((v) => v / sum)
}

function gaussianBlur(src: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma <= 0.05) return src.slice()
  const kernel = gaussianKernel(sigma)
  const radius = (kernel.length - 1) / 2
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.max(0, Math.min(width - 1, x + k))
        sum += src[y * width + sx] * kernel[k + radius]
      }
      tmp[y * width + x] = sum
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.max(0, Math.min(height - 1, y + k))
        sum += tmp[sy * width + x] * kernel[k + radius]
      }
      out[y * width + x] = sum
    }
  }
  return out
}

function computeDog(
  src: Float32Array,
  width: number,
  height: number,
  sigma: number,
  k: number,
): Float32Array {
  const g1 = gaussianBlur(src, width, height, sigma)
  const g2 = gaussianBlur(src, width, height, sigma * k)
  const out = new Float32Array(src.length)
  for (let i = 0; i < src.length; i++) {
    out[i] = g1[i] - g2[i]
  }
  return out
}

const NEIGHBORS: [number, number][] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
]

/** `stride` spaces the samples out so a larger radius costs no more to filter. */
function bilateralFilter(
  src: Float32Array,
  width: number,
  height: number,
  spatialRadius: number,
  rangeSigma: number,
  stride: number,
): Float32Array {
  const radius = Math.max(1, Math.round(spatialRadius / stride))
  const sigmaS2 = spatialRadius * spatialRadius
  const sigmaR = Math.max(0.01, rangeSigma)
  const RANGE_STEPS = 512
  const rangeWeights = new Float32Array(RANGE_STEPS + 1)
  for (let i = 0; i <= RANGE_STEPS; i++) {
    const diff = i / RANGE_STEPS
    rangeWeights[i] = Math.exp(-(diff * diff) / (2 * sigmaR * sigmaR))
  }
  const kernel: { dx: number; dy: number; w: number }[] = []
  for (let ky = -radius; ky <= radius; ky++) {
    for (let kx = -radius; kx <= radius; kx++) {
      const dx = kx * stride
      const dy = ky * stride
      kernel.push({ dx, dy, w: Math.exp(-(dx * dx + dy * dy) / (2 * sigmaS2)) })
    }
  }

  const out = new Float32Array(src.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const center = src[y * width + x]
      let sum = 0
      let weightSum = 0
      for (const { dx, dy, w: spatialW } of kernel) {
        const sx = Math.max(0, Math.min(width - 1, x + dx))
        const sy = Math.max(0, Math.min(height - 1, y + dy))
        const sample = src[sy * width + sx]
        const w = spatialW * rangeWeights[(Math.abs(sample - center) * RANGE_STEPS) | 0]
        sum += sample * w
        weightSum += w
      }
      out[y * width + x] = weightSum > 0 ? sum / weightSum : center
    }
  }
  return out
}

function edgeStrengthFromDog(dog: Float32Array, edgeGain: number): Float32Array {
  const gain = Math.max(0.1, edgeGain)
  const out = new Float32Array(dog.length)
  for (let i = 0; i < dog.length; i++) {
    out[i] = Math.max(0, -dog[i] * gain)
  }
  return out
}

function thresholdEdges(
  strength: Float32Array,
  width: number,
  height: number,
  highThresh: number,
  hysteresisLow: number,
): Uint8Array {
  const out = new Uint8Array(strength.length)
  const lowFrac = Math.max(0, Math.min(1, hysteresisLow))
  if (lowFrac <= 0) {
    for (let i = 0; i < strength.length; i++) {
      if (strength[i] >= highThresh) out[i] = 1
    }
    return out
  }

  const lowThresh = highThresh * lowFrac
  const strong = new Uint8Array(strength.length)
  const weak = new Uint8Array(strength.length)
  for (let i = 0; i < strength.length; i++) {
    if (strength[i] >= highThresh) strong[i] = 1
    else if (strength[i] >= lowThresh) weak[i] = 1
  }

  const queue: number[] = []
  for (let i = 0; i < strong.length; i++) {
    if (strong[i]) {
      out[i] = 1
      queue.push(i)
    }
  }

  while (queue.length > 0) {
    const i = queue.pop()!
    const x = i % width
    const y = (i / width) | 0
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const ni = ny * width + nx
      if (!weak[ni] || out[ni]) continue
      out[ni] = 1
      queue.push(ni)
    }
  }
  return out
}

/**
 * Keeps only the crest of each edge response: pixels that are a local maximum
 * across the line. Without this a wide edge is a filled band, and lowering the
 * threshold just widens the band instead of revealing new lines.
 */
export function keepRidges(
  edges: Uint8Array,
  strength: Float32Array,
  width: number,
  height: number,
): Uint8Array {
  const out = new Uint8Array(edges.length)
  const at = (x: number, y: number) =>
    strength[
      Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))
    ]
  const sample = (x: number, y: number) => {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const tx = x - x0
    const ty = y - y0
    return (
      (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) +
      (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty
    )
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!edges[i]) continue
      const c = strength[i]
      const dxx = at(x + 1, y) - 2 * c + at(x - 1, y)
      const dyy = at(x, y + 1) - 2 * c + at(x, y - 1)
      const dxy =
        (at(x + 1, y + 1) - at(x - 1, y + 1) - at(x + 1, y - 1) + at(x - 1, y - 1)) / 4
      // On a line's flank the response isn't crest-shaped in any direction: skip it.
      const mean = (dxx + dyy) / 2
      const spread = Math.hypot((dxx - dyy) / 2, dxy)
      const across = mean - spread
      const along = mean + spread
      if (across >= -1e-6 || -across < along * 0.5) continue
      // Direction of strongest negative curvature = straight across the line.
      const angle = 0.5 * Math.atan2(2 * dxy, dxx - dyy) + Math.PI / 2
      const nx = Math.cos(angle)
      const ny = Math.sin(angle)
      if (c >= sample(x + nx, y + ny) && c >= sample(x - nx, y - ny)) out[i] = 1
    }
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
function smoothPath(points: Point[], passes: number): Point[] {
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

function simplifyRdp(points: Point[], epsilon: number): Point[] {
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

function pathLengthMm(points: Point[]): number {
  let len = 0
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  }
  return len
}

function filterPathsByCoherence(
  paths: Point[][],
  coherenceFilter: number,
): Point[][] {
  const frac = Math.max(0, Math.min(2, coherenceFilter))
  if (frac <= 0 || paths.length === 0) return paths

  const lengths = paths.map((p) => {
    let len = 0
    for (let i = 1; i < p.length; i++) {
      len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y)
    }
    return len
  })
  const sorted = [...lengths].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const minLen = median * frac
  if (minLen <= 0) return paths

  return paths.filter((_, i) => lengths[i] >= minLen)
}

/** Area-averaged downscale. No canvas, so it also runs in a worker. */
function scaleImageDataToProc(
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

type EdgeInput = {
  settings: LineArtSettings
  contrast: number
  brightness: number
  invert: boolean
}

function findEdges(
  data: Uint8ClampedArray,
  procW: number,
  procH: number,
  { settings, contrast, brightness, invert }: EdgeInput,
  suppress: Float32Array | null,
  suppressStrength: number,
): Uint8Array {
  const pxScale = Math.max(1, Math.max(procW, procH) / REFERENCE_PX)

  let gray = buildGrayscale(
    data,
    procW,
    procH,
    contrast,
    brightness,
    invert,
    settings.gamma,
    settings.blackPoint,
    settings.whitePoint,
  )
  if (settings.bilateralSpatial > 0) {
    gray = bilateralFilter(
      gray,
      procW,
      procH,
      settings.bilateralSpatial * pxScale,
      settings.bilateralRange,
      Math.max(1, Math.round(pxScale)),
    )
  }
  if (settings.smooth > 0) {
    gray = boxBlur(gray, procW, procH, Math.round(settings.smooth * pxScale))
  }

  const dog = computeDog(
    gray,
    procW,
    procH,
    Math.max(MIN_SIGMA_PX, settings.sigma * pxScale),
    settings.k,
  )
  const strength = edgeStrengthFromDog(dog, settings.edgeGain)
  // Suppressing makes lines harder to detect. Ridges still use the untouched
  // strength, so the edge of the painted area doesn't turn into a line itself.
  const gated = suppress
    ? strength.map((v, i) => {
        const amount = suppress[i] * suppressStrength
        return amount >= 0.95 ? 0 : v * (1 - amount)
      })
    : strength
  const bands = thresholdEdges(gated, procW, procH, settings.threshold, settings.hysteresisLow)
  return thinEdges(keepRidges(bands, strength, procW, procH), procW, procH)
}

/**
 * The settings that apply inside boosted areas. Built from the defaults rather than
 * the main sliders, so a sparse drawing can still have a richly detailed area.
 */
export function boostedSettings(settings: LineArtSettings, boost: LineArtBoost): LineArtSettings {
  const base = DEFAULT_LINE_ART_SETTINGS
  const detailed = { ...base, ...withLineArtDetail(base, boost.detail) }
  return {
    ...detailed,
    threshold: detailed.threshold / Math.max(0.1, boost.sensitivity),
    gamma: settings.gamma,
    blackPoint: settings.blackPoint,
    whitePoint: settings.whitePoint,
  }
}

export function processLineArt(
  imageData: ImageData,
  input: LineArtProcessInput,
): Omit<LineArt, 'id' | 'stroke'> {
  const { widthMm, heightMm, originX, originY, contrast, brightness, invert } = input
  const settings = normalizeLineArtSettings(input.settings)
  const boost = { ...DEFAULT_LINE_ART_BOOST, ...input.boost }
  const usesBoost =
    input.mask != null && input.boostEnabled !== false && input.mask.boost.some((v) => v > 0.5)
  const finestSigma = Math.min(
    settings.sigma,
    usesBoost ? boostedSettings(settings, boost).sigma : Infinity,
  )
  const {
    data,
    width: procW,
    height: procH,
  } = scaleImageDataToProc(imageData, procSizePx(widthMm, heightMm, finestSigma))

  const mask = sampleLineArtMask(input.mask, procW, procH)
  const suppress = mask && input.suppressEnabled !== false ? mask.suppress : null
  const suppressStrength = input.maskSuppressStrength ?? 1
  const boostMask =
    mask && input.boostEnabled !== false && mask.boost.some((v) => v > 0.5) ? mask.boost : null
  const boosted = boostMask ? boostedSettings(settings, boost) : null

  const edges = findEdges(
    data,
    procW,
    procH,
    { settings, contrast, brightness, invert },
    suppress,
    suppressStrength,
  )
  if (boostMask && boosted) {
    const boostEdges = findEdges(
      data,
      procW,
      procH,
      { settings: boosted, contrast: boost.contrast, brightness: boost.brightness, invert },
      suppress,
      suppressStrength,
    )
    for (let i = 0; i < edges.length; i++) {
      if (boostMask[i] > 0.5) edges[i] = boostEdges[i]
    }
  }

  const mmPerPxX = widthMm / procW
  const mmPerPxY = heightMm / procH
  const mmPerPx = Math.min(mmPerPxX, mmPerPxY)
  const minLineLength = Math.min(settings.minLineLength, boosted?.minLineLength ?? Infinity)
  const traced = traceEdgePaths(edges, procW, procH, Math.max(2, minLineLength / mmPerPx))

  const normalPaths: Point[][] = []
  const boostedPaths: Point[][] = []
  for (const path of traced) {
    let inside = 0
    if (boostMask) {
      for (const p of path) if (boostMask[p.y * procW + p.x] > 0.5) inside++
    }
    if (inside > path.length / 2) boostedPaths.push(path)
    else normalPaths.push(path)
  }

  const paths: Point[][] = []
  const finish = (pixelPaths: Point[][], used: LineArtSettings) => {
    for (const pixelPath of pixelPaths) {
      const simplified = simplifyRdp(smoothPath(pixelPath, 3), used.simplify / mmPerPx)
      if (simplified.length < 2) continue
      const mmPath = simplified.map((p) => ({ x: p.x * mmPerPxX, y: p.y * mmPerPxY }))
      if (pathLengthMm(mmPath) >= used.minLineLength) paths.push(mmPath)
    }
  }
  finish(filterPathsByCoherence(normalPaths, settings.coherenceFilter), settings)
  if (boosted) finish(boostedPaths, boosted)

  return {
    type: 'lineArt',
    x: originX,
    y: originY,
    widthMm,
    heightMm,
    paths,
  }
}

export function captureLineArtSource(
  imageData: ImageData,
  input: Pick<LineArtProcessInput, 'contrast' | 'brightness' | 'invert' | 'settings'> & {
    mask?: LineArtMask | null
    maskSuppressStrength?: number
    boost?: LineArtBoost
    suppressEnabled?: boolean
    boostEnabled?: boolean
    name?: string
  },
): LineArtSource {
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create canvas context')
  ctx.putImageData(imageData, 0, 0)
  return {
    ...(input.name ? { name: input.name } : {}),
    imageDataUrl: canvas.toDataURL('image/png'),
    imageWidth: imageData.width,
    imageHeight: imageData.height,
    contrast: input.contrast,
    brightness: input.brightness,
    invert: input.invert,
    settings: normalizeLineArtSettings(input.settings),
    ...(input.mask ? { mask: input.mask } : {}),
    ...(input.maskSuppressStrength != null
      ? { maskSuppressStrength: input.maskSuppressStrength }
      : {}),
    ...(input.boost ? { boost: input.boost } : {}),
    suppressEnabled: input.suppressEnabled ?? true,
    boostEnabled: input.boostEnabled ?? true,
  }
}

export function renderLineArtPreview(
  ctx: CanvasRenderingContext2D,
  art: Omit<LineArt, 'id' | 'stroke'>,
  widthPx: number,
): number {
  const heightPx = Math.round(widthPx * (art.heightMm / art.widthMm))
  const scale = widthPx / art.widthMm
  const penPx = PEN_VISUAL_WIDTH * scale

  ctx.canvas.width = widthPx
  ctx.canvas.height = heightPx
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, widthPx, heightPx)
  ctx.strokeStyle = '#1a1a1a'
  ctx.lineWidth = penPx
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const path of art.paths) {
    if (path.length < 2) continue
    ctx.beginPath()
    ctx.moveTo(path[0].x * scale, path[0].y * scale)
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(path[i].x * scale, path[i].y * scale)
    }
    ctx.stroke()
  }

  return heightPx
}
