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

const startOf = (poly: PlotPolyline): Point => poly.points[0]
const endOf = (poly: PlotPolyline): Point => (poly.dot ? poly.points[0] : poly.points.at(-1)!)

function greedyTour(polylines: PlotPolyline[], start: Point): TourLeg[] {
  // Flat arrays of endpoints: this loop visits every pair of strokes.
  const n = polylines.length
  const sx = Float64Array.from(polylines, (p) => startOf(p).x)
  const sy = Float64Array.from(polylines, (p) => startOf(p).y)
  const ex = Float64Array.from(polylines, (p) => endOf(p).x)
  const ey = Float64Array.from(polylines, (p) => endOf(p).y)
  const used = new Uint8Array(n)
  const tour: TourLeg[] = []
  let { x, y } = start

  for (let step = 0; step < n; step++) {
    let best = -1
    let bestCost = Infinity
    let reversed = false
    for (let i = 0; i < n; i++) {
      if (used[i]) continue
      const toStart = (sx[i] - x) ** 2 + (sy[i] - y) ** 2
      if (toStart < bestCost) {
        bestCost = toStart
        best = i
        reversed = false
      }
      const toEnd = (ex[i] - x) ** 2 + (ey[i] - y) ** 2
      if (toEnd < bestCost) {
        bestCost = toEnd
        best = i
        reversed = true
      }
    }
    if (best < 0) break
    used[best] = 1
    tour.push({ index: best, reversed })
    x = reversed ? sx[best] : ex[best]
    y = reversed ? sy[best] : ey[best]
  }
  return tour
}

/** Reverses stretches of the tour wherever that shortens the two joins around them. */
function twoOptImprove(legs: TourLeg[], polylines: PlotPolyline[], start: Point): TourLeg[] {
  const tour = [...legs]
  const entry = (leg: TourLeg) => (leg.reversed ? endOf : startOf)(polylines[leg.index])
  const exit = (leg: TourLeg) => (leg.reversed ? startOf : endOf)(polylines[leg.index])

  for (let pass = 0; pass < TWO_OPT_PASSES; pass++) {
    let improved = false
    for (let i = 0; i < tour.length; i++) {
      const before = i === 0 ? start : exit(tour[i - 1])
      for (let k = i; k < tour.length; k++) {
        const after = k + 1 < tour.length ? entry(tour[k + 1]) : null
        const current = dist(before, entry(tour[i])) + (after ? dist(exit(tour[k]), after) : 0)
        const flipped = dist(before, exit(tour[k])) + (after ? dist(entry(tour[i]), after) : 0)
        if (flipped >= current - 1e-9) continue
        const segment = tour
          .slice(i, k + 1)
          .reverse()
          .map((leg) => ({ index: leg.index, reversed: !leg.reversed }))
        for (let j = 0; j < segment.length; j++) tour[i + j] = segment[j]
        improved = true
      }
    }
    if (!improved) break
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
