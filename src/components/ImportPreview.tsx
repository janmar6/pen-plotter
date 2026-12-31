import { MOD_KEY } from '@/core/shortcut-label'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'
import { useCoarsePointer } from '@/hooks/useMedia'

const MIN_ZOOM = 1
const MAX_ZOOM = 8
const BUTTON_ZOOM_STEP = 1.5
/** A finger has to move this far before it paints, so a second one can still join to zoom. */
const TOUCH_START_PX = 6
/** Keeps the plot canvas within a sensible amount of memory when zoomed in. */
const MAX_CANVAS_PX = 4096

type View = 'plot' | 'both' | 'source'
const VIEWS: { id: View; label: string; title: string }[] = [
  { id: 'plot', label: 'Drawing', title: 'Show what gets plotted' },
  { id: 'both', label: 'Both', title: 'Show the drawing over the faded photo' },
  { id: 'source', label: 'Photo', title: 'Show the photo' },
]

/** Part of an image, 0–1 across and down. */
export type ImagePart = { x: number; y: number; width: number; height: number }

type Props = {
  /** Width against height of the photo. */
  aspect: number
  /**
   * Sizes the canvas and draws the photo; must change identity when the photo does. A function,
   * because React's development build walks through every pixel of an image passed as a prop.
   */
  renderPhoto: (canvas: HTMLCanvasElement) => void
  /** Draws the plot at the given canvas width; must change identity when the plot does. */
  renderPlot: ((ctx: CanvasRenderingContext2D, widthPx: number) => void) | null
  busy: boolean
  surfaceRef: RefObject<HTMLDivElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  painting: boolean
  /** Brush radius as a fraction of the image width. */
  brushRadius: number
  onPaintStart: (e: ReactPointerEvent) => void
  /** Called while Alt + scrolling with a brush active. */
  onBrushScale: (factor: number) => void
  /** Keeps only the part in view; in fractions of the image. */
  onCrop: (part: ImagePart) => void
  /** Set while cropped. */
  onUncrop?: () => void
  /** Shown at the top right when whatever is above the preview is out of view, e.g. the plot time. */
  status?: ReactNode
  children?: ReactNode
}

/** Source/plot preview. Ctrl/⌘ + scroll or pinch zooms; drag, right-drag or scroll pans. */
export function ImportPreview({
  aspect,
  renderPhoto,
  renderPlot,
  busy,
  surfaceRef,
  overlayRef,
  painting,
  brushRadius,
  onPaintStart,
  onBrushScale,
  onCrop,
  onUncrop,
  status,
  children,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const sourceRef = useRef<HTMLCanvasElement>(null)
  const plotRef = useRef<HTMLCanvasElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<{ fx: number; fy: number; vx: number; vy: number } | null>(null)
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const fingersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ gap: number; x: number; y: number } | null>(null)
  const pendingPaintRef = useRef<ReactPointerEvent | null>(null)
  const isCoarse = useCoarsePointer()
  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [view, setView] = useState<View>('plot')
  const [showMask, setShowMask] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)

  const fitWidth = Math.min(viewport.width, viewport.height * aspect)
  const width = Math.max(1, Math.floor(fitWidth * zoom))
  const height = Math.max(1, Math.floor(width / aspect))

  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => {
      // offset size, so scrollbars appearing at higher zoom don't change the fit
      setViewport({ width: el.offsetWidth - 4, height: el.offsetHeight - 4 })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (sourceRef.current) renderPhoto(sourceRef.current)
  }, [renderPhoto])

  useEffect(() => {
    const ctx = plotRef.current?.getContext('2d')
    if (!ctx || !renderPlot || width <= 1) return
    const wanted = Math.round(width * (globalThis.devicePixelRatio || 1))
    const limit = Math.floor(MAX_CANVAS_PX * Math.min(1, aspect))
    renderPlot(ctx, Math.min(wanted, limit))
  }, [aspect, renderPlot, width])

  const cropToView = () => {
    const view = viewportRef.current?.getBoundingClientRect()
    const surface = surfaceRef.current?.getBoundingClientRect()
    if (!view || !surface) return
    const left = Math.max(view.left, surface.left)
    const top = Math.max(view.top, surface.top)
    onCrop({
      x: (left - surface.left) / surface.width,
      y: (top - surface.top) / surface.height,
      width: (Math.min(view.right, surface.right) - left) / surface.width,
      height: (Math.min(view.bottom, surface.bottom) - top) / surface.height,
    })
    setZoom(MIN_ZOOM)
  }

  /** Zooms while keeping the point under (clientX, clientY) in place. */
  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const view = viewportRef.current?.getBoundingClientRect()
      const surface = surfaceRef.current?.getBoundingClientRect()
      if (!view || !surface) return
      const x = clientX ?? view.left + view.width / 2
      const y = clientY ?? view.top + view.height / 2
      anchorRef.current = {
        fx: (x - surface.left) / surface.width,
        fy: (y - surface.top) / surface.height,
        vx: x - view.left,
        vy: y - view.top,
      }
      setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z * factor)))
    },
    [surfaceRef],
  )

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const el = viewportRef.current
    if (!anchor || !el) return
    anchorRef.current = null
    el.scrollLeft = anchor.fx * width - anchor.vx
    el.scrollTop = anchor.fy * height - anchor.vy
  }, [width, height])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const resizing = painting && e.altKey
      if (!resizing && !e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const delta = Math.max(-50, Math.min(50, e.deltaY))
      if (resizing) onBrushScale(Math.exp(-delta * 0.004))
      else zoomAt(Math.exp(-delta * 0.01), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [onBrushScale, painting, zoomAt])

  useEffect(() => {
    if (!fullscreen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setFullscreen(false)
    }
    globalThis.addEventListener('keydown', onKeyDown, true)
    return () => globalThis.removeEventListener('keydown', onKeyDown, true)
  }, [fullscreen])

  const onPointerDown = (e: ReactPointerEvent) => {
    const el = viewportRef.current
    if (!el) return
    if (e.pointerType === 'touch') {
      const fingers = fingersRef.current
      if (e.isPrimary) fingers.clear()
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2) {
        const [a, b] = [...fingers.values()]
        // A stroke that has begun is finished first.
        const isStroke = painting && !pendingPaintRef.current && brushRadius > 0
        pendingPaintRef.current = null
        panRef.current = null
        if (!isStroke) pinchRef.current = { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        return
      }
      if (fingers.size > 2) return
      if (painting) {
        pendingPaintRef.current = e
        moveRing(e)
        return
      }
    }
    if (painting && e.button === 0) {
      onPaintStart(e)
      return
    }
    if (e.button > 2) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    panRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
  }

  const moveRing = (e: ReactPointerEvent) => {
    const surface = surfaceRef.current?.getBoundingClientRect()
    if (!ringRef.current || !surface) return
    ringRef.current.style.left = `${e.clientX - surface.left}px`
    ringRef.current.style.top = `${e.clientY - surface.top}px`
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const fingers = fingersRef.current
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pinch = pinchRef.current
    if (pinch && fingers.size >= 2) {
      const [a, b] = [...fingers.values()]
      const next = { gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      viewportRef.current?.scrollBy(pinch.x - next.x, pinch.y - next.y)
      zoomAt(next.gap / pinch.gap, next.x, next.y)
      pinchRef.current = next
      return
    }
    const waiting = pendingPaintRef.current
    if (waiting && Math.hypot(e.clientX - waiting.clientX, e.clientY - waiting.clientY) > TOUCH_START_PX) {
      pendingPaintRef.current = null
      if (brushRadius > 0) onPaintStart(waiting)
    }
    const pan = panRef.current
    const el = viewportRef.current
    if (pan && el) {
      el.scrollLeft = pan.left - (e.clientX - pan.x)
      el.scrollTop = pan.top - (e.clientY - pan.y)
    }
    moveRing(e)
  }

  const endPan = (e: ReactPointerEvent) => {
    panRef.current = null
    fingersRef.current.delete(e.pointerId)
    pinchRef.current = null
    const waiting = pendingPaintRef.current
    pendingPaintRef.current = null
    // A tap: paints one dab, or picks what is there.
    if (waiting && e.type === 'pointerup') onPaintStart(waiting)
  }

  return (
    <div className={`import-preview${fullscreen ? ' fullscreen' : ''}`}>
      {fullscreen && <div className="import-preview-status">{status}</div>}
      <div className="import-preview-controls">
        <div className="view-picker" role="group" aria-label="View">
          {VIEWS.map(({ id, label, title }) => (
            <button
              key={id}
              type="button"
              title={title}
              aria-pressed={view === id}
              className={`png-compare-toggle${view === id ? ' active' : ''}`}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {painting && (
          <button
            type="button"
            className="png-compare-toggle"
            onClick={() => setShowMask((v) => !v)}
          >
            {showMask ? 'Hide mask' : 'Show mask'}
          </button>
        )}
        <span className="import-preview-spacer" />
        <button
          type="button"
          className="png-compare-toggle"
          aria-label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => zoomAt(1 / BUTTON_ZOOM_STEP)}
        >
          −
        </button>
        <span className="import-preview-zoom">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="png-compare-toggle"
          aria-label="Zoom in"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => zoomAt(BUTTON_ZOOM_STEP)}
        >
          +
        </button>
        <button
          type="button"
          className="png-compare-toggle"
          disabled={zoom === MIN_ZOOM}
          onClick={() => setZoom(MIN_ZOOM)}
        >
          Fit
        </button>
        {(zoom > MIN_ZOOM || !onUncrop) && (
          <button
            type="button"
            className="png-compare-toggle"
            title="Zoom and drag to the part you want, then keep only that"
            disabled={zoom === MIN_ZOOM}
            onClick={cropToView}
          >
            Crop to view
          </button>
        )}
        {onUncrop && (
          <button type="button" className="png-compare-toggle" onClick={onUncrop}>
            Undo crop
          </button>
        )}
        <button
          type="button"
          className={`png-compare-toggle${fullscreen ? ' active' : ''}`}
          onClick={() => setFullscreen((v) => !v)}
        >
          {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </div>

      {children}

      <div className="import-preview-frame">
        <div
          ref={viewportRef}
          className={`import-preview-viewport${painting ? (brushRadius > 0 ? ' painting' : ' picking') : zoom > MIN_ZOOM ? ' pannable' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div ref={surfaceRef} className="import-preview-surface" style={{ width, height }}>
            <canvas ref={sourceRef} className={view === 'both' ? 'faded' : ''} hidden={view === 'plot'} />
            <canvas ref={plotRef} className={view === 'both' ? 'on-photo' : ''} hidden={view === 'source'} />
            <canvas ref={overlayRef} hidden={!painting || !showMask} aria-hidden="true" />
            {painting && brushRadius > 0 && (
              <div
                ref={ringRef}
                className="png-brush-cursor-ring"
                style={{ width: brushRadius * 2 * width, height: brushRadius * 2 * width }}
                aria-hidden="true"
              />
            )}
          </div>
        </div>
        <span className="png-compare-label png-compare-label-after">
          {view === 'source' ? 'Photo' : busy ? 'Updating…' : `Plot · ${PEN_VISUAL_WIDTH} mm pen`}
        </span>
      </div>
      <p className="png-import-grid-hint">
        {isCoarse
          ? `Pinch to zoom · ${painting ? 'two fingers' : 'drag'} to move`
          : `${MOD_KEY} + scroll to zoom · ${painting ? 'right-drag' : 'drag'} or scroll to pan${painting ? ' · Alt/⌥ + scroll for brush size' : ''}`}
      </p>
    </div>
  )
}
