export const PIXELS_PER_MM = 3

/** Sent on the window when two fingers take over from whatever one was doing. */
export const PINCH_EVENT = 'canvas-pinch'
/** Element in the menu bar for buttons of the canvas, on phones. */
export const CANVAS_BAR_SLOT = 'canvas-bar-slot'

const FIT_PADDING_PX = 48

export function computeFitView(
  viewportW: number,
  viewportH: number,
  paperW: number,
  paperH: number,
  /** Height of buttons over the bottom: what's left over around the page goes there first. */
  coveredBelow = 0,
): { zoom: number; pan: { x: number; y: number } } | null {
  if (viewportW <= 0 || viewportH <= 0 || paperW <= 0 || paperH <= 0) return null

  const padding = Math.min(FIT_PADDING_PX, Math.min(viewportW, viewportH) * 0.03)
  const availW = viewportW - padding * 2
  const availH = viewportH - padding * 2
  const zoom = Math.min(availW / paperW, availH / paperH)
  const clampedZoom = Math.max(0.25, Math.min(4, zoom))

  return {
    zoom: clampedZoom,
    pan: {
      x: (viewportW - paperW * clampedZoom) / 2,
      y: Math.max(padding, (viewportH - coveredBelow - paperH * clampedZoom) / 2),
    },
  }
}

export function mmToScreen(
  mmX: number,
  mmY: number,
  containerRect: DOMRect,
  pan: { x: number; y: number },
  zoom: number,
) {
  return {
    left: containerRect.left + pan.x + mmX * PIXELS_PER_MM * zoom,
    top: containerRect.top + pan.y + mmY * PIXELS_PER_MM * zoom,
  }
}

export function screenToMm(
  clientX: number,
  clientY: number,
  containerRect: DOMRect,
  pan: { x: number; y: number },
  zoom: number,
): { x: number; y: number } {
  return {
    x: (clientX - containerRect.left - pan.x) / (PIXELS_PER_MM * zoom),
    y: (clientY - containerRect.top - pan.y) / (PIXELS_PER_MM * zoom),
  }
}
