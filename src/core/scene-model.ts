import type { CanvasOrientation, CanvasSizeId, PageRotation } from './canvas-sizes'

export type Point = { x: number; y: number }

export type StrokeStyle = {
  type: 'solid'
}

/** Stroke width in mm — renders ~1.2px at default zoom (3px/mm). */
export const PEN_VISUAL_WIDTH = 0.4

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

export type Circle = DrawableBase & {
  type: 'circle'
  center: Point
  radius: number
}

export type Rectangle = DrawableBase & {
  type: 'rectangle'
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export type TextObject = DrawableBase & {
  type: 'text'
  content: string
  position: Point
  fontSize: number
  paths: Point[][]
}

export type Drawable = Line | Polyline | Circle | Rectangle | TextObject

export type NewDrawable =
  | Omit<Line, 'id' | 'stroke'>
  | Omit<Polyline, 'id' | 'stroke'>
  | Omit<Circle, 'id' | 'stroke'>
  | Omit<Rectangle, 'id' | 'stroke'>
  | Omit<TextObject, 'id' | 'stroke'>

export type Scene = {
  objects: Drawable[]
}

export type Tool = 'select' | 'line' | 'circle' | 'rectangle' | 'freehand' | 'text'

export const DEFAULT_STROKE: StrokeStyle = { type: 'solid' }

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
