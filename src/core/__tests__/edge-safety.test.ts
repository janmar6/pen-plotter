import { describe, expect, it } from 'vitest'
import { distanceToRectEdge, orientOpenPolylinesAwayFromEdge } from '../edge-safety'
import type { PlotPolyline } from '../plot-model'
import type { Bounds } from '../geometry'

const paper: Bounds = { minX: 0, minY: 0, maxX: 200, maxY: 300 }

describe('distanceToRectEdge', () => {
  it('is the distance to the nearest of the four edges', () => {
    expect(distanceToRectEdge({ x: 5, y: 150 }, paper)).toBeCloseTo(5)
    expect(distanceToRectEdge({ x: 100, y: 295 }, paper)).toBeCloseTo(5)
    expect(distanceToRectEdge({ x: 100, y: 150 }, paper)).toBeCloseTo(100)
  })

  it('is negative outside the rectangle', () => {
    expect(distanceToRectEdge({ x: -3, y: 150 }, paper)).toBeCloseTo(-3)
  })
})

describe('orientOpenPolylinesAwayFromEdge', () => {
  it('reverses a stroke so the pen touches down away from the paper edge', () => {
    // A line running from the bottom edge (y=300) up to the middle of the page.
    const line: PlotPolyline = {
      closed: false,
      points: [
        { x: 100, y: 299 }, // 1mm from the bottom edge
        { x: 100, y: 150 }, // dead center
      ],
    }

    const [oriented] = orientOpenPolylinesAwayFromEdge([line], paper)

    expect(oriented.points[0]).toEqual({ x: 100, y: 150 })
    expect(oriented.points[1]).toEqual({ x: 100, y: 299 })
  })

  it('leaves a stroke alone when neither end is near the edge', () => {
    const line: PlotPolyline = {
      closed: false,
      points: [
        { x: 80, y: 140 },
        { x: 120, y: 160 },
      ],
    }

    const [oriented] = orientOpenPolylinesAwayFromEdge([line], paper)
    expect(oriented).toEqual(line)
  })

  it('leaves closed loops and dots untouched', () => {
    const loop: PlotPolyline = {
      closed: true,
      points: [
        { x: 100, y: 299 },
        { x: 150, y: 299 },
        { x: 150, y: 250 },
      ],
    }
    const dot: PlotPolyline = { closed: false, dot: true, points: [{ x: 1, y: 1 }] }

    const [orientedLoop, orientedDot] = orientOpenPolylinesAwayFromEdge([loop, dot], paper)
    expect(orientedLoop).toEqual(loop)
    expect(orientedDot).toEqual(dot)
  })

  it('does not reverse when the near-edge point is already last', () => {
    const line: PlotPolyline = {
      closed: false,
      points: [
        { x: 100, y: 150 },
        { x: 100, y: 299 },
      ],
    }

    const [oriented] = orientOpenPolylinesAwayFromEdge([line], paper)
    expect(oriented).toEqual(line)
  })
})
