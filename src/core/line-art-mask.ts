import type { LineArtMask } from './scene-model'

export type LineArtMaskData = {
  width: number
  height: number
  /** Per-pixel suppress strength 0–1. */
  suppress: Float32Array
  /** Per-pixel boost strength 0–1. */
  boost: Float32Array
}

export type LineArtMaskTool = 'suppress' | 'boost' | 'erase'

/** Masks are soft brush strokes, so they don't need the photo's resolution. */
const MASK_MAX_PX = 512

export function lineArtMaskSize(imageW: number, imageH: number): { width: number; height: number } {
  const scale = Math.min(1, MASK_MAX_PX / Math.max(imageW, imageH))
  return {
    width: Math.max(1, Math.round(imageW * scale)),
    height: Math.max(1, Math.round(imageH * scale)),
  }
}

export function clearLineArtMaskChannel(
  mask: LineArtMaskData,
  channel: 'suppress' | 'boost' | 'both',
): LineArtMaskData {
  const next = cloneLineArtMask(mask)
  if (channel !== 'boost') next.suppress.fill(0)
  if (channel !== 'suppress') next.boost.fill(0)
  return next
}

export function cloneLineArtMask(mask: LineArtMaskData): LineArtMaskData {
  return {
    width: mask.width,
    height: mask.height,
    suppress: mask.suppress.slice(),
    boost: mask.boost.slice(),
  }
}

export function createEmptyLineArtMask(width: number, height: number): LineArtMaskData {
  const n = width * height
  return {
    width,
    height,
    suppress: new Float32Array(n),
    boost: new Float32Array(n),
  }
}

export function maskChannelIsEmpty(values: Float32Array): boolean {
  return !values.some((v) => v > 0.001)
}

export function lineArtMaskIsEmpty(mask: LineArtMaskData): boolean {
  for (let i = 0; i < mask.suppress.length; i++) {
    if (mask.suppress[i] > 0.001 || mask.boost[i] > 0.001) return false
  }
  return true
}

/** Outer part of the brush that fades out; the rest paints at full strength. */
const BRUSH_SOFT_EDGE = 0.3

/** Paints a stroke segment. Suppress and boost replace each other where they overlap. */
export function paintLineArtMask(
  mask: LineArtMaskData,
  from: { x: number; y: number },
  to: { x: number; y: number },
  radiusPx: number,
  tool: LineArtMaskTool,
): void {
  const { width, height, suppress, boost } = mask
  const r = Math.max(1, radiusPx)
  const x0 = Math.max(0, Math.floor(Math.min(from.x, to.x) - r))
  const x1 = Math.min(width - 1, Math.ceil(Math.max(from.x, to.x) + r))
  const y0 = Math.max(0, Math.floor(Math.min(from.y, to.y) - r))
  const y1 = Math.min(height - 1, Math.ceil(Math.max(from.y, to.y) + r))
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len2 = dx * dx + dy * dy

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t =
        len2 > 0
          ? Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / len2))
          : 0
      const d = Math.hypot(x - from.x - dx * t, y - from.y - dy * t)
      if (d >= r) continue
      const amount = Math.min(1, (1 - d / r) / BRUSH_SOFT_EDGE)
      const i = y * width + x
      suppress[i] =
        tool === 'suppress' ? Math.max(suppress[i], amount) : Math.min(suppress[i], 1 - amount)
      boost[i] = tool === 'boost' ? Math.max(boost[i], amount) : Math.min(boost[i], 1 - amount)
    }
  }
}

export function captureLineArtMask(mask: LineArtMaskData): LineArtMask {
  const canvas = document.createElement('canvas')
  canvas.width = mask.width
  canvas.height = mask.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create canvas context')
  const imageData = ctx.createImageData(mask.width, mask.height)
  const { data } = imageData
  for (let i = 0; i < mask.suppress.length; i++) {
    const o = i * 4
    data[o] = Math.round(mask.suppress[i] * 255)
    data[o + 1] = Math.round(mask.boost[i] * 255)
    data[o + 2] = 0
    data[o + 3] = data[o] > 0 || data[o + 1] > 0 ? 255 : 0
  }
  ctx.putImageData(imageData, 0, 0)
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: mask.width,
    height: mask.height,
  }
}

export function decodeLineArtMaskFromImageData(
  imageData: ImageData,
  width: number,
  height: number,
): LineArtMaskData {
  const mask = createEmptyLineArtMask(width, height)
  const { data } = imageData
  const n = Math.min(mask.suppress.length, width * height)
  for (let i = 0; i < n; i++) {
    const o = i * 4
    mask.suppress[i] = data[o] / 255
    mask.boost[i] = data[o + 1] / 255
  }
  return mask
}

export async function loadLineArtMaskAsync(source: LineArtMask): Promise<LineArtMaskData> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const { width, height } = lineArtMaskSize(source.width, source.height)
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Could not create canvas context'))
        return
      }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(decodeLineArtMaskFromImageData(ctx.getImageData(0, 0, width, height), width, height))
    }
    img.onerror = () => reject(new Error('Could not load mask image'))
    img.src = source.dataUrl
  })
}

/** Sample mask at processing resolution (bilinear). */
export function sampleLineArtMask(
  mask: LineArtMaskData | null | undefined,
  procW: number,
  procH: number,
): { suppress: Float32Array; boost: Float32Array } | null {
  if (!mask || lineArtMaskIsEmpty(mask)) return null
  const outSuppress = new Float32Array(procW * procH)
  const outBoost = new Float32Array(procW * procH)
  const { width: srcW, height: srcH } = mask

  for (let y = 0; y < procH; y++) {
    for (let x = 0; x < procW; x++) {
      const fx = ((x + 0.5) / procW) * srcW - 0.5
      const fy = ((y + 0.5) / procH) * srcH - 0.5
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)))
      const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)))
      const x1 = Math.min(srcW - 1, x0 + 1)
      const y1 = Math.min(srcH - 1, y0 + 1)
      const tx = fx - x0
      const ty = fy - y0

      const i00 = y0 * srcW + x0
      const i10 = y0 * srcW + x1
      const i01 = y1 * srcW + x0
      const i11 = y1 * srcW + x1

      const s =
        mask.suppress[i00] * (1 - tx) * (1 - ty) +
        mask.suppress[i10] * tx * (1 - ty) +
        mask.suppress[i01] * (1 - tx) * ty +
        mask.suppress[i11] * tx * ty
      const b =
        mask.boost[i00] * (1 - tx) * (1 - ty) +
        mask.boost[i10] * tx * (1 - ty) +
        mask.boost[i01] * (1 - tx) * ty +
        mask.boost[i11] * tx * ty

      const i = y * procW + x
      outSuppress[i] = s
      outBoost[i] = b
    }
  }
  return { suppress: outSuppress, boost: outBoost }
}

/** Draws the mask at its own resolution; CSS stretches the canvas over the preview. */
export function renderLineArtMaskOverlay(
  ctx: CanvasRenderingContext2D,
  mask: LineArtMaskData,
  show: { suppress: boolean; boost: boolean },
): void {
  const { width, height } = mask
  if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
    ctx.canvas.width = width
    ctx.canvas.height = height
  }
  const imageData = ctx.createImageData(width, height)
  const pixels = new Uint32Array(imageData.data.buffer)
  for (let i = 0; i < pixels.length; i++) {
    const s = show.suppress ? mask.suppress[i] : 0
    const b = show.boost ? mask.boost[i] : 0
    if (s < 0.02 && b < 0.02) continue
    // Little-endian ABGR: red for suppress, green for boost.
    pixels[i] = s > b ? ((s * 90) << 24) | 0x003c3cd2 : ((b * 90) << 24) | 0x0064aa28
  }
  ctx.putImageData(imageData, 0, 0)
}
