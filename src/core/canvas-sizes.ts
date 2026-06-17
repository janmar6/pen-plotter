export type CanvasSizeId = 'A6' | 'A5' | 'A4' | 'A3' | 'Letter'
/** @deprecated Use PageRotation — kept for loading old project files. */
export type CanvasOrientation = 'portrait' | 'landscape'
export type PageRotation = 0 | 90 | 180 | 270

export type CanvasSize = {
  id: CanvasSizeId
  label: string
  widthMm: number
  heightMm: number
}

export const CANVAS_SIZES: Record<CanvasSizeId, CanvasSize> = {
  A6: { id: 'A6', label: 'A6', widthMm: 105, heightMm: 148 },
  A5: { id: 'A5', label: 'A5', widthMm: 148, heightMm: 210 },
  A4: { id: 'A4', label: 'A4', widthMm: 210, heightMm: 297 },
  A3: { id: 'A3', label: 'A3', widthMm: 297, heightMm: 420 },
  Letter: { id: 'Letter', label: 'Letter', widthMm: 216, heightMm: 279 },
}

export const DEFAULT_CANVAS_SIZE: CanvasSizeId = 'A5'

export function getCanvasSize(id: CanvasSizeId): CanvasSize {
  return CANVAS_SIZES[id]
}

export function pageRotationFromLegacy(orientation?: CanvasOrientation): PageRotation {
  return orientation === 'landscape' ? 90 : 0
}

export function getPaperDimensions(
  id: CanvasSizeId,
  pageRotation: PageRotation,
): { widthMm: number; heightMm: number; label: string } {
  const size = getCanvasSize(id)
  const swapped = pageRotation === 90 || pageRotation === 270
  const widthMm = swapped ? size.heightMm : size.widthMm
  const heightMm = swapped ? size.widthMm : size.heightMm
  const angle = pageRotation === 0 ? '' : ` ${pageRotation}°`
  return {
    widthMm,
    heightMm,
    label: `${size.label}${angle}`,
  }
}
