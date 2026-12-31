import type { PatternSettings } from './generative-patterns'
import type { FillStyle } from './fill-patterns'
import type { StructureSettings } from './structures/kinds'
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
  /** How far a shape without its own `rotation` has been turned, so Ctrl can snap to its original angles. */
  turnedDeg?: number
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
  /** Width of the box the text wraps in, mm. Without it, lines only end where the user ended them. */
  wrapWidth?: number
  /** Which natural variation to use when the font is the user's handwriting. */
  seed?: number
  /** How uneven the user's handwriting is written, 0 (neat) to 1 (messy). */
  messiness?: number
  /** Cumulative rotation (deg) baked into `paths` — tracked so re-laying-out text (font/size/content changes) can re-apply it instead of resetting to 0. */
  rotation?: number
}

export type PixelStyleId = 'circle' | 'scribble' | 'hatch' | 'dot' | 'square' | 'square-fill' | 'wave'

/** XDoG line extraction settings for PNG import. */
export type LineArtSettings = {
  /** Gaussian sigma — lower = finer lines. In px of a 480px-wide image. */
  sigma: number
  /** DoG scale ratio (second blur = sigma × k). */
  k: number
  /** Edge threshold — higher = fewer lines. */
  threshold: number
  /** Pre-smooth radius — reduces skin texture. 0 = off. */
  smooth: number
  /** Path simplification tolerance (mm). */
  simplify: number
  /** Drop paths shorter than this (mm). */
  minLineLength: number
  /** Midtone gamma after levels (1 = linear). */
  gamma: number
  /** Input levels — shadows clipped to black (0–255). */
  blackPoint: number
  /** Input levels — highlights clipped to white (0–255). */
  whitePoint: number
  /** Multiplier on edge strength before thresholding. */
  edgeGain: number
  /** Bilateral spatial radius (px) — edge-aware texture smoothing; 0 = off. */
  bilateralSpatial: number
  /** Bilateral tonal range (0–1) — higher merges more local contrast. */
  bilateralRange: number
  /** Weak-edge fraction of main threshold for hysteresis; 0 = simple cutoff. */
  hysteresisLow: number
  /** Drop short isolated paths below this × median length; 0 = off. */
  coherenceFilter: number
  /** 'flow' follows lines and ignores texture; 'classic' is how older drawings were traced. */
  method: 'flow' | 'classic'
  /** 0–1: how much skin, fabric and noise is ignored. */
  calm: number
  /** 0–1: how far dull areas are lifted and busy ones held back. */
  even: number
  /** 0–2: how readily lines appear in the dark and the light parts; 1 = neutral. */
  shadows: number
  highlights: number
  /** Specks shorter than this (mm) go, unless they are strong. */
  cleanUp: number
  /** 0–1: how much skin texture is ignored, where skin was recognised. */
  skin: number
  /** 0–1: how much of a recognised face is shown. */
  faceDetail: number
  /** One line around everything that isn't cut away. */
  outline: boolean
  /** Lines where hair, skin and clothes meet. */
  partLines: boolean
  /** 0–1: diagonal strokes in the dark parts; 0 = none. */
  shading: number
  /** Whether the lines in the photo are drawn; without them only outlines and tone are. */
  lines: boolean
  /** Lines all over the picture that show how dark it is. */
  tone: 'none' | 'wave' | 'hatch'
  /** Distance between them (mm); for hatch lines, where it is darkest. */
  toneSpacing: number
  toneDirection: 'horizontal' | 'vertical' | 'cross'
  /** How many spots across the picture the tone is measured at. */
  toneDetail: number
}

/** Brush mask stored with line art — R = suppress, G = boost, B = cut (0–255 each). */
export type LineArtMask = {
  dataUrl: string
  /** Where finished lines were rubbed out, in every channel. */
  wipedUrl?: string
  width: number
  height: number
}

/** Settings used only inside areas painted with the boost brush. */
export type LineArtBoost = {
  /** Detail level 0–150, independent of the main one. */
  detail: number
  /** Divides the edge threshold — higher picks up fainter lines. */
  sensitivity: number
  contrast: number
  brightness: number
}

/** Stored so imported line art can be re-edited from the original image. */
export type LineArtSource = {
  /** Image file name without extension; used to suggest file names. */
  name?: string
  imageDataUrl: string
  imageWidth: number
  imageHeight: number
  contrast: number
  brightness: number
  invert: boolean
  settings: LineArtSettings
  mask?: LineArtMask
  /** How strongly suppress mask removes edges (0–1). */
  maskSuppressStrength?: number
  boost?: LineArtBoost
  /** Painted areas can be switched off without erasing them (default on). */
  suppressEnabled?: boolean
  boostEnabled?: boolean
}

/** Where the eraser went, in mm. */
export type EraserStroke = {
  points: Point[]
  radius: number
  /** The points are the corners of an area, and everything inside is gone. */
  isArea?: boolean
}

export type EraserShape = 'free' | 'line' | 'box'

export type LineArt = DrawableBase & {
  type: 'lineArt'
  x: number
  y: number
  widthMm: number
  heightMm: number
  /** Size of the frame before it was turned; the frame above goes around the turned one. */
  uprightMm?: { width: number; height: number }
  /** The picture is flipped left to right, before it is turned. */
  isMirrored?: boolean
  /** Paths in mm relative to (x, y). */
  paths: Point[][]
  /** Rubbed out on the page, relative to (x, y) like the paths. Kept for artwork that can be edited again. */
  erased?: EraserStroke[]
  source?: LineArtSource
  /** Set when the artwork was generated rather than traced from an image. */
  pattern?: PatternSettings
  /** What it shows, when it isn't traced from an image; used to suggest file names. */
  title?: string
  /** Set when it's a drawing of a Minecraft structure. */
  structure?: StructureSettings
}

/** Stored so imported pixel art can be re-edited from the original image. */
export type PixelGridSource = {
  /** Image file name without extension; used to suggest file names. */
  name?: string
  imageDataUrl: string
  imageWidth: number
  imageHeight: number
  ditherEnabled: boolean
  levels: number
  contrast: number
  brightness: number
  invert: boolean
}

export type PixelArtStyle = {
  kind: PixelStyleId
  /** Min visual size / density as a fraction of cell. */
  minSize: number
  /** Max visual size / spacing as a fraction of cell. */
  maxSize: number
  /** Hatch direction; 'cross' draws horizontal lines, plus vertical ones where darker. */
  hatchAngle?: 'horizontal' | 'vertical' | 'diagonal' | 'cross'
  /** @deprecated Angle count in older projects: 1 = horizontal, more = cross. */
  hatchAngles?: number
  /** Distance between wavy lines (mm). */
  lineSpacingMm?: number
}

export type PixelGrid = DrawableBase & {
  type: 'pixelGrid'
  x: number
  y: number
  cellWidthMm: number
  cellHeightMm: number
  cols: number
  rows: number
  /** Grayscale tone 0–255 per cell, row-major. */
  cells: number[]
  style: PixelArtStyle
  /** The picture is flipped left to right, before it is turned. */
  isMirrored?: boolean
  threshold?: number
  source?: PixelGridSource
}

export const DEFAULT_FAT_TEXT = false
export const DEFAULT_FONT_FAMILY = 'sans' as const

export type FillableDrawable = Circle | Rectangle | Polygon

export type Drawable = Line | Polyline | Polygon | Circle | Rectangle | TextObject | PixelGrid | LineArt

export type NewDrawable =
  | Omit<Line, 'id' | 'stroke'>
  | Omit<Polyline, 'id' | 'stroke'>
  | Omit<Polygon, 'id' | 'stroke'>
  | Omit<Circle, 'id' | 'stroke'>
  | Omit<Rectangle, 'id' | 'stroke'>
  | Omit<TextObject, 'id' | 'stroke'>
  | Omit<PixelGrid, 'id' | 'stroke'>
  | Omit<LineArt, 'id' | 'stroke'>

export type Scene = {
  objects: Drawable[]
  /** Plot layer ids (`objectId:role`) in draw order. */
  layerOrder?: string[]
}

export type Tool =
  | 'select'
  | 'line'
  | 'polyline'
  | 'circle'
  | 'rectangle'
  | 'polygon'
  | 'freehand'
  | 'eraser'
  | 'text'

export const DEFAULT_STROKE: StrokeStyle = { type: 'solid' }
export const DEFAULT_LINE_SPACING = 1.25
/** Handwriting needs more room for tails and accents. */
export const HANDWRITING_LINE_SPACING = 1.35

export const DEFAULT_MESSINESS = 0.5

export const defaultLineSpacing = (font: HersheyFontId): number =>
  font === 'handwriting' ? HANDWRITING_LINE_SPACING : DEFAULT_LINE_SPACING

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
  layerOrder?: string[]
}
