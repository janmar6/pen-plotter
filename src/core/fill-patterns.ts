import type { Circle, Drawable, Point, Polygon, Rectangle } from './scene-model'

export type FillPatternId = 'none' | 'dots' | 'hex' | 'hexLines' | 'square' | 'circles'

export type FillStyle = {
  pattern: Exclude<FillPatternId, 'none'>
  /** Grid pitch / spacing (mm). */
  sizeMm: number
  /** Circle radius for the circles pattern (mm). */
  circleSizeMm?: number
}

export const DEFAULT_PATTERN_SIZE_MM = 5
export const DEFAULT_CIRCLE_SIZE_MM = 2

const CIRCLE_BOUNDARY_SEGMENTS = 64
const DOT_SEGMENTS = 12

export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x
    const yi = polygon[i].y
    const xj = polygon[j].x
    const yj = polygon[j].y
    const intersect =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function segmentIntersection(a: Point, b: Point, c: Point, d: Point): number | null {
  const denom = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x)
  if (Math.abs(denom) < 1e-9) return null
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denom
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / denom
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return t
  return null
}

function clipSegmentToPolygon(a: Point, b: Point, polygon: Point[]): Point[][] {
  const ts = new Set<number>()
  if (pointInPolygon(a, polygon)) ts.add(0)
  if (pointInPolygon(b, polygon)) ts.add(1)

  for (let i = 0; i < polygon.length; i++) {
    const c = polygon[i]
    const d = polygon[(i + 1) % polygon.length]
    const t = segmentIntersection(a, b, c, d)
    if (t !== null) ts.add(t)
  }

  const sorted = [...ts].sort((x, y) => x - y)
  const out: Point[][] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const t0 = sorted[i]
    const t1 = sorted[i + 1]
    const mid = lerpPoint(a, b, (t0 + t1) / 2)
    if (pointInPolygon(mid, polygon)) {
      out.push([lerpPoint(a, b, t0), lerpPoint(a, b, t1)])
    }
  }
  return out
}

function boundsOfPolygon(polygon: Point[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of polygon) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { minX, minY, maxX, maxY }
}

function circlePolyline(center: Point, radius: number): Point[] {
  const pts: Point[] = []
  for (let i = 0; i <= DOT_SEGMENTS; i++) {
    const angle = (i / DOT_SEGMENTS) * Math.PI * 2
    pts.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    })
  }
  return pts
}

function squareGridPoints(minX: number, minY: number, maxX: number, maxY: number, pitch: number): Point[] {
  const pts: Point[] = []
  const x0 = Math.floor(minX / pitch) * pitch
  const y0 = Math.floor(minY / pitch) * pitch
  for (let y = y0; y <= maxY + pitch * 0.01; y += pitch) {
    for (let x = x0; x <= maxX + pitch * 0.01; x += pitch) {
      pts.push({ x, y })
    }
  }
  return pts
}

function hexagonVertices(center: Point, radius: number): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6
    pts.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    })
  }
  return pts
}

function hexGridPoints(minX: number, minY: number, maxX: number, maxY: number, pitch: number): Point[] {
  const pts: Point[] = []
  const rowH = pitch * (Math.sqrt(3) / 2)
  const y0 = Math.floor(minY / rowH) * rowH
  let row = 0
  for (let y = y0; y <= maxY + rowH * 0.01; y += rowH, row++) {
    const xOffset = row % 2 === 0 ? 0 : pitch / 2
    const x0 = Math.floor((minX - xOffset) / pitch) * pitch + xOffset
    for (let x = x0; x <= maxX + pitch * 0.01; x += pitch) {
      pts.push({ x, y })
    }
  }
  return pts
}

export function generateFillPattern(boundary: Point[], fill: FillStyle): Point[][] {
  if (boundary.length < 3 || fill.sizeMm <= 0) return []

  const pitch = fill.sizeMm
  const { minX, minY, maxX, maxY } = boundsOfPolygon(boundary)
  const paths: Point[][] = []

  switch (fill.pattern) {
    case 'square': {
      for (let y = minY; y <= maxY + 0.001; y += pitch) {
        for (const seg of clipSegmentToPolygon({ x: minX - 1, y }, { x: maxX + 1, y }, boundary)) {
          if (Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) >= 0.05) paths.push(seg)
        }
      }
      for (let x = minX; x <= maxX + 0.001; x += pitch) {
        for (const seg of clipSegmentToPolygon({ x, y: minY - 1 }, { x, y: maxY + 1 }, boundary)) {
          if (Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) >= 0.05) paths.push(seg)
        }
      }
      break
    }
    case 'dots': {
      const dotR = Math.min(pitch * 0.12, 0.4)
      for (const p of squareGridPoints(minX, minY, maxX, maxY, pitch)) {
        if (pointInPolygon(p, boundary)) paths.push(circlePolyline(p, dotR))
      }
      break
    }
    case 'hex': {
      const dotR = Math.min(pitch * 0.12, 0.4)
      for (const p of hexGridPoints(minX, minY, maxX, maxY, pitch)) {
        if (pointInPolygon(p, boundary)) paths.push(circlePolyline(p, dotR))
      }
      break
    }
    case 'hexLines': {
      const hexR = pitch * 0.5
      for (const center of hexGridPoints(minX, minY, maxX, maxY, pitch)) {
        const verts = hexagonVertices(center, hexR)
        for (let i = 0; i < 6; i++) {
          const a = verts[i]
          const b = verts[(i + 1) % 6]
          for (const seg of clipSegmentToPolygon(a, b, boundary)) {
            if (Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) >= 0.05) {
              paths.push(seg)
            }
          }
        }
      }
      break
    }
    case 'circles': {
      const r = fill.circleSizeMm ?? DEFAULT_CIRCLE_SIZE_MM
      for (const p of squareGridPoints(minX, minY, maxX, maxY, pitch)) {
        if (pointInPolygon(p, boundary)) paths.push(circlePolyline(p, r))
      }
      break
    }
  }

  return paths
}

export function rectangleBoundary(rect: Rectangle): Point[] {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const hw = Math.abs(rect.width) / 2
  const hh = Math.abs(rect.height) / 2
  const rad = (rect.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ]
  return corners.map(({ x, y }) => ({
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  }))
}

export function circleBoundary(circle: Circle): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < CIRCLE_BOUNDARY_SEGMENTS; i++) {
    const angle = (i / CIRCLE_BOUNDARY_SEGMENTS) * Math.PI * 2
    pts.push({
      x: circle.center.x + Math.cos(angle) * circle.radius,
      y: circle.center.y + Math.sin(angle) * circle.radius,
    })
  }
  return pts
}

export function polygonBoundary(polygon: Polygon): Point[] {
  return polygon.points.length >= 3 ? polygon.points : []
}

export function getShapeBoundary(object: Drawable): Point[] | null {
  switch (object.type) {
    case 'circle':
      return object.radius > 0 ? circleBoundary(object) : null
    case 'rectangle': {
      const w = Math.abs(object.width)
      const h = Math.abs(object.height)
      return w > 0 && h > 0 ? rectangleBoundary(object) : null
    }
    case 'polygon':
      return polygonBoundary(object)
    default:
      return null
  }
}

export function getShapeFillPaths(object: Drawable): Point[][] {
  const boundary = getShapeBoundary(object)
  if (!boundary || !('fill' in object) || !object.fill) return []
  return generateFillPattern(boundary, object.fill)
}

/** Rectangle outline is drawn in a centered local group — fill paths must match. */
export function rectangleLocalFillPaths(rect: Rectangle, paths: Point[][]): Point[][] {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const rad = (-rect.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  return paths.map((path) =>
    path.map((p) => {
      const dx = p.x - cx
      const dy = p.y - cy
      return { x: dx * cos - dy * sin, y: dx * sin + dy * cos }
    }),
  )
}
