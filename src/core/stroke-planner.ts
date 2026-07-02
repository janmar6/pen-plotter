import type { MachineProfile, PlotMove, PlotPlan, PlotPolyline } from './plot-model'
import { optimizePolylineOrder } from './path-optimizer'

function updateBounds(
  bounds: PlotPlan['bounds'],
  x: number,
  y: number,
): PlotPlan['bounds'] {
  return {
    minX: Math.min(bounds.minX, x),
    minY: Math.min(bounds.minY, y),
    maxX: Math.max(bounds.maxX, x),
    maxY: Math.max(bounds.maxY, y),
  }
}

export type StrokePlanningOptions = {
  optimizeOrder?: boolean
}

export function planStrokes(
  polylines: PlotPolyline[],
  profile: MachineProfile,
  warnings: string[] = [],
  options: StrokePlanningOptions = {},
): PlotPlan {
  const moves: PlotMove[] = []
  let bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const optimizeOrder = options.optimizeOrder ?? true

  const ordered =
    optimizeOrder && polylines.length > 1
      ? optimizePolylineOrder(polylines)
      : polylines.filter((p) => p.dot || p.points.length >= 2)

  for (const poly of ordered) {
    if (poly.dot && poly.points.length >= 1) {
      const p = poly.points[0]
      moves.push({ x: p.x, y: p.y, pen: 'up', feed: profile.travelFeedMmMin })
      bounds = updateBounds(bounds, p.x, p.y)
      moves.push({ x: p.x, y: p.y, pen: 'down', feed: profile.drawFeedMmMin, dwell: true })
      continue
    }

    if (poly.points.length < 2) continue

    const [first, ...rest] = poly.points
    const drawFeed = poly.feed ?? profile.drawFeedMmMin

    moves.push({ x: first.x, y: first.y, pen: 'up', feed: profile.travelFeedMmMin })
    bounds = updateBounds(bounds, first.x, first.y)

    moves.push({ x: first.x, y: first.y, pen: 'down', feed: drawFeed })

    for (const p of rest) {
      moves.push({ x: p.x, y: p.y, pen: 'down', feed: drawFeed })
      bounds = updateBounds(bounds, p.x, p.y)
    }

    if (poly.closed && rest.length > 0) {
      moves.push({ x: first.x, y: first.y, pen: 'down', feed: drawFeed })
    }
  }

  if (moves.length === 0) {
    bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 }
    warnings = [...warnings, 'No drawable paths in scene.']
  }

  return { moves, bounds, warnings }
}
