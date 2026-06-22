import type { LineArtMaskData } from './line-art-mask'
import { sampleLineArtMask } from './line-art-mask'
import type { LineArt, LineArtMask, LineArtSettings, LineArtSource, Point } from './scene-model'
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
  /** Scales boost mask effect when processing (default 1). */
  maskBoostStrength?: number
}

const MAX_PROC_PX = 480

export const DEFAULT_LINE_ART_SETTINGS: LineArtSettings = {
  sigma: 1.4,
  k: 2.1,
  threshold: 0.03,
  smooth: 1,
  simplify: 1.2,
  minLineLength: 1.5,
  gamma: 1,
  blackPoint: 0,
  whitePoint: 255,
  edgeGain: 1,
  bilateralSpatial: 0,
  bilateralRange: 0.12,
  hysteresisLow: 0,
  coherenceFilter: 0,
}

export function normalizeLineArtSettings(partial?: Partial<LineArtSettings>): LineArtSettings {
  return { ...DEFAULT_LINE_ART_SETTINGS, ...partial }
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

function bilateralFilter(
  src: Float32Array,
  width: number,
  height: number,
  spatialRadius: number,
  rangeSigma: number,
): Float32Array {
  const radius = Math.max(1, Math.round(spatialRadius))
  const sigmaS2 = spatialRadius * spatialRadius
  const sigmaR = Math.max(0.01, rangeSigma)
  const sigmaR2 = sigmaR * sigmaR
  const out = new Float32Array(src.length)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const center = src[y * width + x]
      let sum = 0
      let weightSum = 0
      for (let ky = -radius; ky <= radius; ky++) {
        for (let kx = -radius; kx <= radius; kx++) {
          const sx = Math.max(0, Math.min(width - 1, x + kx))
          const sy = Math.max(0, Math.min(height - 1, y + ky))
          const sample = src[sy * width + sx]
          const spatialW = Math.exp(-(kx * kx + ky * ky) / (2 * sigmaS2))
          const rangeW = Math.exp(-((sample - center) * (sample - center)) / (2 * sigmaR2))
          const w = spatialW * rangeW
          sum += sample * w
          weightSum += w
        }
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

function applyMaskToStrength(
  strength: Float32Array,
  mask: { suppress: Float32Array; boost: Float32Array } | null,
  suppressStrength = 1,
  boostStrength = 1,
): void {
  if (!mask) return
  const supMul = Math.max(0, suppressStrength)
  const boostMul = Math.max(0, boostStrength)
  for (let i = 0; i < strength.length; i++) {
    const suppress = Math.min(1, mask.suppress[i] * supMul)
    const boost = Math.min(1, mask.boost[i] * boostMul)
    if (suppress >= 0.95) {
      strength[i] = 0
      continue
    }
    const factor = (1 - suppress) * (1 + boost)
    strength[i] *= factor
  }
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

function traceEdgePaths(
  edges: Uint8Array,
  width: number,
  height: number,
  minLenPx: number,
): Point[][] {
  const visited = new Uint8Array(edges.length)
  const paths: Point[][] = []

  function idx(x: number, y: number): number {
    return y * width + x
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y)
      if (!edges[i] || visited[i]) continue

      const path: Point[] = [{ x, y }]
      visited[i] = 1
      let cx = x
      let cy = y
      let prevDir = -1

      for (let step = 0; step < width * height; step++) {
        let found = false
        const startDir = prevDir >= 0 ? (prevDir + 6) % 8 : 0
        for (let d = 0; d < 8; d++) {
          const dir = (startDir + d) % 8
          const [dx, dy] = NEIGHBORS[dir]
          const nx = cx + dx
          const ny = cy + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const ni = idx(nx, ny)
          if (!edges[ni] || visited[ni]) continue
          visited[ni] = 1
          path.push({ x: nx, y: ny })
          cx = nx
          cy = ny
          prevDir = dir
          found = true
          break
        }
        if (!found) break
      }

      if (path.length >= minLenPx) paths.push(path)
    }
  }
  return paths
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

function scaleImageDataToProc(
  imageData: ImageData,
  maxPx: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const { width, height } = imageData
  const scale = maxPx / Math.max(width, height)
  if (scale >= 1) {
    return { data: imageData.data, width, height }
  }
  const procW = Math.max(1, Math.round(width * scale))
  const procH = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = procW
  canvas.height = procH
  const ctx = canvas.getContext('2d')
  if (!ctx) return { data: imageData.data, width, height }
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = width
  srcCanvas.height = height
  srcCanvas.getContext('2d')?.putImageData(imageData, 0, 0)
  ctx.drawImage(srcCanvas, 0, 0, procW, procH)
  const scaled = ctx.getImageData(0, 0, procW, procH)
  return { data: scaled.data, width: procW, height: procH }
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

function filterPathsByMask(
  paths: Point[][],
  mask: LineArtMaskData | null | undefined,
  procW: number,
  procH: number,
  suppressStrength = 1,
): Point[][] {
  if (!mask) return paths
  const { width: srcW, height: srcH, suppress } = mask
  const supMul = Math.max(0, suppressStrength)

  return paths.filter((path) => {
    let sum = 0
    for (const p of path) {
      const fx = ((p.x + 0.5) / procW) * srcW - 0.5
      const fy = ((p.y + 0.5) / procH) * srcH - 0.5
      const x = Math.max(0, Math.min(srcW - 1, Math.round(fx)))
      const y = Math.max(0, Math.min(srcH - 1, Math.round(fy)))
      sum += suppress[y * srcW + x]
    }
    const avg = (sum / path.length) * supMul
    return avg < 0.55
  })
}

function edgesFromInput(
  imageData: ImageData,
  input: LineArtProcessInput,
  maxPx: number,
): { edges: Uint8Array; procW: number; procH: number; settings: LineArtSettings } {
  const { width: procW, height: procH, data } = scaleImageDataToProc(imageData, maxPx)
  const { settings: rawSettings, contrast, brightness, invert, mask } = input
  const settings = normalizeLineArtSettings(rawSettings)
  const maskSuppressStrength = input.maskSuppressStrength ?? 1
  const maskBoostStrength = input.maskBoostStrength ?? 1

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
      settings.bilateralSpatial,
      settings.bilateralRange,
    )
  }
  if (settings.smooth > 0) {
    gray = boxBlur(gray, procW, procH, Math.round(settings.smooth))
  }

  const dog = computeDog(gray, procW, procH, settings.sigma, settings.k)
  const strength = edgeStrengthFromDog(dog, settings.edgeGain)
  const sampledMask = sampleLineArtMask(mask ?? null, procW, procH)
  applyMaskToStrength(strength, sampledMask, maskSuppressStrength, maskBoostStrength)
  const edges = thresholdEdges(
    strength,
    procW,
    procH,
    settings.threshold,
    settings.hysteresisLow,
  )
  return { edges, procW, procH, settings }
}

export function measureLineArtCandidate(
  imageData: ImageData,
  input: LineArtProcessInput,
  maxPx = 200,
): { edgeCoverage: number; edgeCount: number } {
  const { edges } = edgesFromInput(imageData, input, maxPx)
  let edgeCount = 0
  for (let i = 0; i < edges.length; i++) {
    if (edges[i]) edgeCount++
  }
  return { edgeCoverage: edgeCount / edges.length, edgeCount }
}

export function processLineArt(
  imageData: ImageData,
  input: LineArtProcessInput,
): Omit<LineArt, 'id' | 'stroke'> {
  const { widthMm, heightMm, originX, originY } = input
  const settings = normalizeLineArtSettings(input.settings)
  const { edges, procW, procH } = edgesFromInput(
    imageData,
    { ...input, settings },
    MAX_PROC_PX,
  )

  const mmPerPxX = widthMm / procW
  const mmPerPxY = heightMm / procH
  const minLenPx = Math.max(2, settings.minLineLength / Math.min(mmPerPxX, mmPerPxY))
  const simplifyPx = settings.simplify / Math.min(mmPerPxX, mmPerPxY)

  const pixelPaths = traceEdgePaths(edges, procW, procH, minLenPx)
  let filteredPx = filterPathsByCoherence(pixelPaths, settings.coherenceFilter)
  filteredPx = filterPathsByMask(
    filteredPx,
    input.mask,
    procW,
    procH,
    input.maskSuppressStrength ?? 1,
  )
  const paths: Point[][] = []

  for (const pixelPath of filteredPx) {
    const simplified = simplifyRdp(pixelPath, simplifyPx)
    if (simplified.length < 2) continue
    const mmPath = simplified.map((p) => ({
      x: p.x * mmPerPxX,
      y: p.y * mmPerPxY,
    }))
    if (pathLengthMm(mmPath) >= settings.minLineLength) {
      paths.push(mmPath)
    }
  }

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
    maskBoostStrength?: number
  },
): LineArtSource {
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create canvas context')
  ctx.putImageData(imageData, 0, 0)
  return {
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
    ...(input.maskBoostStrength != null ? { maskBoostStrength: input.maskBoostStrength } : {}),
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
