import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { getCanvasSize } from './canvas-sizes'
import type { Drawable, Point, Rectangle, TextObject } from './scene-model'

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number }

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function lineAngle(start: Point, end: Point): number {
  return Math.atan2(end.y - start.y, end.x - start.x)
}

export function getShapeNodePosition(object: Drawable): Point {
  if (object.type === 'rectangle') {
    return { x: object.x + object.width / 2, y: object.y + object.height / 2 }
  }
  if (object.type === 'text') {
    return { x: object.position.x, y: object.position.y }
  }
  // Polygon/polyline points are stored in world mm — group stays at origin.
  return { x: 0, y: 0 }
}

type RectTransformOptions = {
  snapAspect?: boolean
  snapRotation?: boolean
}

export function rectangleFromNodeTransform(
  rectBase: Pick<Rectangle, 'width' | 'height' | 'rotation'>,
  nodeX: number,
  nodeY: number,
  scaleX: number,
  scaleY: number,
  rotDelta: number,
  options: RectTransformOptions = {},
): Pick<Rectangle, 'x' | 'y' | 'width' | 'height' | 'rotation'> | null {
  let sx = scaleX
  let sy = scaleY

  if (options.snapAspect) {
    const uniform = (Math.abs(sx) + Math.abs(sy)) / 2
    sx = uniform
    sy = uniform
  }

  const width = Math.abs(rectBase.width * sx)
  const height = Math.abs(rectBase.height * sy)
  if (width <= 0.5 || height <= 0.5) return null

  let rotation = rectBase.rotation + rotDelta
  if (options.snapRotation) {
    rotation = snapRotation(rotation)
  }

  return {
    x: nodeX - width / 2,
    y: nodeY - height / 2,
    width,
    height,
    rotation,
  }
}

export function textFromNodeLocalTransform(
  paths: Point[][],
  baseFontSize: number,
  nodeTransform: { point: (p: Point) => Point; decompose: () => { scaleX: number } },
): Pick<TextObject, 'position' | 'fontSize' | 'paths'> {
  const scale = Math.abs(nodeTransform.decompose().scaleX)
  const newPaths = paths.map((path) => path.map((p) => nodeTransform.point(p)))
  const allPts = newPaths.flat()
  const minX = Math.min(...allPts.map((p) => p.x))
  const minY = Math.min(...allPts.map((p) => p.y))

  return {
    position: { x: minX, y: minY },
    fontSize: Math.round(baseFontSize * scale * 10) / 10,
    paths: newPaths.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
  }
}

/** Re-centers freshly laid-out (unrotated) text paths and re-applies a previously baked-in rotation. */
export function applyBakedTextRotation(
  paths: Point[][],
  rotationDeg: number,
): { position: Point; paths: Point[][] } {
  if (!rotationDeg) {
    const allPts = paths.flat()
    const minX = Math.min(...allPts.map((p) => p.x))
    const minY = Math.min(...allPts.map((p) => p.y))
    return {
      position: { x: minX, y: minY },
      paths: paths.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
    }
  }

  const allPts = paths.flat()
  const minX = Math.min(...allPts.map((p) => p.x))
  const maxX = Math.max(...allPts.map((p) => p.x))
  const minY = Math.min(...allPts.map((p) => p.y))
  const maxY = Math.max(...allPts.map((p) => p.y))
  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }

  const rotated = paths.map((path) => transformPoints(path, center, rotationDeg, 1, 1))
  const allPts2 = rotated.flat()
  const minX2 = Math.min(...allPts2.map((p) => p.x))
  const minY2 = Math.min(...allPts2.map((p) => p.y))
  return {
    position: { x: minX2, y: minY2 },
    paths: rotated.map((path) => path.map((p) => ({ x: p.x - minX2, y: p.y - minY2 }))),
  }
}

export function getObjectPivot(object: Drawable): Point {
  const bounds = getObjectBounds(object)
  if (!bounds) return { x: 0, y: 0 }
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  }
}

export function getRotationHandleAnchor(object: Drawable, offsetMm = 8): Point | null {
  if (object.type === 'rectangle') {
    const cx = object.x + object.width / 2
    const cy = object.y + object.height / 2
    const hw = Math.abs(object.width) / 2
    const hh = Math.abs(object.height) / 2
    const rad = (object.rotation * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const cornerX = cx + hw * cos + hh * sin
    const cornerY = cy + hw * sin - hh * cos
    const dx = cornerX - cx
    const dy = cornerY - cy
    const len = Math.hypot(dx, dy) || 1
    return {
      x: cornerX + (dx / len) * offsetMm,
      y: cornerY + (dy / len) * offsetMm,
    }
  }

  const bounds = getObjectBounds(object)
  if (!bounds) return null
  return {
    x: bounds.maxX + offsetMm * 0.7,
    y: bounds.minY - offsetMm * 0.7,
  }
}

export function applyRotationDelta(
  object: Drawable,
  pivot: Point,
  deltaDeg: number,
): Partial<Drawable> {
  switch (object.type) {
    case 'line': {
      const [start, end] = transformPoints([object.start, object.end], pivot, deltaDeg, 1, 1)
      return { start, end }
    }
    case 'circle': {
      const [center] = transformPoints([object.center], pivot, deltaDeg, 1, 1)
      return { center }
    }
    case 'rectangle': {
      const cx = object.x + object.width / 2
      const cy = object.y + object.height / 2
      const [newCenter] = transformPoints([{ x: cx, y: cy }], pivot, deltaDeg, 1, 1)
      return {
        x: newCenter.x - object.width / 2,
        y: newCenter.y - object.height / 2,
        rotation: object.rotation + deltaDeg,
      }
    }
    case 'text': {
      const worldPaths = object.paths.map((path) =>
        path.map((p) => ({ x: p.x + object.position.x, y: p.y + object.position.y })),
      )
      const rotated = worldPaths.map((path) => transformPoints(path, pivot, deltaDeg, 1, 1))
      const allPts = rotated.flat()
      const minX = Math.min(...allPts.map((p) => p.x))
      const minY = Math.min(...allPts.map((p) => p.y))
      return {
        position: { x: minX, y: minY },
        paths: rotated.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
        rotation: (((object.rotation ?? 0) + deltaDeg) % 360 + 360) % 360,
      }
    }
    case 'polyline':
    case 'polygon':
      return { points: transformPoints(object.points, pivot, deltaDeg, 1, 1) }
    case 'pixelGrid': {
      const [origin] = transformPoints([{ x: object.x, y: object.y }], pivot, deltaDeg, 1, 1)
      return { x: origin.x, y: origin.y }
    }
    case 'lineArt': {
      const worldPaths = object.paths.map((path) =>
        path.map((p) => ({ x: p.x + object.x, y: p.y + object.y })),
      )
      const rotated = worldPaths.map((path) => transformPoints(path, pivot, deltaDeg, 1, 1))
      const allPts = rotated.flat()
      const minX = Math.min(...allPts.map((p) => p.x))
      const minY = Math.min(...allPts.map((p) => p.y))
      return {
        x: minX,
        y: minY,
        paths: rotated.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
      }
    }
    default:
      return {}
  }
}

export function getObjectRotation(object: Drawable): number {
  return object.type === 'rectangle' ? object.rotation : 0
}

export function paperSizeForRotation(
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
): { widthMm: number; heightMm: number } {
  const { widthMm: W, heightMm: H } = getCanvasSize(canvasSize)
  const swapped = pageRotation === 90 || pageRotation === 270
  return swapped ? { widthMm: H, heightMm: W } : { widthMm: W, heightMm: H }
}

/** Rotate page by ±90° — content rotates around page center without shifting. */
export function transformSceneForPageRotation(
  objects: Drawable[],
  canvasSize: CanvasSizeId,
  fromRotation: PageRotation,
  deltaDeg: 90 | -90,
): Drawable[] {
  const toRotation = (((fromRotation + deltaDeg) % 360) + 360) % 360 as PageRotation
  const cur = paperSizeForRotation(canvasSize, fromRotation)
  const next = paperSizeForRotation(canvasSize, toRotation)
  const oldCenter = { x: cur.widthMm / 2, y: cur.heightMm / 2 }
  const newCenter = { x: next.widthMm / 2, y: next.heightMm / 2 }
  const tx = newCenter.x - oldCenter.x
  const ty = newCenter.y - oldCenter.y

  return objects.map((obj) => {
    const rotated = { ...obj, ...applyRotationDelta(obj, oldCenter, deltaDeg) } as Drawable
    return translateObject(rotated, tx, ty)
  })
}

/** Point that stays fixed when resizing via a Konva Transformer anchor. */
export function getResizeFixedPoint(bounds: Bounds, anchor: string): Point {
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  switch (anchor) {
    case 'top-left':
      return { x: bounds.maxX, y: bounds.maxY }
    case 'top-right':
      return { x: bounds.minX, y: bounds.maxY }
    case 'bottom-left':
      return { x: bounds.maxX, y: bounds.minY }
    case 'bottom-right':
      return { x: bounds.minX, y: bounds.minY }
    case 'middle-left':
      return { x: bounds.maxX, y: cy }
    case 'middle-right':
      return { x: bounds.minX, y: cy }
    case 'top-center':
      return { x: cx, y: bounds.maxY }
    case 'bottom-center':
      return { x: cx, y: bounds.minY }
    default:
      return { x: cx, y: cy }
  }
}

export function getObjectBounds(object: Drawable): Bounds | null {
  const points = getObjectPoints(object)
  if (points.length === 0) return null

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }

  return { minX, minY, maxX, maxY }
}

export function getObjectPoints(object: Drawable): Point[] {
  switch (object.type) {
    case 'line':
      return [object.start, object.end]
    case 'polyline':
    case 'polygon':
      return object.points
    case 'circle':
      return [
        { x: object.center.x - object.radius, y: object.center.y - object.radius },
        { x: object.center.x + object.radius, y: object.center.y + object.radius },
      ]
    case 'rectangle': {
      const cx = object.x + object.width / 2
      const cy = object.y + object.height / 2
      const corners = [
        { x: object.x, y: object.y },
        { x: object.x + object.width, y: object.y },
        { x: object.x + object.width, y: object.y + object.height },
        { x: object.x, y: object.y + object.height },
      ]
      return transformPoints(corners, { x: cx, y: cy }, object.rotation, 1, 1)
    }
    case 'text':
      return object.paths.flatMap((path) =>
        path.map((p) => ({ x: p.x + object.position.x, y: p.y + object.position.y })),
      )
    case 'pixelGrid':
      return [
        { x: object.x, y: object.y },
        {
          x: object.x + object.cols * object.cellWidthMm,
          y: object.y + object.rows * object.cellHeightMm,
        },
      ]
    case 'lineArt':
      return [
        { x: object.x, y: object.y },
        { x: object.x + object.widthMm, y: object.y },
        { x: object.x + object.widthMm, y: object.y + object.heightMm },
        { x: object.x, y: object.y + object.heightMm },
        ...object.paths.flatMap((path) =>
          path.map((p) => ({ x: p.x + object.x, y: p.y + object.y })),
        ),
      ]
  }
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

export function rectFromPoints(a: Point, b: Point): Bounds {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  }
}

export function normalizeRectangle(a: Point, b: Point) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

export function translateObject(object: Drawable, dx: number, dy: number): Drawable {
  switch (object.type) {
    case 'line':
      return {
        ...object,
        start: { x: object.start.x + dx, y: object.start.y + dy },
        end: { x: object.end.x + dx, y: object.end.y + dy },
      }
    case 'polyline':
    case 'polygon':
      return {
        ...object,
        points: object.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      }
    case 'circle':
      return {
        ...object,
        center: { x: object.center.x + dx, y: object.center.y + dy },
      }
    case 'rectangle':
      return { ...object, x: object.x + dx, y: object.y + dy }
    case 'text':
      return {
        ...object,
        position: { x: object.position.x + dx, y: object.position.y + dy },
      }
    case 'pixelGrid':
      return { ...object, x: object.x + dx, y: object.y + dy }
    case 'lineArt':
      return { ...object, x: object.x + dx, y: object.y + dy }
  }
}

export function transformPoints(
  points: Point[],
  center: Point,
  rotationDeg: number,
  scaleX: number,
  scaleY: number,
): Point[] {
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  return points.map((p) => {
    const lx = p.x - center.x
    const ly = p.y - center.y
    const sx = lx * scaleX
    const sy = ly * scaleY
    return {
      x: center.x + sx * cos - sy * sin,
      y: center.y + sx * sin + sy * cos,
    }
  })
}

export function transformObject(
  object: Drawable,
  center: Point,
  rotationDeg: number,
  scaleX: number,
  scaleY: number,
): Drawable {
  switch (object.type) {
    case 'line': {
      const [start, end] = transformPoints([object.start, object.end], center, rotationDeg, scaleX, scaleY)
      return { ...object, start, end }
    }
    case 'polyline':
    case 'polygon':
      return {
        ...object,
        points: transformPoints(object.points, center, rotationDeg, scaleX, scaleY),
      }
    case 'circle': {
      const uniform = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      const [centerPt] = transformPoints([object.center], center, rotationDeg, 1, 1)
      return { ...object, center: centerPt, radius: object.radius * uniform }
    }
    case 'rectangle': {
      const cx = object.x + object.width / 2
      const cy = object.y + object.height / 2
      const [newCenter] = transformPoints([{ x: cx, y: cy }], center, rotationDeg, 1, 1)
      const w = object.width * scaleX
      const h = object.height * scaleY
      return {
        ...object,
        x: newCenter.x - w / 2,
        y: newCenter.y - h / 2,
        width: w,
        height: h,
        rotation: object.rotation + rotationDeg,
      }
    }
    case 'text': {
      const worldPaths = object.paths.map((path) =>
        path.map((p) => ({ x: p.x + object.position.x, y: p.y + object.position.y })),
      )
      const newPaths = worldPaths.map((path) =>
        transformPoints(path, center, rotationDeg, scaleX, scaleY),
      )
      const allPts = newPaths.flat()
      const minX = Math.min(...allPts.map((p) => p.x))
      const minY = Math.min(...allPts.map((p) => p.y))
      const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      return {
        ...object,
        position: { x: minX, y: minY },
        fontSize: object.fontSize * avgScale,
        paths: newPaths.map((path) =>
          path.map((p) => ({ x: p.x - minX, y: p.y - minY })),
        ),
      }
    }
    case 'pixelGrid': {
      const uniform = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      const [origin] = transformPoints(
        [{ x: object.x, y: object.y }],
        center,
        rotationDeg,
        scaleX,
        scaleY,
      )
      return {
        ...object,
        x: origin.x,
        y: origin.y,
        cellWidthMm: object.cellWidthMm * uniform,
        cellHeightMm: object.cellHeightMm * uniform,
      }
    }
    case 'lineArt': {
      const worldPaths = object.paths.map((path) =>
        path.map((p) => ({ x: p.x + object.x, y: p.y + object.y })),
      )
      const newPaths = worldPaths.map((path) =>
        transformPoints(path, center, rotationDeg, scaleX, scaleY),
      )
      const allPts = newPaths.flat()
      if (allPts.length === 0) return object
      const minX = Math.min(...allPts.map((p) => p.x))
      const minY = Math.min(...allPts.map((p) => p.y))
      const maxX = Math.max(...allPts.map((p) => p.x))
      const maxY = Math.max(...allPts.map((p) => p.y))
      const lineArtUniform = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      return {
        ...object,
        x: minX,
        y: minY,
        widthMm: Math.max(0.1, maxX - minX),
        heightMm: Math.max(0.1, maxY - minY),
        paths: newPaths.map((path) =>
          path.map((p) => ({ x: p.x - minX, y: p.y - minY })),
        ),
        // simplify/minLineLength are absolute-mm tolerances tuned for the object's
        // size at extraction time — rescale them so re-editing after a resize
        // doesn't re-run extraction with wildly mismatched tolerances.
        source: object.source
          ? {
              ...object.source,
              settings: {
                ...object.source.settings,
                simplify: object.source.settings.simplify * lineArtUniform,
                minLineLength: object.source.settings.minLineLength * lineArtUniform,
              },
            }
          : object.source,
      }
    }
  }
}

const SNAP_ANGLES = [0, 45, 90, 135, 180, -45, -90, -135]

export function snapLineEnd(start: Point, end: Point, snap: boolean): Point {
  if (!snap) return end

  const dx = end.x - start.x
  const dy = end.y - start.y
  const len = Math.hypot(dx, dy)
  if (len < 0.5) return end

  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI

  let bestAngle = SNAP_ANGLES[0]
  let bestDiff = Infinity
  for (const candidate of SNAP_ANGLES) {
    const diff = Math.abs(((angleDeg - candidate + 180) % 360) - 180)
    if (diff < bestDiff) {
      bestDiff = diff
      bestAngle = candidate
    }
  }

  if (bestDiff <= 10) {
    const rad = (bestAngle * Math.PI) / 180
    return {
      x: start.x + Math.cos(rad) * len,
      y: start.y + Math.sin(rad) * len,
    }
  }

  return end
}

export function setLineLength(start: Point, end: Point, length: number): Point {
  const len = distance(start, end)
  if (len < 0.001) return end
  const t = length / len
  return {
    x: start.x + (end.x - start.x) * t,
    y: start.y + (end.y - start.y) * t,
  }
}

export function setRectangleSize(
  anchor: Point,
  opposite: Point,
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } {
  const signX = opposite.x >= anchor.x ? 1 : -1
  const signY = opposite.y >= anchor.y ? 1 : -1
  const x = signX > 0 ? anchor.x : anchor.x - width
  const y = signY > 0 ? anchor.y : anchor.y - height
  return { x, y, width, height }
}

export function formatMm(value: number): string {
  return `${value.toFixed(1)} mm`
}

export function formatMmNumber(value: number): string {
  return value.toFixed(1)
}

export function parseMmInput(value: string): number | null {
  const n = parseFloat(value.replace(/mm/gi, '').trim())
  return Number.isFinite(n) && n > 0 ? n : null
}

export function snapRotation(degrees: number): number {
  return Math.round(degrees / 45) * 45
}

export const DEFAULT_GRID_SIZE_MM = 5

export function snapToGrid(point: Point, gridSize: number): Point {
  if (gridSize <= 0) return point
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize,
  }
}
