import { getPaperDimensions } from './canvas-sizes'
import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import type { Point } from './scene-model'
import type { MachineProfile, PlotPlacement, PlotPolyline } from './plot-model'

/** Paper space (top-left origin, Y down) → pen tip on bed (front-left origin, Y toward back). */
export function paperToBedPen(
  point: Point,
  paperHeight: number,
  marginX: number,
  marginY: number,
): Point {
  return {
    x: marginX + point.x,
    y: marginY + (paperHeight - point.y),
  }
}

/** Pen tip on bed → nozzle coordinates for G-code X/Y. */
export function bedPenToNozzle(point: Point, profile: MachineProfile): Point {
  return {
    x: point.x - profile.penOffsetX,
    y: point.y - profile.penOffsetY,
  }
}

/** Nozzle coordinates → pen tip on bed (where ink meets paper). */
export function nozzleToBedPen(point: Point, profile: MachineProfile): Point {
  return {
    x: point.x + profile.penOffsetX,
    y: point.y + profile.penOffsetY,
  }
}

export function paperToNozzle(
  point: Point,
  paperHeight: number,
  marginX: number,
  marginY: number,
  profile: MachineProfile,
): Point {
  return bedPenToNozzle(paperToBedPen(point, paperHeight, marginX, marginY), profile)
}

export function computePlacementMargins(
  profile: MachineProfile,
  paperWidth: number,
  paperHeight: number,
  placement: PlotPlacement,
): { marginX: number; marginY: number } {
  const freeX = Math.max(0, profile.bedWidthMm - paperWidth)
  const freeY = Math.max(0, profile.bedHeightMm - paperHeight)

  let marginX: number
  switch (placement.horizontal) {
    case 'left':
      marginX = placement.insetX
      break
    case 'right':
      marginX = freeX - placement.insetX
      break
    default:
      marginX = freeX / 2 + placement.insetX
  }

  let marginY: number
  switch (placement.vertical) {
    case 'front':
      marginY = placement.insetY
      break
    case 'back':
      marginY = freeY - placement.insetY
      break
    default:
      marginY = freeY / 2 + placement.insetY
  }

  return { marginX, marginY }
}

export function transformPolylinesToNozzle(
  polylines: PlotPolyline[],
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  profile: MachineProfile,
  placement: PlotPlacement,
): { polylines: PlotPolyline[]; warnings: string[] } {
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const { marginX, marginY } = computePlacementMargins(
    profile,
    paper.widthMm,
    paper.heightMm,
    placement,
  )

  const warnings: string[] = []
  if (paper.widthMm > profile.bedWidthMm || paper.heightMm > profile.bedHeightMm) {
    warnings.push(
      `Paper (${paper.widthMm}×${paper.heightMm} mm) exceeds bed (${profile.bedWidthMm}×${profile.bedHeightMm} mm).`,
    )
  }

  const transformed = polylines.map((poly) => ({
    ...poly,
    points: poly.points.map((p) =>
      paperToNozzle(p, paper.heightMm, marginX, marginY, profile),
    ),
  }))

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const poly of transformed) {
    for (const p of poly.points) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
  }

  if (minX < 0 || minY < 0 || maxX > profile.bedWidthMm || maxY > profile.bedHeightMm) {
    warnings.push(
      `Drawing extends outside bed (X ${minX.toFixed(1)}–${maxX.toFixed(1)}, Y ${minY.toFixed(1)}–${maxY.toFixed(1)} mm).`,
    )
  }

  return { polylines: transformed, warnings }
}
