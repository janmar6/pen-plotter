import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Group, Layer, Line, Rect, Stage, Transformer } from 'react-konva'
import type Konva from 'konva'
import { MOD_KEY } from '@/core/shortcut-label'
import { isDialogOpen } from '@/hooks/dialog-open'
import { getPaperDimensions } from '@/core/canvas-sizes'
import {
  type Bounds,
  boundsIntersect,
  distance,
  getObjectBounds,
  getObjectPivot,
  getResizeFixedPoint,
  getShapeNodePosition,
  rectFromPoints,
  rectangleFromNodeTransform,
  snapLineEnd,
  snapRotation,
  snapToGrid,
  textFromNodeLocalTransform,
  textLocalPaths,
} from '@/core/geometry'
import type { Drawable, LineArt, PixelGrid, Point, Rectangle } from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import {
  addObject,
  getDefaultFill,
  applyTransformSelection,
  applyTranslateFromSnapshot,
  beginGesture,
  commitDimensionEdit,
  endGesture,
  selectObject,
  selectObjects,
  setDimensionEdit,
  setDraft,
  updateObjectLive,
  type DraftShape,
} from '@/store/editor-store'
import { PIXELS_PER_MM, computeFitView } from './canvas-utils'
import { DimensionOverlay } from './DimensionOverlay'
import { DraftShapePreview } from './DraftShape'
import { DrawableShape } from './DrawableShape'
import { InlineCircleDimension } from './InlineCircleDimension'
import { InlineLineDimension } from './InlineLineDimension'
import { InlineRectangleDimension } from './InlineRectangleDimension'
import { RotationHandle } from './RotationHandle'
import { ShapeHandles } from './ShapeHandles'
import { TextWrapHandles } from './TextWrapHandles'
import { useColorScheme } from '@/hooks/useColorScheme'

type Props = {
  onTextClick: (position: Point) => void
  onTextEdit: (id: string, position: Point, content: string, fontSize: number) => void
  onPixelGridEdit?: (grid: PixelGrid) => void
  onLineArtEdit?: (art: LineArt) => void
  suppressOverlays?: boolean
}

function usesTransformer(object: Drawable | null): boolean {
  return (
    object?.type === 'text' ||
    object?.type === 'polyline' ||
    object?.type === 'polygon' ||
    object?.type === 'rectangle' ||
    object?.type === 'pixelGrid' ||
    object?.type === 'lineArt'
  )
}

const POLYGON_CLOSE_MM = 3

function usesEndpointHandles(object: Drawable | null): boolean {
  return object?.type === 'line' || object?.type === 'circle'
}

function isPaperBackground(target: Konva.Node): boolean {
  const name = target.name()
  return name === 'paper' || name === 'grid'
}

export function DrawingCanvas({ onTextClick, onTextEdit, onPixelGridEdit, onLineArtEdit, suppressOverlays = false }: Props) {
  const { canvasTheme } = useColorScheme()
  const { scene, tool, selectedIds, draft, dimensionEdit, canvasSize, pageRotation, gridSnapEnabled, gridSizeMm } =
    useEditorStore()
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const paperW = paper.widthMm * PIXELS_PER_MM
  const paperH = paper.heightMm * PIXELS_PER_MM

  const [isDrawing, setIsDrawing] = useState(false)
  const [marquee, setMarquee] = useState<{ start: Point; end: Point } | null>(null)
  const [ctrlHeld, setCtrlHeld] = useState(false)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 60, y: 60 })
  const [isPanning, setIsPanning] = useState(false)
  const [containerRect, setContainerRect] = useState<DOMRect | null>(null)
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 })
  const [transformingId, setTransformingId] = useState<string | null>(null)
  const [transformPreview, setTransformPreview] = useState<Rectangle | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const cameraRef = useRef<Konva.Group>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const shapeRefs = useRef<Map<string, Konva.Group>>(new Map())
  const dragSnapshot = useRef<Drawable[]>([])
  const dragNodeStart = useRef<Map<string, Point>>(new Map())
  const transformSnapshot = useRef<{
    center: Point
    pivot: Point
    bounds: Bounds
    rotation: number
    scaleX: number
    scaleY: number
    rectBase?: Pick<Rectangle, 'x' | 'y' | 'width' | 'height' | 'rotation'>
  } | null>(null)
  const panStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 })
  const panRef = useRef(pan)
  panRef.current = pan
  const transformNodeStart = useRef<{ x: number; y: number; rotation: number } | null>(null)
  const lastPaperFitKey = useRef<string | null>(null)

  const selectedObject = selectedIds.length === 1
    ? scene.objects.find((o) => o.id === selectedIds[0]) ?? null
    : null

  const focusCanvas = useCallback(() => {
    containerRef.current?.focus({ preventScroll: true })
  }, [])

  const handleEscapeCanvas = useCallback(() => {
    setIsDrawing(false)
    setMarquee(null)
  }, [])

  const fitPage = useCallback(() => {
    const fit = computeFitView(viewportSize.w, viewportSize.h, paperW, paperH)
    if (!fit) return
    setZoom(fit.zoom)
    setPan(fit.pan)
  }, [viewportSize.w, viewportSize.h, paperW, paperH])

  useKeyboardShortcuts({ onEscape: handleEscapeCanvas, onFitPage: fitPage })

  useLayoutEffect(() => {
    if (!transformingId || !transformNodeStart.current) return
    const node = shapeRefs.current.get(transformingId)
    if (!node) return
    const { x, y, rotation } = transformNodeStart.current
    node.position({ x, y })
    node.rotation(rotation)
  }, [transformingId])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const update = () => {
      setViewportSize({ w: el.clientWidth, h: el.clientHeight })
      setContainerRect(el.getBoundingClientRect())
    }
    update()

    const observer = new ResizeObserver(update)
    observer.observe(el)
    window.addEventListener('scroll', update, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update, true)
    }
  }, [])

  useLayoutEffect(() => {
    if (viewportSize.w <= 0 || viewportSize.h <= 0) return

    const paperFitKey = `${canvasSize}:${pageRotation}`
    if (lastPaperFitKey.current === paperFitKey) return

    const fit = computeFitView(viewportSize.w, viewportSize.h, paperW, paperH)
    if (!fit) return

    setZoom(fit.zoom)
    setPan(fit.pan)
    lastPaperFitKey.current = paperFitKey
  }, [canvasSize, pageRotation, viewportSize.w, viewportSize.h, paperW, paperH])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setCtrlHeld(true)
      if (e.key === ' ' && !isDialogOpen() && !(e.target as HTMLElement).closest('input,textarea')) {
        e.preventDefault()
        setSpaceHeld(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setCtrlHeld(false)
      if (e.key === ' ') setSpaceHeld(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 1 && e.button !== 2) return
      const target = e.target as HTMLElement | null
      if (e.button === 2 && !(target && containerRef.current?.contains(target))) return
      if (target?.closest('input, textarea, select, button, .text-dialog')) return
      e.preventDefault()
      e.stopPropagation()
      setIsPanning(true)
      panStart.current = {
        x: e.clientX,
        y: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      }
    }
    window.addEventListener('mousedown', onMouseDown, true)
    return () => window.removeEventListener('mousedown', onMouseDown, true)
  }, [])

  // On the window, so a pan keeps going when the pointer leaves the canvas.
  useEffect(() => {
    if (!isPanning) return
    const onMouseMove = (e: MouseEvent) => {
      const { x, y, panX, panY } = panStart.current
      setPan({ x: panX + e.clientX - x, y: panY + e.clientY - y })
    }
    const stop = () => setIsPanning(false)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
    }
  }, [isPanning])

  useEffect(() => {
    const tr = transformerRef.current
    if (!tr) return

    if (tool !== 'select' || selectedIds.length !== 1 || !usesTransformer(selectedObject)) {
      tr.nodes([])
      tr.getLayer()?.batchDraw()
      return
    }

    const node = shapeRefs.current.get(selectedIds[0])
    if (node) {
      tr.nodes([node])
      tr.getLayer()?.batchDraw()
    }
  }, [selectedIds, tool, scene.objects, selectedObject, ctrlHeld])

  const getPointerPosMm = useCallback(
    (stage: Konva.Stage): Point => {
      const pos = stage.getPointerPosition()
      if (!pos) return { x: 0, y: 0 }
      const camera = cameraRef.current
      if (!camera) return { x: 0, y: 0 }
      const local = camera.getAbsoluteTransform().copy().invert().point(pos)
      const point = { x: local.x / PIXELS_PER_MM, y: local.y / PIXELS_PER_MM }
      return gridSnapEnabled ? snapToGrid(point, gridSizeMm) : point
    },
    [gridSnapEnabled, gridSizeMm],
  )

  const syncNodePositions = useCallback(() => {
    selectedIds.forEach((id) => {
      const obj = scene.objects.find((o) => o.id === id)
      const node = shapeRefs.current.get(id)
      if (obj && node) {
        const pos = getShapeNodePosition(obj)
        node.position(pos)
        if (obj.type === 'rectangle') {
          node.rotation(obj.rotation)
        } else if (obj.type === 'text') {
          node.rotation(obj.rotation ?? 0)
        }
      }
    })
  }, [selectedIds, scene.objects])

  const startDimensionEdit = useCallback((shape: DraftShape) => {
    switch (shape.type) {
      case 'line':
        if (distance(shape.start, shape.end) > 0.5) {
          setDimensionEdit({ type: 'line', start: shape.start, end: shape.end })
        }
        break
      case 'circle':
        if (shape.radius > 0.5) {
          setDimensionEdit({ type: 'circle', center: shape.center, radius: shape.radius })
        }
        break
      case 'rectangle': {
        const w = Math.abs(shape.corner2.x - shape.corner1.x)
        const h = Math.abs(shape.corner2.y - shape.corner1.y)
        if (w > 0.5 && h > 0.5) {
          setDimensionEdit({ type: 'rectangle', corner1: shape.corner1, corner2: shape.corner2 })
        }
        break
      }
    }
    setDraft(null)
  }, [])

  const selectInMarquee = useCallback(
    (start: Point, end: Point, additive: boolean) => {
      const rect = rectFromPoints(start, end)
      const ids = scene.objects
        .filter((obj) => {
          const bounds = getObjectBounds(obj)
          return bounds && boundsIntersect(bounds, rect)
        })
        .map((obj) => obj.id)

      if (additive) {
        selectObjects([...new Set([...selectedIds, ...ids])])
      } else {
        selectObjects(ids)
      }
    },
    [scene.objects, selectedIds],
  )

  const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return

    const pointer = stage.getPointerPosition()
    if (!pointer) return

    const scaleBy = 1.08
    const newZoom = e.evt.deltaY < 0 ? zoom * scaleBy : zoom / scaleBy
    const clamped = Math.min(4, Math.max(0.25, newZoom))

    const mousePointTo = {
      x: (pointer.x - pan.x) / zoom,
      y: (pointer.y - pan.y) / zoom,
    }

    setZoom(clamped)
    setPan({
      x: pointer.x - mousePointTo.x * clamped,
      y: pointer.y - mousePointTo.y * clamped,
    })
  }, [zoom, pan])

  const handleBackgroundMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      const stage = stageRef.current
      if (!stage) return

      if (dimensionEdit) {
        commitDimensionEdit()
        return
      }

      if (spaceHeld) {
        setIsPanning(true)
        if (e.evt instanceof MouseEvent) {
          panStart.current = { x: e.evt.clientX, y: e.evt.clientY, panX: pan.x, panY: pan.y }
        }
        return
      }

      const pos = getPointerPosMm(stage)

      if (tool === 'select') {
        const additive = e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey
        if (!additive) selectObject(null)
        setMarquee({ start: pos, end: pos })
        return
      }

      if (tool === 'text') {
        onTextClick(pos)
        return
      }

      if (tool === 'polygon') {
        if (draft?.type === 'polygon') {
          if (draft.points.length >= 3 && distance(pos, draft.points[0]) < POLYGON_CLOSE_MM) {
            addObject({ type: 'polygon', points: draft.points, fill: getDefaultFill() })
            setDraft(null)
          } else {
            const anchor = draft.points[draft.points.length - 1]
            const next = ctrlHeld ? snapLineEnd(anchor, pos, true) : pos
            setDraft({ type: 'polygon', points: [...draft.points, next], cursor: next })
          }
        } else {
          setDraft({ type: 'polygon', points: [pos], cursor: pos })
        }
        return
      }

      if (tool === 'polyline') {
        if (draft?.type === 'polylinePath') {
          const anchor = draft.points[draft.points.length - 1]
          const next = ctrlHeld ? snapLineEnd(anchor, pos, true) : pos
          setDraft({ type: 'polylinePath', points: [...draft.points, next], cursor: next })
        } else {
          setDraft({ type: 'polylinePath', points: [pos], cursor: pos })
        }
        return
      }

      setIsDrawing(true)

      if (tool === 'line') {
        setDraft({ type: 'line', start: pos, end: pos })
      } else if (tool === 'circle') {
        setDraft({ type: 'circle', center: pos, radius: 0 })
      } else if (tool === 'rectangle') {
        setDraft({ type: 'rectangle', corner1: pos, corner2: pos })
      } else if (tool === 'freehand') {
        setDraft({ type: 'freehand', points: [pos] })
      }
    },
    [tool, onTextClick, dimensionEdit, spaceHeld, pan, getPointerPosMm, draft, ctrlHeld],
  )

  const handleMouseMove = useCallback(
    () => {
      if (isPanning) return

      const stage = stageRef.current
      if (!stage) return

      const pos = getPointerPosMm(stage)

      if (marquee) {
        setMarquee({ ...marquee, end: pos })
        return
      }

      if (draft?.type === 'polygon') {
        const anchor = draft.points[draft.points.length - 1]
        const cursor = draft.points.length > 0 ? snapLineEnd(anchor, pos, ctrlHeld) : pos
        setDraft({ ...draft, cursor })
        return
      }

      if (draft?.type === 'polylinePath') {
        const anchor = draft.points[draft.points.length - 1]
        const cursor = draft.points.length > 0 ? snapLineEnd(anchor, pos, ctrlHeld) : pos
        setDraft({ ...draft, cursor })
        return
      }

      if (!isDrawing || !draft) return

      if (draft.type === 'line') {
        setDraft({ ...draft, end: snapLineEnd(draft.start, pos, ctrlHeld) })
      } else if (draft.type === 'circle') {
        setDraft({ ...draft, radius: distance(draft.center, pos) })
      } else if (draft.type === 'rectangle') {
        setDraft({ ...draft, corner2: pos })
      } else if (draft.type === 'freehand') {
        setDraft({ ...draft, points: [...draft.points, pos] })
      }
    },
    [isDrawing, draft, marquee, ctrlHeld, isPanning, getPointerPosMm],
  )

  const handleMouseUp = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (isPanning) return

      if (marquee) {
        const { start, end } = marquee
        if (distance(start, end) > 1) {
          selectInMarquee(start, end, e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey)
        }
        setMarquee(null)
        return
      }

      if (!isDrawing) return
      setIsDrawing(false)

      if (!draft) return

      if (draft.type === 'freehand') {
        if (draft.points.length >= 2) {
          addObject({ type: 'polyline', points: draft.points })
        }
        setDraft(null)
      } else {
        startDimensionEdit(draft)
      }
    },
    [isDrawing, draft, marquee, selectInMarquee, isPanning, startDimensionEdit],
  )

  const handleDragStart = useCallback(() => {
    beginGesture()
    dragSnapshot.current = scene.objects
      .filter((o) => selectedIds.includes(o.id))
      .map((o) => structuredClone(o))
    dragNodeStart.current = new Map()
    selectedIds.forEach((id) => {
      const node = shapeRefs.current.get(id)
      if (node) {
        dragNodeStart.current.set(id, { x: node.x(), y: node.y() })
      }
    })
    syncNodePositions()
  }, [scene.objects, selectedIds, syncNodePositions])

  const handleDragMove = useCallback(
    (id: string) => {
      const node = shapeRefs.current.get(id)
      const start = dragNodeStart.current.get(id)
      if (!node || !start) return
      let nx = node.x()
      let ny = node.y()
      if (gridSnapEnabled) {
        const snapped = snapToGrid({ x: nx, y: ny }, gridSizeMm)
        nx = snapped.x
        ny = snapped.y
        node.position({ x: nx, y: ny })
      }
      const dx = nx - start.x
      const dy = ny - start.y
      applyTranslateFromSnapshot(dragSnapshot.current, dx, dy)
      syncNodePositions()
    },
    [syncNodePositions, gridSnapEnabled, gridSizeMm],
  )

  const handleDragEnd = useCallback(() => {
    syncNodePositions()
    endGesture()
  }, [syncNodePositions])

  const handleTransformStart = useCallback(() => {
    beginGesture()
    const node = shapeRefs.current.get(selectedIds[0])
    const obj = selectedObject
    if (!node || !obj) return

    if (obj.type === 'rectangle') {
      node.position({ x: obj.x + obj.width / 2, y: obj.y + obj.height / 2 })
      node.rotation(obj.rotation)
    } else if (obj.type === 'text') {
      node.position(getShapeNodePosition(obj))
      node.rotation(obj.rotation ?? 0)
    }

    transformNodeStart.current = { x: node.x(), y: node.y(), rotation: node.rotation() }
    setTransformPreview(null)
    setTransformingId(obj.id)

    const objBounds = getObjectBounds(obj)

    transformSnapshot.current = {
      center: { x: 0, y: 0 },
      pivot: getObjectPivot(obj),
      bounds: objBounds ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      rotation: node.rotation(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
      rectBase:
        obj.type === 'rectangle'
          ? {
              x: obj.x,
              y: obj.y,
              width: Math.abs(obj.width),
              height: Math.abs(obj.height),
              rotation: obj.rotation,
            }
          : undefined,
    }
  }, [selectedIds, selectedObject])

  const handleTransform = useCallback(() => {
    const node = shapeRefs.current.get(selectedIds[0])
    const snap = transformSnapshot.current
    if (!node || !snap || !selectedObject) return

    if (selectedObject.type === 'rectangle' && snap.rectBase) {
      const scaleX = node.scaleX() / snap.scaleX
      const scaleY = node.scaleY() / snap.scaleY
      const rotDelta = node.rotation() - snap.rotation
      const isResizing = Math.abs(scaleX - 1) > 0.001 || Math.abs(scaleY - 1) > 0.001
      let next = rectangleFromNodeTransform(
        snap.rectBase,
        node.x(),
        node.y(),
        scaleX,
        scaleY,
        rotDelta,
        { snapAspect: ctrlHeld && isResizing, snapRotation: ctrlHeld },
      )
      if (next) {
        if (gridSnapEnabled && next.rotation % 90 === 0) {
          const pos = snapToGrid({ x: next.x, y: next.y }, gridSizeMm)
          const size = snapToGrid({ x: next.width, y: next.height }, gridSizeMm)
          next = {
            ...next,
            x: pos.x,
            y: pos.y,
            width: Math.max(gridSizeMm, size.x),
            height: Math.max(gridSizeMm, size.y),
          }
        }
        if (ctrlHeld) {
          node.rotation(snap.rotation + (next.rotation - snap.rectBase.rotation))
        }
        setTransformPreview({ ...selectedObject, ...next })
      }
    }
  }, [ctrlHeld, selectedIds, selectedObject, gridSnapEnabled, gridSizeMm])

  const handleTransformEnd = useCallback(() => {
    const node = shapeRefs.current.get(selectedIds[0])
    const snap = transformSnapshot.current
    if (!node || !snap || !selectedObject) return

    const scaleX = node.scaleX() / snap.scaleX
    const scaleY = node.scaleY() / snap.scaleY
    const rotation = node.rotation() - snap.rotation

    if (selectedObject.type === 'text') {
      const baked = textFromNodeLocalTransform(
        textLocalPaths(selectedObject),
        selectedObject.fontSize,
        selectedObject.wrapWidth,
        node.getTransform(),
      )
      const newRotation = ((node.rotation() % 360) + 360) % 360
      node.rotation(newRotation)
      node.scaleX(1)
      node.scaleY(1)
      node.offsetX(0)
      node.offsetY(0)
      const resized = { ...selectedObject, ...baked, rotation: newRotation }
      updateObjectLive(selectedObject.id, resized)
      node.position(getShapeNodePosition(resized))
    } else {
      node.rotation(0)
      node.scaleX(1)
      node.scaleY(1)
      node.offsetX(0)
      node.offsetY(0)

      if (selectedObject.type === 'rectangle' && snap.rectBase) {
        const isResizing = Math.abs(scaleX - 1) > 0.001 || Math.abs(scaleY - 1) > 0.001
        let next = rectangleFromNodeTransform(
          snap.rectBase,
          node.x(),
          node.y(),
          scaleX,
          scaleY,
          rotation,
          { snapAspect: ctrlHeld && isResizing, snapRotation: ctrlHeld },
        )
        if (next) {
          if (gridSnapEnabled && next.rotation % 90 === 0) {
            const pos = snapToGrid({ x: next.x, y: next.y }, gridSizeMm)
            const size = snapToGrid({ x: next.width, y: next.height }, gridSizeMm)
            next = {
              ...next,
              x: pos.x,
              y: pos.y,
              width: Math.max(gridSizeMm, size.x),
              height: Math.max(gridSizeMm, size.y),
            }
          }
          updateObjectLive(selectedObject.id, next)
        }
        node.position({ x: node.x(), y: node.y() })
      } else {
        node.position({ x: 0, y: 0 })
        let rot = rotation
        if (ctrlHeld) rot = snapRotation(rot)
        if (rot !== 0 || scaleX !== 1 || scaleY !== 1) {
          const activeAnchor = transformerRef.current?.getActiveAnchor() ?? ''
          const pivot =
            activeAnchor && snap.bounds
              ? getResizeFixedPoint(snap.bounds, activeAnchor)
              : snap.pivot
          applyTransformSelection(pivot, rot, scaleX, scaleY)
        }
      }
    }

    transformSnapshot.current = null
    transformNodeStart.current = null
    setTransformingId(null)
    setTransformPreview(null)
    syncNodePositions()
    endGesture()
  }, [selectedIds, selectedObject, ctrlHeld, syncNodePositions, gridSnapEnabled, gridSizeMm])

  const registerRef = useCallback((id: string, node: Konva.Group | null) => {
    if (node) shapeRefs.current.set(id, node)
    else shapeRefs.current.delete(id)
  }, [])

  const marqueeRect = marquee ? rectFromPoints(marquee.start, marquee.end) : null
  const cursor = isPanning ? 'grabbing' : spaceHeld ? 'grab' : tool === 'select' ? 'default' : 'crosshair'

  return (
    <div
      ref={containerRef}
      className="canvas-viewport"
      tabIndex={0}
      onMouseDown={focusCanvas}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Stage
        ref={stageRef}
        width={viewportSize.w}
        height={viewportSize.h}
        onWheel={handleWheel}
        onMouseDown={(e) => {
          focusCanvas()
          if (e.target === stageRef.current || isPaperBackground(e.target)) {
            handleBackgroundMouseDown(e)
          }
        }}
        onMousemove={handleMouseMove}
        onMouseup={handleMouseUp}
        onMouseLeave={(e) => handleMouseUp(e)}
        onDblClick={(e) => {
          if (tool !== 'polyline') return
          if (!(e.target === stageRef.current || isPaperBackground(e.target))) return
          if (draft?.type !== 'polylinePath') return
          if (draft.points.length >= 2) addObject({ type: 'polyline', points: draft.points })
          setDraft(null)
        }}
        style={{ background: canvasTheme.desk, cursor }}
      >
        <Layer>
          <Group ref={cameraRef} x={pan.x} y={pan.y} scaleX={zoom} scaleY={zoom}>
            <Rect
              name="paper"
              x={0}
              y={0}
              width={paperW}
              height={paperH}
              fill={canvasTheme.paper}
              shadowColor={canvasTheme.paperShadow}
              shadowBlur={0}
              shadowOffset={{ x: 4, y: 4 }}
              shadowOpacity={1}
            />

            <Group name="grid" listening={false}>
              <Line
                points={[0, 0, paperW, 0, paperW, paperH, 0, paperH]}
                closed
                stroke={canvasTheme.gridMajor}
                strokeWidth={1}
              />
              {Array.from({ length: Math.floor(paper.widthMm / 10) + 1 }, (_, i) => (
                <Line
                  key={`v-${i}`}
                  points={[i * 10 * PIXELS_PER_MM, 0, i * 10 * PIXELS_PER_MM, paperH]}
                  stroke={canvasTheme.gridMinor}
                  strokeWidth={1}
                />
              ))}
              {Array.from({ length: Math.floor(paper.heightMm / 10) + 1 }, (_, i) => (
                <Line
                  key={`h-${i}`}
                  points={[0, i * 10 * PIXELS_PER_MM, paperW, i * 10 * PIXELS_PER_MM]}
                  stroke={canvasTheme.gridMinor}
                  strokeWidth={1}
                />
              ))}
            </Group>

            <Group x={0} y={0} scaleX={PIXELS_PER_MM} scaleY={PIXELS_PER_MM}>
              {gridSnapEnabled && (
                <Group name="snap-grid" listening={false}>
                  {Array.from({ length: Math.floor(paper.widthMm / gridSizeMm) + 1 }, (_, i) => (
                    <Line
                      key={`snap-v-${i}`}
                      points={[i * gridSizeMm, 0, i * gridSizeMm, paper.heightMm]}
                      stroke={canvasTheme.snapGrid}
                      strokeWidth={0.12}
                    />
                  ))}
                  {Array.from({ length: Math.floor(paper.heightMm / gridSizeMm) + 1 }, (_, i) => (
                    <Line
                      key={`snap-h-${i}`}
                      points={[0, i * gridSizeMm, paper.widthMm, i * gridSizeMm]}
                      stroke={canvasTheme.snapGrid}
                      strokeWidth={0.12}
                    />
                  ))}
                </Group>
              )}
              {scene.objects.map((obj: Drawable) => (
                <DrawableShape
                  key={obj.id}
                  ref={(node) => registerRef(obj.id, node)}
                  object={obj}
                  selected={selectedIds.includes(obj.id)}
                  interactive={!spaceHeld && tool === 'select'}
                  isTransforming={transformingId === obj.id}
                  draggable={
                    !spaceHeld &&
                    tool === 'select' &&
                    selectedIds.includes(obj.id) &&
                    !dimensionEdit
                  }
                  onSelect={selectObject}
                  onTextEdit={onTextEdit}
                  onPixelGridEdit={onPixelGridEdit}
                  onLineArtEdit={onLineArtEdit}
                  onFocusCanvas={focusCanvas}
                  onDragStart={handleDragStart}
                  onDragMove={handleDragMove}
                  onDragEnd={handleDragEnd}
                />
              ))}

              {selectedIds.length === 1 && tool === 'select' && selectedObject && !dimensionEdit && usesEndpointHandles(selectedObject) && (
                <ShapeHandles object={selectedObject} ctrlHeld={ctrlHeld} />
              )}

              <DraftShapePreview draft={draft} dimensionEdit={dimensionEdit} />

              {marqueeRect && (
                <Rect
                  x={marqueeRect.minX}
                  y={marqueeRect.minY}
                  width={marqueeRect.maxX - marqueeRect.minX}
                  height={marqueeRect.maxY - marqueeRect.minY}
                  fill="rgba(255, 68, 51, 0.1)"
                  stroke={canvasTheme.accent}
                  strokeWidth={0.3}
                  listening={false}
                />
              )}

              <Transformer
                ref={transformerRef}
                rotateEnabled={false}
                borderStroke={canvasTheme.accent}
                anchorFill={canvasTheme.accent}
                anchorStroke={canvasTheme.ink}
                anchorSize={8}
                anchorCornerRadius={0}
                keepRatio={ctrlHeld || selectedObject?.type === 'text' || selectedObject?.type === 'pixelGrid' || selectedObject?.type === 'lineArt'}
                enabledAnchors={
                  selectedObject?.type === 'text'
                    ? ['top-left', 'top-right', 'bottom-left', 'bottom-right']
                    : ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right', 'top-center', 'bottom-center']
                }
                boundBoxFunc={(oldBox, newBox) => {
                  if (Math.abs(newBox.width) < 2 || Math.abs(newBox.height) < 2) return oldBox
                  return newBox
                }}
                onTransformStart={handleTransformStart}
                onTransform={handleTransform}
                onTransformEnd={handleTransformEnd}
              />
              {tool === 'select' && !transformingId && !dimensionEdit && selectedObject?.type === 'text' && (
                <TextWrapHandles
                  text={selectedObject}
                  pxPerMm={zoom * PIXELS_PER_MM}
                  snapMm={gridSnapEnabled ? gridSizeMm : null}
                />
              )}
            </Group>
          </Group>
        </Layer>
      </Stage>

      {dimensionEdit && containerRect && (
        <DimensionOverlay
          edit={dimensionEdit}
          zoom={zoom}
          pan={pan}
          containerRect={containerRect}
        />
      )}

      {containerRect && tool === 'select' && !dimensionEdit && !suppressOverlays && selectedObject && (
        <>
          {usesTransformer(selectedObject) && (
            <RotationHandle
              object={transformPreview ?? selectedObject}
              zoom={zoom}
              pan={pan}
              containerRect={containerRect}
            />
          )}
          {selectedObject.type === 'line' && (
            <InlineLineDimension
              line={selectedObject}
              zoom={zoom}
              pan={pan}
              containerRect={containerRect}
            />
          )}
          {selectedObject.type === 'circle' && (
            <InlineCircleDimension
              circle={selectedObject}
              zoom={zoom}
              pan={pan}
              containerRect={containerRect}
            />
          )}
          {selectedObject.type === 'rectangle' && (
            <InlineRectangleDimension
              rectangle={transformPreview ?? selectedObject}
              zoom={zoom}
              pan={pan}
              containerRect={containerRect}
            />
          )}
        </>
      )}

      <div className="canvas-status">
        <span className="canvas-label">
          {paper.label} ({paper.widthMm} × {paper.heightMm} mm) · {Math.round(zoom * 100)}% · Page{' '}
          {pageRotation}°
          {spaceHeld ? ' · Pan' : ''}
          {gridSnapEnabled ? ' · Grid snap' : ''}
          {ctrlHeld ? ` · ${MOD_KEY}: angle snap` : ''}
        </span>
        <button type="button" className="canvas-fit-btn" title="Show the whole page (F)" onClick={fitPage}>
          Fit page
        </button>
      </div>
    </div>
  )
}
