import { type FillPath, getShapeFillPaths } from './fill-patterns'
import { expandPixelGrid } from './pixel-art'
import { transformPoints } from './geometry'
import type { Drawable, Point } from './scene-model'
import type { PlotPolyline } from './plot-model'

export type PlotPolylineRole = 'outline' | 'fill' | 'content'

export type TaggedPlotPolyline = PlotPolyline & {
  objectId: string
  role: PlotPolylineRole
}

const CIRCLE_SEGMENTS = 64
const MIN_SEGMENT_LEN = 0.01

function dedupePoints(points: Point[]): Point[] {
  if (points.length === 0) return []
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prev = out[out.length - 1]
    const p = points[i]
    if (Math.hypot(p.x - prev.x, p.y - prev.y) >= MIN_SEGMENT_LEN) {
      out.push(p)
    }
  }
  return out
}

function circleToPolyline(center: Point, radius: number): PlotPolyline {
  const points: Point[] = []
  for (let i = 0; i <= CIRCLE_SEGMENTS; i++) {
    const angle = (i / CIRCLE_SEGMENTS) * Math.PI * 2
    points.push({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    })
  }
  return { points, closed: true }
}

function rectangleToPolyline(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
): PlotPolyline {
  const cx = x + width / 2
  const cy = y + height / 2
  const corners = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]
  const points = transformPoints(corners, { x: cx, y: cy }, rotation, 1, 1)
  points.push(points[0])
  return { points: dedupePoints(points), closed: true }
}

function fillPathsToPolylines(paths: FillPath[]): PlotPolyline[] {
  return paths
    .map((path) => {
      if (path.dot && path.points.length >= 1) {
        return { points: [path.points[0]], closed: false, dot: true }
      }
      const points = dedupePoints(path.points)
      if (points.length < 2) return null
      return { points, closed: path.closed ?? false }
    })
    .filter((p): p is PlotPolyline => p !== null)
}

function drawableToPolylines(object: Drawable): PlotPolyline[] {
  return drawableToTaggedPolylines(object).map(({ points, closed, dot }) => ({
    points,
    closed,
    dot,
  }))
}

export function drawableToTaggedPolylines(object: Drawable): TaggedPlotPolyline[] {
  const out: TaggedPlotPolyline[] = []
  const id = object.id

  switch (object.type) {
    case 'line':
      out.push({ points: [object.start, object.end], closed: false, objectId: id, role: 'content' })
      break
    case 'polyline': {
      const points = dedupePoints(object.points)
      if (points.length >= 2) out.push({ points, closed: false, objectId: id, role: 'content' })
      break
    }
    case 'polygon': {
      const points = dedupePoints(object.points)
      if (points.length >= 3 && !object.fill?.hideOutline) {
        out.push({ points: [...points, points[0]], closed: true, objectId: id, role: 'outline' })
      }
      out.push(
        ...fillPathsToPolylines(getShapeFillPaths(object)).map((poly) => ({
          ...poly,
          objectId: id,
          role: 'fill' as const,
        })),
      )
      break
    }
    case 'circle':
      if (object.radius > 0) {
        if (!object.fill?.hideOutline) {
          out.push({ ...circleToPolyline(object.center, object.radius), objectId: id, role: 'outline' })
        }
        out.push(
          ...fillPathsToPolylines(getShapeFillPaths(object)).map((poly) => ({
            ...poly,
            objectId: id,
            role: 'fill' as const,
          })),
        )
      }
      break
    case 'rectangle': {
      const w = Math.abs(object.width)
      const h = Math.abs(object.height)
      if (w > 0 && h > 0) {
        if (!object.fill?.hideOutline) {
          out.push({
            ...rectangleToPolyline(object.x, object.y, w, h, object.rotation),
            objectId: id,
            role: 'outline',
          })
        }
        out.push(
          ...fillPathsToPolylines(getShapeFillPaths(object)).map((poly) => ({
            ...poly,
            objectId: id,
            role: 'fill' as const,
          })),
        )
      }
      break
    }
    case 'text':
      out.push(
        ...object.paths
          .map((path) => {
            const points = dedupePoints(
              path.map((p) => ({ x: p.x + object.position.x, y: p.y + object.position.y })),
            )
            return points.length >= 2
              ? { points, closed: false, objectId: id, role: 'content' as const }
              : null
          })
          .filter((p): p is NonNullable<typeof p> => p !== null),
      )
      break
    case 'pixelGrid':
      for (const prim of expandPixelGrid(object)) {
        switch (prim.type) {
          case 'circle':
            if (prim.radius > 0) {
              out.push({ ...circleToPolyline(prim.center, prim.radius), objectId: id, role: 'content' })
            }
            break
          case 'dot':
            out.push({ points: [prim.center], closed: false, dot: true, objectId: id, role: 'content' })
            break
          case 'segment':
            out.push({ points: [prim.a, prim.b], closed: false, objectId: id, role: 'content' })
            break
          case 'path':
            out.push({
              points: dedupePoints(prim.points),
              closed: false,
              objectId: id,
              role: 'content',
            })
            break
          case 'rect':
            out.push({
              ...rectangleToPolyline(prim.x, prim.y, prim.width, prim.height, 0),
              objectId: id,
              role: 'content',
            })
            break
        }
      }
      break
    case 'lineArt':
      for (const path of object.paths) {
        const points = dedupePoints(
          path.map((p) => ({ x: p.x + object.x, y: p.y + object.y })),
        )
        if (points.length >= 2) {
          out.push({ points, closed: false, objectId: id, role: 'content' })
        }
      }
      break
  }

  return out
}

export function normalizeSceneToPolylines(objects: Drawable[]): PlotPolyline[] {
  return objects.flatMap(drawableToPolylines)
}
