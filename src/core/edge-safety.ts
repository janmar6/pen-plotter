import type { Point } from './scene-model'
import type { PlotPolyline } from './plot-model'
import type { Bounds } from './geometry'

/** Signed distance from a point to the nearest edge of an axis-aligned rectangle (negative if outside). */
export function distanceToRectEdge(p: Point, bounds: Bounds): number {
  return Math.min(
    p.x - bounds.minX,
    bounds.maxX - p.x,
    p.y - bounds.minY,
    bounds.maxY - p.y,
  )
}

/**
 * Reorders each open stroke so the pen touches down at whichever endpoint sits
 * farther from the paper's edge, and lifts off at the near-edge end instead.
 * Lowering the pen (or a heavier tool head) right at the paper boundary is what
 * catches and creases the sheet — closed loops and single-point dots have no
 * meaningful start/end and are left untouched.
 */
export function orientOpenPolylinesAwayFromEdge(
  polylines: PlotPolyline[],
  paperBoundsNozzleSpace: Bounds,
  edgeMarginMm = 6,
): PlotPolyline[] {
  return polylines.map((poly) => {
    if (poly.dot || poly.closed || poly.points.length < 2) return poly

    const first = poly.points[0]
    const last = poly.points[poly.points.length - 1]
    const distFirst = distanceToRectEdge(first, paperBoundsNozzleSpace)
    const distLast = distanceToRectEdge(last, paperBoundsNozzleSpace)

    const nearEdge = Math.min(distFirst, distLast) < edgeMarginMm
    if (!nearEdge) return poly

    if (distFirst < distLast) {
      return { ...poly, points: [...poly.points].reverse() }
    }
    return poly
  })
}
