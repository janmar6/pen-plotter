import type { PlotPolyline } from './plot-model'
import type { Point } from './scene-model'

const TWO_OPT_MAX = 320
const TWO_OPT_PASSES = 4

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function isDrawable(poly: PlotPolyline): boolean {
  if (poly.dot) return poly.points.length >= 1
  return poly.points.length >= 2
}

function orientPolyline(poly: PlotPolyline, reversed: boolean): PlotPolyline {
  if (poly.dot || poly.points.length < 2 || !reversed) return poly
  return { ...poly, points: [...poly.points].reverse() }
}

function polylineEnd(poly: PlotPolyline): Point {
  const pts = poly.points
  return pts.at(-1) ?? pts[0]
}

type TourLeg = { index: number; reversed: boolean }

function bestAttach(
  from: Point,
  poly: PlotPolyline,
): { cost: number; reversed: boolean; end: Point } {
  const pts = poly.points
  if (poly.dot) {
    const p = pts[0]
    return { cost: dist(from, p), reversed: false, end: p }
  }
  const start = pts[0]
  const end = pts.at(-1) ?? pts[0]
  const toStart = dist(from, start)
  const toEnd = dist(from, end)
  if (toStart <= toEnd) {
    return { cost: toStart, reversed: false, end }
  }
  return { cost: toEnd, reversed: true, end: start }
}

function tourTravel(legs: TourLeg[], polylines: PlotPolyline[], start: Point): number {
  let total = 0
  let pos = start
  for (const leg of legs) {
    const oriented = orientPolyline(polylines[leg.index], leg.reversed)
    const attach = bestAttach(pos, oriented)
    total += attach.cost
    pos = attach.end
  }
  return total
}

function greedyTour(polylines: PlotPolyline[], start: Point): TourLeg[] {
  const unused = new Set(polylines.map((_, i) => i))
  const tour: TourLeg[] = []
  let pos = start

  while (unused.size > 0) {
    let bestIndex = -1
    let bestCost = Infinity
    let bestReversed = false
    let bestEnd = pos

    for (const index of unused) {
      const attach = bestAttach(pos, polylines[index])
      if (attach.cost < bestCost) {
        bestCost = attach.cost
        bestIndex = index
        bestReversed = attach.reversed
        bestEnd = attach.end
      }
    }

    if (bestIndex < 0) break
    unused.delete(bestIndex)
    tour.push({ index: bestIndex, reversed: bestReversed })
    pos = bestEnd
  }

  return tour
}

function twoOptImprove(legs: TourLeg[], polylines: PlotPolyline[], start: Point): TourLeg[] {
  let tour = legs
  let improved = true
  let passes = 0

  while (improved && passes < TWO_OPT_PASSES) {
    improved = false
    passes++
    for (let i = 0; i < tour.length - 2; i++) {
      for (let k = i + 2; k < tour.length; k++) {
        const reversedSegment = tour
          .slice(i, k + 1)
          .reverse()
          .map((leg) => ({ index: leg.index, reversed: !leg.reversed }))
        const candidate = [...tour.slice(0, i), ...reversedSegment, ...tour.slice(k + 1)]
        if (tourTravel(candidate, polylines, start) < tourTravel(tour, polylines, start)) {
          tour = candidate
          improved = true
        }
      }
    }
  }

  return tour
}

function pickStartPoint(polylines: PlotPolyline[]): Point {
  let best = polylines[0].points[0]
  let bestScore = Infinity
  for (const poly of polylines) {
    for (const p of poly.points) {
      const score = p.x + p.y
      if (score < bestScore) {
        bestScore = score
        best = p
      }
    }
  }
  return best
}

function tourToPolylines(tour: TourLeg[], polylines: PlotPolyline[]): PlotPolyline[] {
  return tour.map((leg) => orientPolyline(polylines[leg.index], leg.reversed))
}

/** Reorder paths to reduce pen-up travel (nearest-neighbor + 2-opt). */
export function optimizePolylineOrder(polylines: PlotPolyline[]): PlotPolyline[] {
  const drawable = polylines.filter(isDrawable)
  if (drawable.length <= 1) return drawable

  const start = pickStartPoint(drawable)
  let tour = greedyTour(drawable, start)

  if (drawable.length <= TWO_OPT_MAX) {
    tour = twoOptImprove(tour, drawable, start)
  }

  return tourToPolylines(tour, drawable)
}

/** Sum of pen-up moves for a draw order (mm). */
export function estimateTravelMm(polylines: PlotPolyline[]): number {
  const drawable = polylines.filter(isDrawable)
  if (drawable.length === 0) return 0

  let total = 0
  let pos = drawable[0].points[0]
  for (const poly of drawable) {
    const attach = bestAttach(pos, poly)
    total += attach.cost
    pos = attach.end
  }
  return total
}
