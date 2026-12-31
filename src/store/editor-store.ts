import { v4 as uuid } from 'uuid'
import type { CanvasSizeId, PageRotation } from '@/core/canvas-sizes'
import { DEFAULT_CANVAS_SIZE, getPaperDimensions } from '@/core/canvas-sizes'
import {
  relayoutText,
  textFrame,
  applyRotationDelta,
  type Bounds,
  DEFAULT_GRID_SIZE_MM,
  MIN_FITTED_WIDTH_MM,
  PAGE_MARGIN_MM,
  widthToPageEdge,
  getObjectBounds,
  normalizeRectangle,
  transformObject,
  transformSceneForPageRotation,
  translateObject,
} from '@/core/geometry'
import { DEFAULT_ERASER_MM, eraseFrom, MAX_ERASER_MM, MIN_ERASER_MM } from '@/core/eraser'
import type { FillPatternId, FillStyle } from '@/core/fill-patterns'
import { DEFAULT_CIRCLE_SIZE_MM, DEFAULT_DOT_SIZE_MM, DEFAULT_PATTERN_SIZE_MM, isRandomFill, isSashiko } from '@/core/fill-patterns'
import { normalizeSceneLayerOrder } from '@/core/plot-preview'
import type {
  EraserShape,
  EraserStroke, Drawable, FillableDrawable, NewDrawable, Point, Scene, Tool, TextObject } from '@/core/scene-model'
import {
  DEFAULT_FAT_TEXT,
  DEFAULT_FONT_FAMILY,
  DEFAULT_LINE_SPACING,
  DEFAULT_MESSINESS,
  DEFAULT_STROKE,
  defaultLineSpacing,
  isFillable,
} from '@/core/scene-model'
import { type HersheyFontId, textToPaths } from '@/fonts/hershey'

export type DraftShape =
  | { type: 'line'; start: Point; end: Point }
  | { type: 'circle'; center: Point; radius: number }
  | { type: 'rectangle'; corner1: Point; corner2: Point }
  | { type: 'freehand'; points: Point[] }
  /** `straightFrom`: how many points there were when Shift was pressed, for a straight line from there. */
  | { type: 'eraser'; shape: EraserShape; points: Point[]; radius: number; straightFrom?: number }
  | { type: 'polylinePath'; points: Point[]; cursor: Point }
  | { type: 'polygon'; points: Point[]; cursor: Point }

export type DimensionEdit =
  | { type: 'line'; start: Point; end: Point }
  | { type: 'circle'; center: Point; radius: number }
  | { type: 'rectangle'; corner1: Point; corner2: Point }

type Snapshot = {
  scene: Scene
  canvasSize: CanvasSizeId
  pageRotation: PageRotation
  selectedIds: string[]
}

export type EditorState = {
  scene: Scene
  /** Name the user chose or loaded; null = suggest one from the contents. */
  fileName: string | null
  tool: Tool
  fontSize: number
  textFont: HersheyFontId
  lineSpacing: number
  messiness: number
  fatText: boolean
  fillPattern: FillPatternId
  patternSize: number
  patternCircleSize: number
  patternDotSize: number
  patternOffsetX: number
  patternOffsetY: number
  hideOutline: boolean
  isStitched: boolean
  gridSnapEnabled: boolean
  gridSizeMm: number
  labyrinthSeed: number
  /** How wide the eraser is. */
  eraserMm: number
  eraserShape: EraserShape
  canvasSize: CanvasSizeId
  pageRotation: PageRotation
  selectedIds: string[]
  draft: DraftShape | null
  dimensionEdit: DimensionEdit | null
  canUndo: boolean
  canRedo: boolean
}

type Listener = () => void

const MAX_HISTORY = 60

let state: EditorState = {
  scene: { objects: [] },
  fileName: null,
  tool: 'select',
  fontSize: 4,
  textFont: DEFAULT_FONT_FAMILY,
  lineSpacing: DEFAULT_LINE_SPACING,
  messiness: DEFAULT_MESSINESS,
  fatText: DEFAULT_FAT_TEXT,
  fillPattern: 'none',
  patternSize: DEFAULT_PATTERN_SIZE_MM,
  patternCircleSize: DEFAULT_CIRCLE_SIZE_MM,
  patternDotSize: DEFAULT_DOT_SIZE_MM,
  patternOffsetX: 0,
  patternOffsetY: 0,
  hideOutline: false,
  isStitched: false,
  gridSnapEnabled: false,
  gridSizeMm: DEFAULT_GRID_SIZE_MM,
  labyrinthSeed: (Math.random() * 0xffffffff) >>> 0,
  eraserMm: DEFAULT_ERASER_MM,
  eraserShape: 'free',
  canvasSize: DEFAULT_CANVAS_SIZE,
  pageRotation: 0,
  selectedIds: [],
  draft: null,
  dimensionEdit: null,
  canUndo: false,
  canRedo: false,
}

function buildFill(): FillStyle | undefined {
  if (state.fillPattern === 'none') return undefined
  const fill: FillStyle = {
    pattern: state.fillPattern,
    sizeMm: state.patternSize,
    offsetX: state.patternOffsetX,
    offsetY: state.patternOffsetY,
  }
  if (state.fillPattern === 'circles') {
    fill.circleSizeMm = state.patternCircleSize
  }
  if (state.fillPattern === 'dots' || state.fillPattern === 'hex') {
    fill.dotSizeMm = state.patternDotSize
  }
  if (state.hideOutline) {
    fill.hideOutline = true
  }
  if (state.isStitched && isSashiko(state.fillPattern)) {
    fill.isStitched = true
  }
  if (isRandomFill(state.fillPattern)) {
    fill.labyrinthSeed = state.labyrinthSeed
  }
  return fill
}

export function getDefaultFill() {
  return buildFill()
}

let history: Snapshot[] = []
let historyIndex = -1
let gestureSaved = false
let gestureBaseline: Snapshot | null = null

const listeners = new Set<Listener>()

function snapshot(): Snapshot {
  return {
    scene: structuredClone(state.scene),
    canvasSize: state.canvasSize,
    pageRotation: state.pageRotation,
    selectedIds: [...state.selectedIds],
  }
}

function updateHistoryFlags() {
  state.canUndo = historyIndex > 0
  state.canRedo = historyIndex < history.length - 1
}

function pushHistoryAfter() {
  const snap = snapshot()
  if (historyIndex >= 0 && JSON.stringify(history[historyIndex]) === JSON.stringify(snap)) {
    return
  }

  history = history.slice(0, historyIndex + 1)
  history.push(snap)
  if (history.length > MAX_HISTORY) {
    history.shift()
  }
  historyIndex = history.length - 1
  updateHistoryFlags()
}

function restoreSnapshot(snap: Snapshot) {
  state = {
    ...state,
    scene: structuredClone(snap.scene),
    canvasSize: snap.canvasSize,
    pageRotation: snap.pageRotation,
    selectedIds: [...snap.selectedIds],
    draft: null,
    dimensionEdit: null,
  }
  updateHistoryFlags()
}

function notify() {
  listeners.forEach((l) => l())
}

function commit(mutator: () => void) {
  mutator()
  pushHistoryAfter()
  notify()
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getState(): EditorState {
  return state
}

export function setTool(tool: Tool) {
  // The eraser works on what is selected, and hands it back afterwards.
  const isKept = tool === 'eraser' || (state.tool === 'eraser' && tool === 'select')
  state = { ...state, tool, selectedIds: isKept ? state.selectedIds : [], draft: null, dimensionEdit: null }
  notify()
}

/** Goes back to the select tool with the last shape still selected, ready to be moved. */
export function selectAfterDrawing() {
  state = { ...state, tool: 'select', draft: null, dimensionEdit: null }
  notify()
}

export function setFontSize(size: number) {
  state = { ...state, fontSize: size }
  notify()
}

/** Applies changes to text and lays it out again in the same place, wrapped if it would leave the page. */
function withNewLayout(text: TextObject, changes: Partial<TextObject>): Partial<TextObject> {
  const next = { ...text, ...changes }
  const placed = relayoutText(text, layoutPaths(next))
  if (next.wrapWidth !== undefined) return { ...changes, ...placed }
  const paper = getPaperDimensions(state.canvasSize, state.pageRotation)
  if (textFrame({ ...next, ...placed }).width <= widthToPageEdge(text, paper, 0)) return { ...changes, ...placed }
  const wrapWidth = Math.max(MIN_FITTED_WIDTH_MM, widthToPageEdge(text, paper))
  return { ...changes, wrapWidth, ...relayoutText(text, layoutPaths({ ...next, wrapWidth })) }
}

/**
 * Adds text with the current text settings, wrapped and moved so it stays on the page.
 * Without a position it goes below everything else, or to the top when there's no room left.
 */
export function addText(content: string, at?: Point) {
  const { fontSize, textFont, lineSpacing, messiness } = state
  const paper = getPaperDimensions(state.canvasSize, state.pageRotation)
  const text: TextObject = {
    id: '',
    type: 'text',
    stroke: DEFAULT_STROKE,
    content,
    position: at ?? { x: PAGE_MARGIN_MM, y: PAGE_MARGIN_MM },
    fontSize,
    fontFamily: textFont,
    ...(textFont === 'handwriting' ? { seed: Math.floor(Math.random() * 1_000_000), messiness } : {}),
    lineSpacing,
    fat: false,
    paths: [],
  }
  text.paths = layoutPaths(text)
  if (text.paths.length === 0) return

  let { left, top, width, height } = textFrame(text)
  if (left + width > paper.widthMm) {
    const room = paper.widthMm - PAGE_MARGIN_MM - left
    text.wrapWidth = Math.max(room, Math.min(MIN_FITTED_WIDTH_MM, width))
    text.paths = layoutPaths(text)
    left = Math.max(PAGE_MARGIN_MM, Math.min(left, paper.widthMm - PAGE_MARGIN_MM - text.wrapWidth))
    ;({ top, height } = textFrame(text))
  }
  const lowest = paper.heightMm - PAGE_MARGIN_MM - height
  if (!at) {
    const below = state.scene.objects.reduce(
      (y, o) => Math.max(y, (getObjectBounds(o)?.maxY ?? 0) + PAGE_MARGIN_MM / 2),
      PAGE_MARGIN_MM,
    )
    top = below <= lowest ? below : PAGE_MARGIN_MM
  } else if (top + height > paper.heightMm) {
    top = Math.max(PAGE_MARGIN_MM, lowest)
  }
  addObject({ ...text, ...relayoutText(text, text.paths, { left, top }) })
}

const layoutPaths = (t: TextObject) =>
  textToPaths(t.content, t.fontSize, t.lineSpacing, t.fat, t.fontFamily, t.seed, t.wrapWidth, t.messiness)

/** Wraps text to a new width while a side of its box is dragged. Call between beginGesture and endGesture. */
export function dragTextWidth(original: TextObject, wrapWidth: number, side: 'left' | 'right') {
  const paths = layoutPaths({ ...original, wrapWidth })
  const frame = textFrame(original)
  // Kept level by the first letter, since the tallest letter may move to another line.
  const before = layoutPaths(original)
  const highest = (all: Point[][]) => all.flat().reduce((y, p) => Math.min(y, p.y), Infinity)
  const shift = before[0] && paths[0] ? paths[0][0].y - before[0][0].y : 0
  const top = frame.top + (highest(paths) - shift) - highest(before)
  const left = side === 'left' ? frame.left + frame.width - wrapWidth : frame.left
  updateObjectLive(original.id, { wrapWidth, ...relayoutText(original, paths, { left, top }) })
}

/** Back to the text's own line breaks, wrapping only where it would leave the page. */
export function resetTextWrap(id: string) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { wrapWidth: undefined }))
}

/** Follows the new font's default, unless the user picked their own spacing. */
const spacingForNewFont = (current: number, from: HersheyFontId, to: HersheyFontId) =>
  current === defaultLineSpacing(from) ? defaultLineSpacing(to) : current

const fontChange = (text: TextObject, font: HersheyFontId): Partial<TextObject> => ({
  fontFamily: font,
  lineSpacing: spacingForNewFont(text.lineSpacing, text.fontFamily, font),
})

export function setTextFont(font: HersheyFontId) {
  const lineSpacing = spacingForNewFont(state.lineSpacing, state.textFont, font)
  state = { ...state, textFont: font, lineSpacing }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects.filter((o) => selected.has(o.id) && o.type === 'text').map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || obj.type !== 'text') return obj
          return { ...obj, ...withNewLayout(obj, fontChange(obj, font)) }
        }),
      },
    }
  })
}

export function updateTextFont(id: string, font: HersheyFontId) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, fontChange(obj, font)))
}

/** Rewrites handwritten text with other versions of the letters. */
export function varyHandwriting(id: string) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  const seed = Math.floor(Math.random() * 1_000_000)
  updateObject(id, withNewLayout(obj, { seed }))
}

export function setLineSpacing(spacing: number) {
  state = { ...state, lineSpacing: spacing }
  notify()
}

export function setMessiness(messiness: number) {
  state = { ...state, messiness }
  notify()
}

export function updateTextMessiness(id: string, messiness: number) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { messiness }))
}

export function setFatText(fat: boolean) {
  state = { ...state, fatText: fat }
  notify()
}

export function updateTextFat(id: string, fat: boolean) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { fat }))
}

export function setFillPattern(pattern: FillPatternId) {
  state = {
    ...state,
    fillPattern: pattern,
    ...(isRandomFill(pattern) ? { labyrinthSeed: (Math.random() * 0xffffffff) >>> 0 } : {}),
  }
  applyFillToSelection()
}

export function regenerateLabyrinthFill() {
  const seed = (Math.random() * 0xffffffff) >>> 0
  state = { ...state, labyrinthSeed: seed }
  const selected = new Set(state.selectedIds)
  let targets = state.scene.objects.filter((o) => isFillable(o) && isRandomFill(o.fill?.pattern))
  if (selected.size > 0) {
    targets = targets.filter((o) => selected.has(o.id))
  }
  const ids = targets.map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill || !isRandomFill(obj.fill.pattern)) return obj
          return { ...obj, fill: { ...obj.fill, labyrinthSeed: seed } }
        }),
      },
    }
  })
}

export function setPatternSize(sizeMm: number) {
  const clampedOffset = clampPatternOffset(state.patternOffsetX, state.patternOffsetY, sizeMm)
  state = {
    ...state,
    patternSize: sizeMm,
    patternOffsetX: clampedOffset.offsetX,
    patternOffsetY: clampedOffset.offsetY,
  }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects.filter((o) => selected.has(o.id) && isFillable(o) && o.fill).map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill) return obj
          const offset = clampPatternOffset(obj.fill.offsetX ?? 0, obj.fill.offsetY ?? 0, sizeMm)
          return { ...obj, fill: { ...obj.fill, sizeMm, ...offset } }
        }),
      },
    }
  })
}

export function setPatternCircleSize(sizeMm: number) {
  state = { ...state, patternCircleSize: sizeMm }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects
    .filter((o) => selected.has(o.id) && isFillable(o) && o.fill?.pattern === 'circles')
    .map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || obj.fill?.pattern !== 'circles') return obj
          return { ...obj, fill: { ...obj.fill, circleSizeMm: sizeMm } }
        }),
      },
    }
  })
}

export function setPatternDotSize(sizeMm: number) {
  state = { ...state, patternDotSize: sizeMm }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects
    .filter(
      (o) =>
        selected.has(o.id) && isFillable(o) && (o.fill?.pattern === 'dots' || o.fill?.pattern === 'hex'),
    )
    .map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill) return obj
          if (obj.fill.pattern !== 'dots' && obj.fill.pattern !== 'hex') return obj
          return { ...obj, fill: { ...obj.fill, dotSizeMm: sizeMm } }
        }),
      },
    }
  })
}

function clampPatternOffset(offsetX: number, offsetY: number, pitch: number) {
  const half = pitch
  return {
    offsetX: Math.max(-half, Math.min(half, offsetX)),
    offsetY: Math.max(-half, Math.min(half, offsetY)),
  }
}

function activePatternPitch(): number {
  if (state.selectedIds.length === 1) {
    const obj = state.scene.objects.find((o) => o.id === state.selectedIds[0])
    if (obj && isFillable(obj) && obj.fill) return obj.fill.sizeMm
  }
  return state.patternSize
}

function applyPatternOffsetToSelection(offsetX: number, offsetY: number) {
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects.filter((o) => selected.has(o.id) && isFillable(o) && o.fill).map((o) => o.id)
  if (ids.length === 0) return
  state = {
    ...state,
    scene: {
      objects: state.scene.objects.map((obj) => {
        if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill) return obj
        const pitch = obj.fill.sizeMm
        const clamped = clampPatternOffset(offsetX, offsetY, pitch)
        return { ...obj, fill: { ...obj.fill, ...clamped } }
      }),
    },
  }
}

export function setPatternOffset(offsetX: number, offsetY: number) {
  const clamped = clampPatternOffset(offsetX, offsetY, activePatternPitch())
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects.filter((o) => selected.has(o.id) && isFillable(o) && o.fill).map((o) => o.id)
  if (ids.length === 0) {
    state = { ...state, patternOffsetX: clamped.offsetX, patternOffsetY: clamped.offsetY }
    notify()
    return
  }
  commit(() => {
    state = { ...state, patternOffsetX: clamped.offsetX, patternOffsetY: clamped.offsetY }
    applyPatternOffsetToSelection(clamped.offsetX, clamped.offsetY)
  })
}

export function setPatternOffsetLive(offsetX: number, offsetY: number) {
  const clamped = clampPatternOffset(offsetX, offsetY, activePatternPitch())
  state = { ...state, patternOffsetX: clamped.offsetX, patternOffsetY: clamped.offsetY }
  applyPatternOffsetToSelection(clamped.offsetX, clamped.offsetY)
  notify()
}

export function setHideOutline(hideOutline: boolean) {
  state = { ...state, hideOutline }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects
    .filter((o) => selected.has(o.id) && isFillable(o) && o.fill)
    .map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill) return obj
          return { ...obj, fill: { ...obj.fill, hideOutline } }
        }),
      },
    }
  })
}

export function setStitched(isStitched: boolean) {
  state = { ...state, isStitched }
  const selected = new Set(state.selectedIds)
  const ids = state.scene.objects
    .filter((o) => selected.has(o.id) && isFillable(o) && o.fill)
    .map((o) => o.id)
  if (ids.length === 0) {
    notify()
    return
  }
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!ids.includes(obj.id) || !isFillable(obj) || !obj.fill) return obj
          return { ...obj, fill: { ...obj.fill, isStitched } }
        }),
      },
    }
  })
}

export function setGridSnapEnabled(enabled: boolean) {
  state = { ...state, gridSnapEnabled: enabled }
  notify()
}

export function setGridSizeMm(sizeMm: number) {
  state = { ...state, gridSizeMm: Math.max(0.5, sizeMm) }
  notify()
}

function applyFillToSelection() {
  const selected = new Set(state.selectedIds)
  const fillableIds = state.scene.objects.filter((o) => selected.has(o.id) && isFillable(o)).map((o) => o.id)
  if (fillableIds.length === 0) {
    notify()
    return
  }

  const fill = buildFill()
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!fillableIds.includes(obj.id) || !isFillable(obj)) return obj
          if (!fill) return { ...obj, fill: undefined }
          return { ...obj, fill } as FillableDrawable
        }),
      },
    }
  })
}

export function updateTextFontSize(id: string, fontSize: number) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { fontSize }))
}

export function updateTextLineSpacing(id: string, lineSpacing: number) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { lineSpacing }))
}

export function setCanvasSize(size: CanvasSizeId) {
  commit(() => {
    state = { ...state, canvasSize: size, selectedIds: [] }
  })
}

export function rotatePage(deltaDeg: 90 | -90) {
  commit(() => {
    const objects = transformSceneForPageRotation(
      state.scene.objects,
      state.canvasSize,
      state.pageRotation,
      deltaDeg,
    )
    state = {
      ...state,
      pageRotation: (((state.pageRotation + deltaDeg) % 360) + 360) % 360 as PageRotation,
      scene: { objects },
      selectedIds: [],
    }
  })
}

export function rotateSelection(deltaDeg: number) {
  if (state.selectedIds.length === 0 || deltaDeg === 0) return
  commit(() => {
    const bounds = getSelectionBounds()
    if (!bounds) return
    const pivot = {
      x: (bounds.minX + bounds.maxX) / 2,
      y: (bounds.minY + bounds.maxY) / 2,
    }
    const selected = new Set(state.selectedIds)
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) => {
          if (!selected.has(obj.id)) return obj
          return { ...obj, ...applyRotationDelta(obj, pivot, deltaDeg) } as Drawable
        }),
      },
    }
  })
}

export function selectObject(id: string | null, additive = false) {
  if (!id) {
    state = { ...state, selectedIds: [] }
  } else if (additive) {
    const exists = state.selectedIds.includes(id)
    state = {
      ...state,
      selectedIds: exists
        ? state.selectedIds.filter((x) => x !== id)
        : [...state.selectedIds, id],
    }
  } else {
    state = { ...state, selectedIds: [id] }
  }
  notify()
}

export function selectObjects(ids: string[]) {
  state = { ...state, selectedIds: ids }
  notify()
}

export function addObject(object: NewDrawable & { stroke?: Drawable['stroke'] }) {
  commit(() => {
    const drawable: Drawable = {
      ...object,
      id: uuid(),
      stroke: object.stroke ?? DEFAULT_STROKE,
    } as Drawable

    state = {
      ...state,
      scene: { objects: [...state.scene.objects, drawable] },
      selectedIds: [drawable.id],
      dimensionEdit: null,
    }
  })
  return state.selectedIds[0]
}

/** Adds multiple objects as a single undo step, selecting all of them. */
export function addObjects(objects: (NewDrawable & { stroke?: Drawable['stroke'] })[]): string[] {
  let ids: string[] = []
  commit(() => {
    const drawables: Drawable[] = objects.map(
      (object) =>
        ({
          ...object,
          id: uuid(),
          stroke: object.stroke ?? DEFAULT_STROKE,
        }) as Drawable,
    )
    ids = drawables.map((d) => d.id)
    state = {
      ...state,
      scene: { objects: [...state.scene.objects, ...drawables] },
      selectedIds: ids,
      dimensionEdit: null,
    }
  })
  return ids
}

/** Puts another object, maybe of another kind, in the place of the one with this id. */
export function replaceObject(id: string, object: Drawable) {
  commit(() => {
    state = { ...state, scene: { objects: state.scene.objects.map((obj) => (obj.id === id ? object : obj)) } }
  })
}

export function setEraserMm(eraserMm: number) {
  state = { ...state, eraserMm: Math.max(MIN_ERASER_MM, Math.min(MAX_ERASER_MM, eraserMm)) }
  notify()
}

export function setEraserShape(eraserShape: EraserShape) {
  state = { ...state, eraserShape, draft: null }
  notify()
}

/** Rubs out what lies under the stroke, as one undo step. Only from the selection, if there is one. */
export function eraseAlong(stroke: EraserStroke) {
  const selected = new Set(state.selectedIds)
  const selectedIds: string[] = []
  const objects = state.scene.objects.flatMap((object) => {
    const isSelected = selected.has(object.id)
    if (selected.size > 0 && !isSelected) return [object]
    const left = eraseFrom(object, stroke, uuid)
    if (isSelected) selectedIds.push(...left.map((piece) => piece.id))
    return left
  })
  if (objects.length === state.scene.objects.length && objects.every((object, i) => object === state.scene.objects[i])) return
  // So undo brings this selection back, and the next stroke doesn't suddenly hit everything.
  if (history[historyIndex]) history[historyIndex].selectedIds = [...state.selectedIds]
  commit(() => {
    state = { ...state, scene: { ...state.scene, objects }, selectedIds }
  })
}

export function updateObject(id: string, updates: Partial<Drawable>) {
  commit(() => {
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) =>
          obj.id === id ? ({ ...obj, ...updates } as Drawable) : obj,
        ),
      },
    }
  })
}

export function updateTextContent(id: string, content: string) {
  const obj = state.scene.objects.find((o) => o.id === id)
  if (!obj || obj.type !== 'text') return
  updateObject(id, withNewLayout(obj, { content }))
}

export function beginGesture() {
  if (!gestureSaved) {
    gestureBaseline = snapshot()
    gestureSaved = true
  }
}

export function endGesture() {
  if (!gestureSaved) return
  gestureSaved = false
  const current = snapshot()
  if (gestureBaseline && JSON.stringify(gestureBaseline) !== JSON.stringify(current)) {
    pushHistoryAfter()
  }
  gestureBaseline = null
}

/** Save a discrete edit (inline dimension submit) as one history step. */
export function commitGesture() {
  pushHistoryAfter()
}

export function updateObjectLive(id: string, updates: Partial<Drawable>) {
  state = {
    ...state,
    scene: {
      objects: state.scene.objects.map((obj) =>
        obj.id === id ? ({ ...obj, ...updates } as Drawable) : obj,
      ),
    },
  }
  notify()
}

export function updateObjects(updater: (obj: Drawable) => Drawable) {
  commit(() => {
    const selected = new Set(state.selectedIds)
    state = {
      ...state,
      scene: {
        objects: state.scene.objects.map((obj) =>
          selected.has(obj.id) ? updater(obj) : obj,
        ),
      },
    }
  })
}

export function applyTranslateSelection(dx: number, dy: number) {
  if (dx === 0 && dy === 0) return
  const selected = new Set(state.selectedIds)
  state = {
    ...state,
    scene: {
      objects: state.scene.objects.map((obj) =>
        selected.has(obj.id) ? translateObject(obj, dx, dy) : obj,
      ),
    },
  }
  notify()
}

export function applyTranslateFromSnapshot(snapshot: Drawable[], dx: number, dy: number) {
  if (dx === 0 && dy === 0) return
  const selected = new Set(state.selectedIds)
  const snapMap = new Map(snapshot.map((o) => [o.id, o]))
  state = {
    ...state,
    scene: {
      objects: state.scene.objects.map((obj) => {
        if (!selected.has(obj.id)) return obj
        const original = snapMap.get(obj.id)
        return original ? translateObject(original, dx, dy) : obj
      }),
    },
  }
  notify()
}

/** Scales the selection around the page's corner, then turns it, then moves it by `offset`. */
export function applyTransformSelection(offset: Point, rotationDeg: number, scaleX: number, scaleY: number) {
  if (rotationDeg === 0 && scaleX === 1 && scaleY === 1) return
  const selected = new Set(state.selectedIds)
  state = {
    ...state,
    scene: {
      objects: state.scene.objects.map((obj) =>
        selected.has(obj.id) ? translateObject(transformObject(obj, { x: 0, y: 0 }, rotationDeg, scaleX, scaleY), offset.x, offset.y) : obj,
      ),
    },
  }
  notify()
}

export function selectAll() {
  state = {
    ...state,
    tool: 'select',
    draft: null,
    dimensionEdit: null,
    selectedIds: state.scene.objects.map((o) => o.id),
  }
  notify()
}

const COPY_OFFSET_MM = 5

/** Adds copies beside the originals and selects them. `step` moves repeated pastes further along. */
export function addCopies(objects: Drawable[], step = 1) {
  if (objects.length === 0) return
  const paper = getPaperDimensions(state.canvasSize, state.pageRotation)
  const bounds = objects.map(getObjectBounds).filter((b): b is Bounds => !!b)
  const offset = COPY_OFFSET_MM * step
  // The other way when the copy would stick out of the page.
  const shift = (low: number, high: number, size: number) =>
    high + offset > size && low - offset >= 0 ? -offset : offset
  const dx = shift(Math.min(...bounds.map((b) => b.minX)), Math.max(...bounds.map((b) => b.maxX)), paper.widthMm)
  const dy = shift(Math.min(...bounds.map((b) => b.minY)), Math.max(...bounds.map((b) => b.maxY)), paper.heightMm)
  state = { ...state, tool: 'select', draft: null }
  addObjects(objects.map((o) => translateObject(structuredClone(o), dx, dy)))
}

export function getSelectedObjects(): Drawable[] {
  const selected = new Set(state.selectedIds)
  return state.scene.objects.filter((o) => selected.has(o.id))
}

export function removeSelected() {
  if (state.selectedIds.length === 0) return
  commit(() => {
    const remove = new Set(state.selectedIds)
    state = {
      ...state,
      scene: { objects: state.scene.objects.filter((obj) => !remove.has(obj.id)) },
      selectedIds: [],
    }
  })
}

export function setFileName(fileName: string) {
  state = { ...state, fileName }
  notify()
}

export function clearScene() {
  commit(() => {
    state = { ...state, scene: { objects: [] }, fileName: null, selectedIds: [], dimensionEdit: null }
  })
}

export function reorderSceneObject(sourceId: string, targetId: string) {
  if (!sourceId || !targetId || sourceId === targetId) return
  commit(() => {
    const objects = [...state.scene.objects]
    const from = objects.findIndex((o) => o.id === sourceId)
    const to = objects.findIndex((o) => o.id === targetId)
    if (from < 0 || to < 0) return
    const [moved] = objects.splice(from, 1)
    objects.splice(to, 0, moved)
    state = { ...state, scene: { ...state.scene, objects } }
  })
}

export function reorderPlotLayer(sourceLayerId: string, targetLayerId: string) {
  if (!sourceLayerId || !targetLayerId || sourceLayerId === targetLayerId) return
  commit(() => {
    const order = normalizeSceneLayerOrder(state.scene.objects, state.scene.layerOrder)
    const from = order.indexOf(sourceLayerId)
    const to = order.indexOf(targetLayerId)
    if (from < 0 || to < 0) return
    const next = [...order]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    state = { ...state, scene: { ...state.scene, layerOrder: next } }
  })
}

export function loadProject(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation = 0,
  fileName: string | null = null,
) {
  commit(() => {
    state = {
      ...state,
      scene: structuredClone(scene),
      fileName,
      canvasSize,
      pageRotation,
      selectedIds: [],
      dimensionEdit: null,
    }
  })
}

/** Puts back the drawing from the last visit, as the starting point for undo. */
export function restoreProject(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  fileName: string | null,
) {
  state = { ...state, scene, canvasSize, pageRotation, fileName, selectedIds: [] }
  history = [snapshot()]
  historyIndex = 0
  updateHistoryFlags()
  notify()
}

export function setDraft(shape: DraftShape | null) {
  state = { ...state, draft: shape }
  notify()
}

export function setDimensionEdit(edit: DimensionEdit | null) {
  state = { ...state, dimensionEdit: edit, draft: null }
  notify()
}

export function updateDimensionEdit(edit: DimensionEdit) {
  state = { ...state, dimensionEdit: edit }
  notify()
}

export function cancelDimensionEdit() {
  if (!state.dimensionEdit) {
    state = { ...state, tool: 'select', draft: null }
    notify()
    return
  }
  commitDimensionEdit()
  state = { ...state, tool: 'select' }
  notify()
}

export function commitDimensionEdit() {
  const edit = state.dimensionEdit
  if (!edit) return

  commit(() => {
    let drawable: Drawable | null = null

    switch (edit.type) {
      case 'line':
        if (distance(edit.start, edit.end) > 0.5) {
          drawable = { type: 'line', start: edit.start, end: edit.end, id: uuid(), stroke: DEFAULT_STROKE }
        }
        break
      case 'circle':
        if (edit.radius > 0.5) {
          drawable = {
            type: 'circle',
            center: edit.center,
            radius: edit.radius,
            fill: buildFill(),
            id: uuid(),
            stroke: DEFAULT_STROKE,
          }
        }
        break
      case 'rectangle': {
        const rect = normalizeRectangle(edit.corner1, edit.corner2)
        if (rect.width > 0.5 && rect.height > 0.5) {
          drawable = {
            type: 'rectangle',
            ...rect,
            rotation: 0,
            fill: buildFill(),
            id: uuid(),
            stroke: DEFAULT_STROKE,
          }
        }
        break
      }
    }

    if (drawable) {
      state = {
        ...state,
        scene: { objects: [...state.scene.objects, drawable] },
        selectedIds: [drawable.id],
        dimensionEdit: null,
      }
    } else {
      state = { ...state, dimensionEdit: null }
    }
  })
}

function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function undo() {
  if (historyIndex <= 0) return
  historyIndex--
  restoreSnapshot(history[historyIndex])
  notify()
}

export function redo() {
  if (historyIndex >= history.length - 1) return
  historyIndex++
  restoreSnapshot(history[historyIndex])
  notify()
}

export function getSelectionBounds() {
  const bounds = state.selectedIds
    .map((id) => state.scene.objects.find((o) => o.id === id))
    .filter((o): o is Drawable => !!o)
    .map(getObjectBounds)
    .filter((b): b is NonNullable<typeof b> => !!b)

  if (bounds.length === 0) return null

  return bounds.reduce(
    (acc, b) => ({
      minX: Math.min(acc.minX, b.minX),
      minY: Math.min(acc.minY, b.minY),
      maxX: Math.max(acc.maxX, b.maxX),
      maxY: Math.max(acc.maxY, b.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  )
}

export function getSelectedObject(): Drawable | null {
  if (state.selectedIds.length !== 1) return null
  return state.scene.objects.find((o) => o.id === state.selectedIds[0]) ?? null
}

history = [snapshot()]
historyIndex = 0
updateHistoryFlags()
