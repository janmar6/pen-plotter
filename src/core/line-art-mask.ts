import { resizeField } from './photo-regions'
import type { LineArtMask } from './scene-model'

export type LineArtMaskData = {
  width: number
  height: number
  /** Per-pixel suppress strength 0–1. */
  suppress: Float32Array
  /** Per-pixel boost strength 0–1. */
  boost: Float32Array
  /** What is cut away, 0–1: the background. */
  cut: Float32Array
}

export type LineArtMaskTool = 'suppress' | 'boost' | 'erase' | 'cut' | 'restore'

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
  channel: 'suppress' | 'boost' | 'cut',
): LineArtMaskData {
  const next = cloneLineArtMask(mask)
  next[channel].fill(0)
  return next
}

export function cloneLineArtMask(mask: LineArtMaskData): LineArtMaskData {
  return {
    width: mask.width,
    height: mask.height,
    suppress: mask.suppress.slice(),
    boost: mask.boost.slice(),
    cut: mask.cut.slice(),
  }
}

export function createEmptyLineArtMask(width: number, height: number): LineArtMaskData {
  const n = width * height
  return {
    width,
    height,
    suppress: new Float32Array(n),
    boost: new Float32Array(n),
    cut: new Float32Array(n),
  }
}

export function maskChannelIsEmpty(values: Float32Array): boolean {
  return !values.some((v) => v > 0.001)
}

export function lineArtMaskIsEmpty(mask: LineArtMaskData): boolean {
  for (let i = 0; i < mask.suppress.length; i++) {
    if (mask.suppress[i] > 0.001 || mask.boost[i] > 0.001 || mask.cut[i] > 0.001) return false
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
  const { width, height, suppress, boost, cut } = mask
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
      if (tool === 'cut' || tool === 'restore') {
        cut[i] = tool === 'cut' ? Math.max(cut[i], amount) : Math.min(cut[i], 1 - amount)
        continue
      }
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
    data[o + 2] = Math.round(mask.cut[i] * 255)
    data[o + 3] = data[o] > 0 || data[o + 1] > 0 || data[o + 2] > 0 ? 255 : 0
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
    mask.cut[i] = data[o + 2] / 255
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

/** The mask for one part of the image (0–1 across and down) on its own. */
export function cropLineArtMask(
  mask: LineArtMaskData,
  part: { x: number; y: number; width: number; height: number },
  size: { width: number; height: number },
): LineArtMaskData {
  const crop = (values: Float32Array) => {
    if (maskChannelIsEmpty(values)) return new Float32Array(size.width * size.height)
    const x0 = Math.min(mask.width - 1, Math.round(part.x * mask.width))
    const y0 = Math.min(mask.height - 1, Math.round(part.y * mask.height))
    const width = Math.max(1, Math.min(mask.width - x0, Math.round(part.width * mask.width)))
    const height = Math.max(1, Math.min(mask.height - y0, Math.round(part.height * mask.height)))
    const piece = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      const from = (y0 + y) * mask.width + x0
      piece.set(values.subarray(from, from + width), y * width)
    }
    return resizeField({ width, height, values: piece }, size.width, size.height)
  }
  return { ...size, suppress: crop(mask.suppress), boost: crop(mask.boost), cut: crop(mask.cut) }
}

/** Sample mask at processing resolution (bilinear). */
export function sampleLineArtMask(
  mask: LineArtMaskData | null | undefined,
  procW: number,
  procH: number,
): { suppress: Float32Array; boost: Float32Array; cut: Float32Array | null } | null {
  if (!mask || lineArtMaskIsEmpty(mask)) return null
  const at = (values: Float32Array) => resizeField({ width: mask.width, height: mask.height, values }, procW, procH)
  return {
    suppress: at(mask.suppress),
    boost: at(mask.boost),
    cut: maskChannelIsEmpty(mask.cut) ? null : at(mask.cut),
  }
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
    // Little-endian ABGR: grey for what is cut away, red for suppress, green for boost.
    if (mask.cut[i] > 0.5) {
      pixels[i] = 0xb0b8b0a8
      continue
    }
    if (s < 0.02 && b < 0.02) continue
    pixels[i] = s > b ? ((s * 90) << 24) | 0x003c3cd2 : ((b * 90) << 24) | 0x0064aa28
  }
  ctx.putImageData(imageData, 0, 0)
}
