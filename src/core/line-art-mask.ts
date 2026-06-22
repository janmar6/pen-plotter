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

export function lineArtMaskIsEmpty(mask: LineArtMaskData): boolean {
  for (let i = 0; i < mask.suppress.length; i++) {
    if (mask.suppress[i] > 0.001 || mask.boost[i] > 0.001) return false
  }
  return true
}

/** Convert brush radius in mm to image pixels for the import layout. */
export function maskBrushMmToPx(brushMm: number, imageW: number, layoutWidthMm: number): number {
  if (layoutWidthMm <= 0) return brushMm
  return Math.max(1, brushMm * (imageW / layoutWidthMm))
}

export function paintLineArtMask(
  mask: LineArtMaskData,
  centerX: number,
  centerY: number,
  radiusPx: number,
  tool: LineArtMaskTool,
  strength = 1,
): void {
  const { width, height, suppress, boost } = mask
  const r = Math.max(1, radiusPx)
  const r2 = r * r
  const x0 = Math.max(0, Math.floor(centerX - r))
  const x1 = Math.min(width - 1, Math.ceil(centerX + r))
  const y0 = Math.max(0, Math.floor(centerY - r))
  const y1 = Math.min(height - 1, Math.ceil(centerY + r))
  const invR = 1 / r

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - centerX
      const dy = y - centerY
      const d2 = dx * dx + dy * dy
      if (d2 > r2) continue
      const falloff = 1 - Math.sqrt(d2) * invR
      const amount = strength * falloff * falloff
      const i = y * width + x
      if (tool === 'suppress') {
        suppress[i] = Math.min(1, suppress[i] + amount)
      } else if (tool === 'boost') {
        boost[i] = Math.min(1, boost[i] + amount)
      } else {
        suppress[i] = Math.max(0, suppress[i] - amount)
        boost[i] = Math.max(0, boost[i] - amount)
      }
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
      canvas.width = source.width
      canvas.height = source.height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Could not create canvas context'))
        return
      }
      ctx.drawImage(img, 0, 0)
      const imageData = ctx.getImageData(0, 0, source.width, source.height)
      resolve(decodeLineArtMaskFromImageData(imageData, source.width, source.height))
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

export function renderLineArtMaskOverlay(
  ctx: CanvasRenderingContext2D,
  mask: LineArtMaskData,
  widthPx: number,
): void {
  const heightPx = Math.round(widthPx * (mask.height / mask.width))

  if (ctx.canvas.width !== widthPx || ctx.canvas.height !== heightPx) {
    ctx.canvas.width = widthPx
    ctx.canvas.height = heightPx
  }
  ctx.clearRect(0, 0, widthPx, heightPx)

  const imageData = ctx.createImageData(mask.width, mask.height)
  const { data } = imageData
  for (let i = 0; i < mask.suppress.length; i++) {
    const o = i * 4
    const s = mask.suppress[i]
    const b = mask.boost[i]
    if (s < 0.02 && b < 0.02) continue
    data[o] = Math.round(s * 200)
    data[o + 1] = Math.round(b * 160)
    data[o + 2] = 60
    data[o + 3] = Math.round(Math.max(s, b) * 72)
  }

  const off = document.createElement('canvas')
  off.width = mask.width
  off.height = mask.height
  off.getContext('2d')?.putImageData(imageData, 0, 0)
  ctx.drawImage(off, 0, 0, widthPx, heightPx)
}

/** Brush diameter on preview canvas (px) from mm and layout width. */
export function maskBrushDiameterPreviewPx(
  brushRadiusMm: number,
  layoutWidthMm: number,
  previewWidthPx: number,
): number {
  if (layoutWidthMm <= 0) return brushRadiusMm * 2
  return (brushRadiusMm * 2 * previewWidthPx) / layoutWidthMm
}

/** Map preview canvas coordinates to image pixel coordinates. */
export function previewToImageCoords(
  clientX: number,
  clientY: number,
  previewEl: HTMLElement,
  imageW: number,
  imageH: number,
): { x: number; y: number } | null {
  const rect = previewEl.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const relX = (clientX - rect.left) / rect.width
  const relY = (clientY - rect.top) / rect.height
  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return null
  return {
    x: relX * imageW,
    y: relY * imageH,
  }
}
