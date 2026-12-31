import { pointInPolygon } from './fill-patterns'
import { getObjectBounds } from './geometry'
import { drawableToTaggedPolylines } from './normalize-paths'
import { simplifyRdp } from './line-art-pixels'
import type { Drawable, EraserStroke, LineArt, Point } from './scene-model'

export const DEFAULT_ERASER_MM = 4
export const MIN_ERASER_MM = 0.5
export const MAX_ERASER_MM = 30
/** How closely lines are followed, in mm. */
const STEP_MM = 0.1
/** What is left of a line that was cut has to be this long to be worth lowering the pen. */
const CRUMB_MM = 0.3
/** A single tap of the pen, as a stroke that is too short to see. */
const DOT_MM = 0.05

const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

const lengthOf = (path: Point[]) => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0)

/**
 * The parts of a line that aren't gone, or null when all of it stays. `mayTouch` rules out
 * most segments without following them.
 */
export function clipPath(path: Point[], isGone: (p: Point) => boolean, step = STEP_MM, mayTouch: (a: Point, b: Point) => boolean = () => true): Point[][] | null {
  if (path.length === 0) return null
  const parts: Point[][] = []
  let isCut = isGone(path[0])
  let part: Point[] = isCut ? [] : [path[0]]
  let wasCut = isCut
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]]
    if (mayTouch(a, b)) {
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step))
      for (let k = 1; k <= steps; k++) {
        if (isGone(mix(a, b, k / steps)) === isCut) continue
        // Closes in on the edge, so the ends don't look frayed.
        let [low, high] = [(k - 1) / steps, k / steps]
        for (let n = 0; n < 5; n++) {
          const middle = (low + high) / 2
          if (isGone(mix(a, b, middle)) === isCut) low = middle
          else high = middle
        }
        const edge = mix(a, b, isCut ? high : low)
        if (isCut) part = [edge]
        else {
          parts.push([...part, edge])
          part = []
        }
        isCut = !isCut
        wasCut = true
      }
    }
    if (!isCut) part.push(b)
  }
  if (!wasCut) return null
  if (part.length > 1) parts.push(part)
  const [first, last] = [path[0], path[path.length - 1]]
  // A closed line has no end where it was begun.
  const isClosed = path.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 0.01
  if (isClosed && parts.length > 1 && parts[0][0] === first && parts[parts.length - 1].at(-1) === last) {
    parts[0] = [...parts.pop()!, ...parts[0].slice(1)]
  }
  return parts.filter((p) => lengthOf(p) >= CRUMB_MM)
}

const pointsOf = ({ points, isArea }: EraserStroke) => (isArea ? points : simplifyRdp(points, 0.05))

function strokeArea(stroke: EraserStroke) {
  const points = pointsOf(stroke)
  const reach = stroke.radius
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const box = {
    minX: xs.reduce((a, b) => Math.min(a, b), Infinity) - reach,
    maxX: xs.reduce((a, b) => Math.max(a, b), -Infinity) + reach,
    minY: ys.reduce((a, b) => Math.min(a, b), Infinity) - reach,
    maxY: ys.reduce((a, b) => Math.max(a, b), -Infinity) + reach,
  }
  const isGone = (p: Point) => {
    if (p.x < box.minX || p.x > box.maxX || p.y < box.minY || p.y > box.maxY) return false
    if (stroke.isArea) return pointInPolygon(p, points)
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[Math.max(0, i - 1)], points[i]]
      const [dx, dy] = [b.x - a.x, b.y - a.y]
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) <= reach) return true
    }
    return false
  }
  const mayTouch = (a: Point, b: Point) =>
    Math.max(a.x, b.x) >= box.minX && Math.min(a.x, b.x) <= box.maxX && Math.max(a.y, b.y) >= box.minY && Math.min(a.y, b.y) <= box.maxY
  return { box, isGone, mayTouch }
}

/**
 * What is left of an object after rubbing over it: the same object if it wasn't hit, nothing,
 * or loose lines. `newId` names the pieces when there are several.
 */
export function eraseFrom(object: Drawable, stroke: EraserStroke, newId: () => string): Drawable[] {
  if (stroke.points.length === 0) return [object]
  const { box, isGone, mayTouch } = strokeArea(stroke)
  const bounds = getObjectBounds(object)
  if (!bounds || bounds.minX > box.maxX || bounds.maxX < box.minX || bounds.minY > box.maxY || bounds.maxY < box.minY) return [object]

  if (object.type === 'lineArt') {
    let isHit = false
    const { x, y } = object
    const isGoneHere = (p: Point) => isGone({ x: p.x + x, y: p.y + y })
    const mayTouchHere = (a: Point, b: Point) => mayTouch({ x: a.x + x, y: a.y + y }, { x: b.x + x, y: b.y + y })
    const paths = object.paths.flatMap((path) => {
      const parts = clipPath(path, isGoneHere, STEP_MM, mayTouchHere)
      if (parts) isHit = true
      return parts ?? [path]
    })
    if (!isHit) return [object]
    if (paths.length === 0) return []
    // Remembered, so changing the picture or pattern later doesn't bring the lines back.
    const here = { ...stroke, points: pointsOf(stroke).map((p) => ({ x: p.x - x, y: p.y - y })) }
    return [{ ...object, paths, ...(object.source || object.pattern || object.structure ? { erased: [...(object.erased ?? []), here] } : {}) }]
  }

  const lines = drawableToTaggedPolylines(object)
  let isHit = false
  const left = lines.flatMap(({ points, dot }) => {
    if (dot) {
      if (isGone(points[0])) isHit = true
      else return [[points[0], { x: points[0].x + DOT_MM, y: points[0].y }]]
      return []
    }
    const parts = clipPath(points, isGone, STEP_MM, mayTouch)
    if (parts) isHit = true
    return parts ?? [points]
  })
  if (!isHit) return [object]
  if (left.length === 0) return []
  const { id, stroke: pen } = object
  // A single line falls apart into lines; text, fills and pictures stay together.
  if (lines.length === 1) return left.map((points, i) => ({ type: 'polyline', points, id: i === 0 ? id : newId(), stroke: pen }))
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const path of left) {
    for (const p of path) [minX, minY, maxX, maxY] = [Math.min(minX, p.x), Math.min(minY, p.y), Math.max(maxX, p.x), Math.max(maxY, p.y)]
  }
  return [
    {
      type: 'lineArt',
      id,
      stroke: pen,
      x: minX,
      y: minY,
      widthMm: Math.max(0.1, maxX - minX),
      heightMm: Math.max(0.1, maxY - minY),
      paths: left.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
      ...(object.type === 'text' ? { title: object.content } : {}),
    },
  ]
}

/** What was erased from a picture, as it lies on the upright one: 0–1 across and down, the radius against the width. */
export function erasedOnPicture(art: LineArt): EraserStroke[] {
  const upright = art.uprightMm ?? { width: art.widthMm, height: art.heightMm }
  const angle = (-(art.turnedDeg ?? 0) * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return (art.erased ?? []).map(({ points, radius, ...stroke }) => ({
    ...stroke,
    radius: radius / upright.width,
    points: points.map((p) => {
      const [dx, dy] = [p.x - art.widthMm / 2, p.y - art.heightMm / 2]
      const [x, y] = [dx * cos - dy * sin, dx * sin + dy * cos]
      return { x: (art.isMirrored ? -x : x) / upright.width + 0.5, y: y / upright.height + 0.5 }
    }),
  }))
}
