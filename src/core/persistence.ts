import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { CANVAS_SIZES, DEFAULT_CANVAS_SIZE, pageRotationFromLegacy } from './canvas-sizes'
import { DEFAULT_FAT_TEXT, DEFAULT_FONT_FAMILY, DEFAULT_LINE_SPACING } from './scene-model'
import type { HersheyFontId } from '@/fonts/hershey'
import type { Drawable, PixelGrid, ProjectFile, Scene } from './scene-model'

export type Project = { scene: Scene; canvasSize: CanvasSizeId; pageRotation: PageRotation }

export function toProjectFile(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
): ProjectFile {
  return {
    version: 1,
    canvasSize,
    pageRotation,
    objects: scene.objects,
    ...(scene.layerOrder?.length ? { layerOrder: scene.layerOrder } : {}),
  }
}

export function serializeProject(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
): string {
  return JSON.stringify(toProjectFile(scene, canvasSize, pageRotation), null, 2)
}

export function deserializeProject(json: string): Project | null {
  try {
    return parseProject(JSON.parse(json))
  } catch {
    return null
  }
}

export function parseProject(data: Partial<ProjectFile> | null): Project | null {
  try {
    if (!data || data.version !== 1 || !Array.isArray(data.objects)) return null

    const canvasSize =
      data.canvasSize && data.canvasSize in CANVAS_SIZES ? data.canvasSize : DEFAULT_CANVAS_SIZE

    let pageRotation: PageRotation = 0
    if (data.pageRotation === 0 || data.pageRotation === 90 || data.pageRotation === 180 || data.pageRotation === 270) {
      pageRotation = data.pageRotation
    } else {
      pageRotation = pageRotationFromLegacy(data.orientation)
    }

    const objects = parseObjects(data.objects)
    const layerOrder = Array.isArray(data.layerOrder)
      ? data.layerOrder.filter((id): id is string => typeof id === 'string')
      : undefined

    return {
      scene: {
        objects,
        ...(layerOrder?.length ? { layerOrder } : {}),
      },
      canvasSize,
      pageRotation,
    }
  } catch {
    return null
  }
}

/** Skips anything that isn't a drawable object. */
export function parseObjects(objects: unknown[]): Drawable[] {
  return objects
    .filter((o) => !!o && typeof o === 'object')
    .map((o) => normalizeLoadedObject(o as Drawable))
    .filter(isValidDrawable)
}

function normalizeLoadedObject(value: Drawable): Drawable {
  if (value.type === 'pixelGrid') {
    const grid = value as PixelGrid & { cellSizeMm?: number }
    if (typeof grid.cellWidthMm !== 'number' || typeof grid.cellHeightMm !== 'number') {
      const size = grid.cellSizeMm ?? 1
      return { ...grid, cellWidthMm: size, cellHeightMm: size }
    }
    return grid
  }
  if (value.type === 'rectangle' && typeof value.rotation !== 'number') {
    return { ...value, rotation: 0 }
  }
  if (value.type === 'text') {
    const text = { ...value }
    if (typeof text.lineSpacing !== 'number') text.lineSpacing = DEFAULT_LINE_SPACING
    if (typeof text.fat !== 'boolean') text.fat = DEFAULT_FAT_TEXT
    const font = text.fontFamily as string
    if (typeof font !== 'string') text.fontFamily = DEFAULT_FONT_FAMILY
    else if (font === 'roman' || font === 'bold') text.fontFamily = 'sans'
    else if (!isHersheyFontId(font)) text.fontFamily = DEFAULT_FONT_FAMILY
    return text
  }
  return value
}

function isHersheyFontId(value: string): value is HersheyFontId {
  return value === 'sans' || value === 'script' || value === 'mono' || value === 'handwriting'
}

function isValidDrawable(value: unknown): value is Drawable {
  if (!value || typeof value !== 'object') return false
  const obj = value as Drawable
  if (typeof obj.id !== 'string' || !obj.stroke || obj.stroke.type !== 'solid') return false

  switch (obj.type) {
    case 'line':
      return isPoint(obj.start) && isPoint(obj.end)
    case 'polyline':
      return Array.isArray(obj.points) && obj.points.every(isPoint)
    case 'polygon':
      return Array.isArray(obj.points) && obj.points.length >= 3 && obj.points.every(isPoint)
    case 'circle':
      return isPoint(obj.center) && typeof obj.radius === 'number'
    case 'rectangle':
      return (
        typeof obj.x === 'number' &&
        typeof obj.y === 'number' &&
        typeof obj.width === 'number' &&
        typeof obj.height === 'number' &&
        typeof obj.rotation === 'number'
      )
    case 'text':
      return (
        typeof obj.content === 'string' &&
        isPoint(obj.position) &&
        typeof obj.fontSize === 'number' &&
        Array.isArray(obj.paths)
      )
    case 'pixelGrid':
      return (
        typeof obj.x === 'number' &&
        typeof obj.y === 'number' &&
        (typeof obj.cellWidthMm === 'number' || typeof (obj as { cellSizeMm?: number }).cellSizeMm === 'number') &&
        (typeof obj.cellHeightMm === 'number' || typeof (obj as { cellSizeMm?: number }).cellSizeMm === 'number') &&
        typeof obj.cols === 'number' &&
        typeof obj.rows === 'number' &&
        obj.cols > 0 &&
        obj.rows > 0 &&
        Array.isArray(obj.cells) &&
        obj.cells.length === obj.cols * obj.rows &&
        obj.style &&
        typeof obj.style.kind === 'string' &&
        typeof obj.style.minSize === 'number' &&
        typeof obj.style.maxSize === 'number'
      )
    case 'lineArt':
      return (
        typeof obj.x === 'number' &&
        typeof obj.y === 'number' &&
        typeof obj.widthMm === 'number' &&
        typeof obj.heightMm === 'number' &&
        Array.isArray(obj.paths) &&
        obj.paths.every(
          (path) => Array.isArray(path) && path.every(isPoint),
        )
      )
    default:
      return false
  }
}

function isPoint(value: unknown): value is { x: number; y: number } {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as { x: number }).x === 'number' &&
    typeof (value as { y: number }).y === 'number'
  )
}

export function downloadJson(json: string, filename: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadProject(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  filename: string,
) {
  downloadJson(serializeProject(scene, canvasSize, pageRotation), filename)
}
