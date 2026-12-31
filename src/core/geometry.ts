import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { getCanvasSize } from './canvas-sizes'
import type { Drawable, Point, Rectangle, TextObject, LineArt, PixelGrid } from './scene-model'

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
    const { left, top, rotation } = textFrame(object)
    return fromTextFrame({ x: left, y: top }, rotation)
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
  wrapWidth: number | undefined,
  nodeTransform: { point: (p: Point) => Point; decompose: () => { scaleX: number } },
): Pick<TextObject, 'position' | 'fontSize' | 'wrapWidth' | 'paths'> {
  const scale = Math.abs(nodeTransform.decompose().scaleX)
  const newPaths = paths.map((path) => path.map((p) => nodeTransform.point(p)))
  const allPts = newPaths.flat()
  const minX = Math.min(...allPts.map((p) => p.x))
  const minY = Math.min(...allPts.map((p) => p.y))

  const fontSize = Math.round(baseFontSize * scale * 10) / 10

  return {
    position: { x: minX, y: minY },
    fontSize,
    // Scaled exactly like the font, so the lines keep breaking in the same places.
    ...(wrapWidth === undefined ? {} : { wrapWidth: (wrapWidth * fontSize) / baseFontSize }),
    paths: newPaths.map((path) => path.map((p) => ({ x: p.x - minX, y: p.y - minY }))),
  }
}

const turn = (p: Point, deg: number): Point => {
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }
}

/**
 * The box around text, measured along the text's own direction. Turning a point of it
 * by `rotation` around the page origin gives its place on the page.
 */
export type TextFrame = { left: number; top: number; width: number; height: number; rotation: number }

export function textFrame(text: TextObject): TextFrame {
  const rotation = text.rotation ?? 0
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const path of text.paths) {
    for (const p of path) {
      const q = turn({ x: p.x + text.position.x, y: p.y + text.position.y }, -rotation)
      left = Math.min(left, q.x)
      right = Math.max(right, q.x)
      top = Math.min(top, q.y)
      bottom = Math.max(bottom, q.y)
    }
  }
  if (!Number.isFinite(left)) {
    const q = turn(text.position, -rotation)
    return { left: q.x, top: q.y, width: text.wrapWidth ?? 0, height: 0, rotation }
  }
  return {
    left,
    top,
    width: Math.max(right - left, text.wrapWidth ?? 0),
    height: bottom - top,
    rotation,
  }
}

/** A point on the page, measured along the text's own direction. */
export const toTextFrame = (p: Point, rotation: number): Point => turn(p, -rotation)
export const fromTextFrame = (p: Point, rotation: number): Point => turn(p, rotation)

/** Text paths as they are inside its box: upright, from the box's top left corner. */
export function textLocalPaths(text: TextObject): Point[][] {
  const { left, top, rotation } = textFrame(text)
  return text.paths.map((path) =>
    path.map((p) => {
      const q = toTextFrame({ x: p.x + text.position.x, y: p.y + text.position.y }, rotation)
      return { x: q.x - left, y: q.y - top }
    }),
  )
}

/** New, unturned paths for existing text, kept where the text's box already is on the page. */
export function relayoutText(
  text: TextObject,
  rawPaths: Point[][],
  corner: { left: number; top: number } = textFrame(text),
): { position: Point; paths: Point[][] } {
  const all = rawPaths.flat()
  if (all.length === 0) return { position: text.position, paths: [] }
  const min = (points: Point[], axis: 'x' | 'y') =>
    points.reduce((low, p) => Math.min(low, p[axis]), Infinity)
  const dx = corner.left - min(all, 'x')
  const dy = corner.top - min(all, 'y')
  const placed = rawPaths.map((path) =>
    path.map((p) => turn({ x: p.x + dx, y: p.y + dy }, text.rotation ?? 0)),
  )
  const position = { x: min(placed.flat(), 'x'), y: min(placed.flat(), 'y') }
  return {
    position,
    paths: placed.map((path) => path.map((p) => ({ x: p.x - position.x, y: p.y - position.y }))),
  }
}

/** Space kept free at the page's edges when text is fitted to it. */
export const PAGE_MARGIN_MM = 10
/** Text starting close to the edge still gets lines this wide. */
export const MIN_FITTED_WIDTH_MM = 40

type PaperSize = { widthMm: number; heightMm: number }

/** How far text can run from its first corner, along its own direction, before it leaves the page. */
export function widthToPageEdge(text: TextObject, paper: PaperSize, marginMm = PAGE_MARGIN_MM): number {
  const { left, top, rotation } = textFrame(text)
  const start = fromTextFrame({ x: left, y: top }, rotation)
  const direction = turn({ x: 1, y: 0 }, rotation)
  const along = (from: number, step: number, size: number) =>
    Math.abs(step) < 1e-6 ? Infinity : ((step > 0 ? size - marginMm : marginMm) - from) / step
  return Math.min(
    along(start.x, direction.x, paper.widthMm),
    along(start.y, direction.y, paper.heightMm),
  )
}

export function getObjectPivot(object: Drawable): Point {
  if (object.type === 'text') {
    const { left, top, width, height, rotation } = textFrame(object)
    return fromTextFrame({ x: left + width / 2, y: top + height / 2 }, rotation)
  }
  const bounds = getObjectBounds(object)
  if (!bounds) return { x: 0, y: 0 }
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  }
}

export function getRotationHandleAnchor(object: Drawable, offsetMm = 8): Point | null {
  if (object.type === 'rectangle' || object.type === 'text') {
    const box = object.type === 'text' ? textFrame(object) : object
    const { x: cx, y: cy } =
      object.type === 'text'
        ? getObjectPivot(object)
        : { x: object.x + object.width / 2, y: object.y + object.height / 2 }
    const hw = Math.abs(box.width) / 2
    const hh = Math.abs(box.height) / 2
    const rad = (box.rotation * Math.PI) / 180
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
        rotation: normalizeDegrees((object.rotation ?? 0) + deltaDeg),
      }
    }
    case 'polyline':
    case 'polygon':
      return {
        points: transformPoints(object.points, pivot, deltaDeg, 1, 1),
        turnedDeg: normalizeDegrees(getObjectRotation(object) + deltaDeg),
      }
    case 'pixelGrid': {
      // The grid itself stays upright around its middle; `turnedDeg` turns what it draws.
      const halfW = (object.cols * object.cellWidthMm) / 2
      const halfH = (object.rows * object.cellHeightMm) / 2
      const middle = { x: object.x + halfW, y: object.y + halfH }
      const [moved] = transformPoints([middle], pivot, deltaDeg, 1, 1)
      return {
        x: moved.x - halfW,
        y: moved.y - halfH,
        turnedDeg: normalizeDegrees(getObjectRotation(object) + deltaDeg),
      }
    }
    case 'lineArt': {
      const upright = object.uprightMm ?? { width: object.widthMm, height: object.heightMm }
      const turnedDeg = normalizeDegrees(getObjectRotation(object) + deltaDeg)
      const [cos, sin] = [Math.abs(Math.cos((turnedDeg * Math.PI) / 180)), Math.abs(Math.sin((turnedDeg * Math.PI) / 180))]
      const widthMm = upright.width * cos + upright.height * sin
      const heightMm = upright.width * sin + upright.height * cos
      const [middle] = transformPoints([{ x: object.x + object.widthMm / 2, y: object.y + object.heightMm / 2 }], pivot, deltaDeg, 1, 1)
      const [x, y] = [middle.x - widthMm / 2, middle.y - heightMm / 2]
      return {
        x,
        y,
        widthMm,
        heightMm,
        uprightMm: upright,
        turnedDeg,
        paths: object.paths.map((path) => {
          const world = path.map((p) => ({ x: p.x + object.x, y: p.y + object.y }))
          return transformPoints(world, pivot, deltaDeg, 1, 1).map((p) => ({ x: p.x - x, y: p.y - y }))
        }),
        ...(object.erased
          ? {
              erased: object.erased.map((stroke) => {
                const world = stroke.points.map((p) => ({ x: p.x + object.x, y: p.y + object.y }))
                return { ...stroke, points: transformPoints(world, pivot, deltaDeg, 1, 1).map((p) => ({ x: p.x - x, y: p.y - y })) }
              }),
            }
          : {}),
      }
    }
    default:
      return {}
  }
}

const normalizeDegrees = (deg: number): number => ((deg % 360) + 360) % 360

/** Line art with the frame it had before it was turned, around the same middle. For editing it upright. */
export function uprightLineArt(art: LineArt): LineArt {
  if (!art.uprightMm) return art
  const { width, height } = art.uprightMm
  return { ...art, x: art.x + (art.widthMm - width) / 2, y: art.y + (art.heightMm - height) / 2, widthMm: width, heightMm: height }
}

export function getObjectRotation(object: Drawable): number {
  switch (object.type) {
    case 'rectangle':
      return object.rotation
    case 'text':
      return object.rotation ?? 0
    case 'polyline':
    case 'polygon':
    case 'pixelGrid':
    case 'lineArt':
      return object.turnedDeg ?? 0
    default:
      return 0
  }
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
    case 'pixelGrid': {
      const { x, y } = object
      const right = x + object.cols * object.cellWidthMm
      const bottom = y + object.rows * object.cellHeightMm
      const corners = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }]
      const middle = { x: (x + right) / 2, y: (y + bottom) / 2 }
      return transformPoints(corners, middle, object.turnedDeg ?? 0, 1, 1)
    }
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

/** How a picture is turned and mirrored after a transform that may flip it. */
function turnedPicture(art: PixelGrid | LineArt, rotationDeg: number, scaleX: number, scaleY: number): Pick<LineArt, 'turnedDeg' | 'isMirrored'> {
  const isFlip = scaleX * scaleY < 0
  // Upside down is the same as mirrored and turned halfway.
  const turned = rotationDeg + (scaleY < 0 ? 180 : 0) + (isFlip ? -1 : 1) * (art.turnedDeg ?? 0)
  return { turnedDeg: normalizeDegrees(turned), isMirrored: isFlip !== (art.isMirrored ?? false) }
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
      const [centerPt] = transformPoints([object.center], center, rotationDeg, scaleX, scaleY)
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
        ...(object.wrapWidth === undefined ? {} : { wrapWidth: object.wrapWidth * avgScale }),
        paths: newPaths.map((path) =>
          path.map((p) => ({ x: p.x - minX, y: p.y - minY })),
        ),
      }
    }
    case 'pixelGrid': {
      const uniform = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      const middle = { x: object.x + (object.cols * object.cellWidthMm) / 2, y: object.y + (object.rows * object.cellHeightMm) / 2 }
      const [moved] = transformPoints([middle], center, rotationDeg, scaleX, scaleY)
      return {
        ...object,
        ...turnedPicture(object, rotationDeg, scaleX, scaleY),
        x: moved.x - (object.cols * object.cellWidthMm * uniform) / 2,
        y: moved.y - (object.rows * object.cellHeightMm * uniform) / 2,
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
      // The frame, not the lines: a photo with its background cut away doesn't reach its edges.
      const right = object.x + object.widthMm
      const bottom = object.y + object.heightMm
      const corners = [{ x: object.x, y: object.y }, { x: right, y: object.y }, { x: right, y: bottom }, { x: object.x, y: bottom }]
      const frame = transformPoints(corners, center, rotationDeg, scaleX, scaleY)
      const minX = Math.min(...frame.map((p) => p.x))
      const minY = Math.min(...frame.map((p) => p.y))
      const maxX = Math.max(...frame.map((p) => p.x))
      const maxY = Math.max(...frame.map((p) => p.y))
      const lineArtUniform = (Math.abs(scaleX) + Math.abs(scaleY)) / 2
      return {
        ...object,
        ...turnedPicture(object, rotationDeg, scaleX, scaleY),
        x: minX,
        y: minY,
        widthMm: Math.max(0.1, maxX - minX),
        heightMm: Math.max(0.1, maxY - minY),
        ...(object.uprightMm
          ? { uprightMm: { width: object.uprightMm.width * lineArtUniform, height: object.uprightMm.height * lineArtUniform } }
          : {}),
        paths: newPaths.map((path) =>
          path.map((p) => ({ x: p.x - minX, y: p.y - minY })),
        ),
        ...(object.erased
          ? {
              erased: object.erased.map((stroke) => ({
                ...stroke,
                radius: stroke.radius * lineArtUniform,
                points: transformPoints(stroke.points.map((p) => ({ x: p.x + object.x, y: p.y + object.y })), center, rotationDeg, scaleX, scaleY).map((p) => ({ x: p.x - minX, y: p.y - minY })),
              })),
            }
          : {}),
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
                // Not there yet in older drawings.
                ...(object.source.settings.toneSpacing != null ? { toneSpacing: object.source.settings.toneSpacing * lineArtUniform } : {}),
                ...(object.source.settings.cleanUp != null ? { cleanUp: object.source.settings.cleanUp * lineArtUniform } : {}),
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
  // Many phone keyboards have a decimal comma, not a point.
  const n = parseFloat(value.replace(/mm/gi, '').replace(',', '.').trim())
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
