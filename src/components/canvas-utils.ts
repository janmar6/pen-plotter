export const PIXELS_PER_MM = 3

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
