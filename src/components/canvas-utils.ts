export const PIXELS_PER_MM = 3

const FIT_PADDING_PX = 48

export function computeFitView(
  viewportW: number,
  viewportH: number,
  paperW: number,
  paperH: number,
  /** Room to leave above and below for buttons on top of the canvas. */
  room = { top: 0, bottom: 0 },
): { zoom: number; pan: { x: number; y: number } } | null {
  if (viewportW <= 0 || viewportH <= 0 || paperW <= 0 || paperH <= 0) return null

  const padding = Math.min(FIT_PADDING_PX, Math.min(viewportW, viewportH) * 0.05)
  const availW = viewportW - padding * 2
  const availH = viewportH - padding * 2 - room.top - room.bottom
  const zoom = Math.min(availW / paperW, availH / paperH)
  const clampedZoom = Math.max(0.25, Math.min(4, zoom))

  return {
    zoom: clampedZoom,
    pan: {
      x: (viewportW - paperW * clampedZoom) / 2,
      y: (viewportH + room.top - room.bottom - paperH * clampedZoom) / 2,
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
