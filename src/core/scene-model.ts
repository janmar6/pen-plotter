import type { FillStyle } from './fill-patterns'
import type { HersheyFontId } from '@/fonts/hershey'
import type { CanvasOrientation, CanvasSizeId, PageRotation } from './canvas-sizes'

export type Point = { x: number; y: number }

export type StrokeStyle = {
  type: 'solid'
}

/** Stroke width in mm — renders ~1.2px at default zoom (3px/mm). */
export const PEN_VISUAL_WIDTH = 0.4

/** Smallest Hershey text height (mm) — still readable on a pen plotter. */
export const MIN_FONT_SIZE_MM = 2

export type DrawableBase = {
  id: string
  stroke: StrokeStyle
}

export type Line = DrawableBase & {
  type: 'line'
  start: Point
  end: Point
}

export type Polyline = DrawableBase & {
  type: 'polyline'
  points: Point[]
}

export type Polygon = DrawableBase & {
  type: 'polygon'
  points: Point[]
  fill?: FillStyle
}

export type Circle = DrawableBase & {
  type: 'circle'
  center: Point
  radius: number
  fill?: FillStyle
}

export type Rectangle = DrawableBase & {
  type: 'rectangle'
  x: number
  y: number
  width: number
  height: number
  rotation: number
  fill?: FillStyle
}

export type TextObject = DrawableBase & {
  type: 'text'
  content: string
  position: Point
  fontSize: number
  /** Hershey stroke font family. */
  fontFamily: HersheyFontId
  /** Baseline-to-baseline spacing as a multiple of fontSize. */
  lineSpacing: number
  /** Extra parallel stroke for emphasis (on top of duplex/bold fonts). */
  fat: boolean
  paths: Point[][]
}

export const DEFAULT_FAT_TEXT = false
export const DEFAULT_FONT_FAMILY = 'sans' as const

export type FillableDrawable = Circle | Rectangle | Polygon

export type Drawable = Line | Polyline | Polygon | Circle | Rectangle | TextObject

export type NewDrawable =
  | Omit<Line, 'id' | 'stroke'>
  | Omit<Polyline, 'id' | 'stroke'>
  | Omit<Polygon, 'id' | 'stroke'>
  | Omit<Circle, 'id' | 'stroke'>
  | Omit<Rectangle, 'id' | 'stroke'>
  | Omit<TextObject, 'id' | 'stroke'>

export type Scene = {
  objects: Drawable[]
}

export type Tool =
  | 'select'
  | 'line'
  | 'circle'
  | 'rectangle'
  | 'polygon'
  | 'freehand'
  | 'text'

export const DEFAULT_STROKE: StrokeStyle = { type: 'solid' }
export const DEFAULT_LINE_SPACING = 1.25

export function isFillable(object: Drawable): object is FillableDrawable {
  return object.type === 'circle' || object.type === 'rectangle' || object.type === 'polygon'
}

export function createScene(): Scene {
  return { objects: [] }
}

export type ProjectFile = {
  version: 1
  canvasSize: CanvasSizeId
  pageRotation?: PageRotation
  /** @deprecated Loaded for backward compatibility. */
  orientation?: CanvasOrientation
  objects: Drawable[]
}
