import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { interpolatePositionAtTime } from '@/core/plot-timing'
import { nozzleSegmentToBedPen } from '@/core/plot-preview'
import { SPEED_PRESETS, type SpeedPresetId } from '@/core/speed-presets'
import { useColorScheme } from '@/hooks/useColorScheme'
import { useEditorStore } from '@/hooks/useEditorStore'
import { usePlotPlayback } from '@/hooks/usePlotPlayback'
import { setSpeedPreset } from '@/store/editor-store'
import type { PlotPreviewPlan } from '@/core/plot-preview'
import type { CanvasTheme } from '@/theme'
import { PlotTimeline } from './PlotTimeline'

export type PreviewPanelMode = 'normal' | 'minimized' | 'maximized'

const VIEW_PADDING = 28
const PANEL_MODE_KEY = 'penplotter-preview-panel-mode'

function loadPanelMode(): PreviewPanelMode {
  try {
    const v = localStorage.getItem(PANEL_MODE_KEY)
    if (v === 'normal' || v === 'minimized' || v === 'maximized') return v
  } catch {
    /* ignore */
  }
  return 'normal'
}

function savePanelMode(mode: PreviewPanelMode) {
  try {
    localStorage.setItem(PANEL_MODE_KEY, mode)
  } catch {
    /* ignore */
  }
}

function bedToScreen(
  x: number,
  y: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  bedHeight: number,
) {
  return {
    x: offsetX + x * scale,
    y: offsetY + (bedHeight - y) * scale,
  }
}

function computeViewport(
  viewportW: number,
  viewportH: number,
  bedW: number,
  bedH: number,
): { scale: number; offsetX: number; offsetY: number } {
  if (viewportW <= 0 || viewportH <= 0) return { scale: 1, offsetX: 0, offsetY: 0 }
  const availW = viewportW - VIEW_PADDING * 2
  const availH = viewportH - VIEW_PADDING * 2
  const scale = Math.min(availW / bedW, availH / bedH)
  return {
    scale,
    offsetX: (viewportW - bedW * scale) / 2,
    offsetY: (viewportH - bedH * scale) / 2,
  }
}

type DrawPreviewOptions = {
  scrubTimeSec: number
  activeLayerId: string | null
  showToolhead: boolean
  travelOpacity: number
  showFuturePreview: boolean
}

function segmentEndTime(preview: PlotPreviewPlan, moveIndex: number): number {
  return preview.moveTimings[moveIndex]?.cumulativeSec ?? 0
}

function segmentStartTime(preview: PlotPreviewPlan, moveIndex: number): number {
  if (moveIndex <= 0) return 0
  return preview.moveTimings[moveIndex - 1]?.cumulativeSec ?? 0
}

function drawPreview(
  ctx: CanvasRenderingContext2D,
  preview: PlotPreviewPlan,
  theme: CanvasTheme,
  viewportW: number,
  viewportH: number,
  options: DrawPreviewOptions,
) {
  const {
    scrubTimeSec,
    activeLayerId,
    showToolhead,
    travelOpacity,
    showFuturePreview,
  } = options
  ctx.clearRect(0, 0, viewportW, viewportH)

  const { scale, offsetX, offsetY } = computeViewport(
    viewportW,
    viewportH,
    preview.bedWidthMm,
    preview.bedHeightMm,
  )
  const toScreen = (x: number, y: number) =>
    bedToScreen(x, y, scale, offsetX, offsetY, preview.bedHeightMm)

  const penOffset = preview.penOffset

  const bedOrigin = toScreen(0, preview.bedHeightMm)
  ctx.fillStyle = theme.desk
  ctx.fillRect(
    bedOrigin.x,
    bedOrigin.y,
    preview.bedWidthMm * scale,
    preview.bedHeightMm * scale,
  )
  ctx.strokeStyle = theme.inkMuted
  ctx.lineWidth = 1.5
  ctx.strokeRect(
    bedOrigin.x,
    bedOrigin.y,
    preview.bedWidthMm * scale,
    preview.bedHeightMm * scale,
  )

  const paper = preview.paperOnBed
  const paperTopLeft = toScreen(paper.x, paper.y + paper.height)
  ctx.fillStyle = theme.paper
  ctx.fillRect(paperTopLeft.x, paperTopLeft.y, paper.width * scale, paper.height * scale)
  ctx.strokeStyle = theme.accent
  ctx.lineWidth = 1.2
  ctx.setLineDash([4, 3])
  ctx.strokeRect(paperTopLeft.x, paperTopLeft.y, paper.width * scale, paper.height * scale)
  ctx.setLineDash([])

  ctx.lineCap = 'round'
  for (const rawSeg of preview.segments) {
    const seg = nozzleSegmentToBedPen(rawSeg, penOffset)
    const endTime = segmentEndTime(preview, seg.moveIndex)
    const startTime = segmentStartTime(preview, seg.moveIndex)
    const isPast = endTime <= scrubTimeSec
    const isPartial = !isPast && startTime < scrubTimeSec
    const isActiveLayer = activeLayerId !== null && seg.layerId === activeLayerId
    const isTravel = seg.pen === 'up'

    if (isTravel && travelOpacity <= 0.001) continue

    let a = toScreen(seg.x1, seg.y1)
    let b = toScreen(seg.x2, seg.y2)

    if (isPartial) {
      const span = endTime - startTime
      const t = span > 0 ? (scrubTimeSec - startTime) / span : 1
      b = {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      }
    }

    if (isPast || isPartial) {
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
    }

    if (isPast || isPartial) {
      if (isPartial) {
        ctx.strokeStyle = isActiveLayer ? theme.accent : theme.ink
        ctx.lineWidth = isTravel ? 0.75 : 1.35
        ctx.globalAlpha = isTravel ? Math.max(0.02, travelOpacity * 1.6) : 1
        ctx.setLineDash(isTravel ? [3, 2] : [])
      } else if (isActiveLayer) {
        ctx.strokeStyle = theme.accent
        ctx.lineWidth = isTravel ? 0.75 : 1.35
        ctx.globalAlpha = isTravel ? Math.max(0.02, travelOpacity * 1.35) : 1
        ctx.setLineDash(isTravel ? [3, 2] : [])
      } else {
        ctx.strokeStyle = isTravel ? theme.inkMuted : theme.ink
        ctx.lineWidth = isTravel ? 0.6 : 1
        ctx.globalAlpha = isTravel ? travelOpacity : 0.9
        ctx.setLineDash(isTravel ? [3, 2] : [])
      }
      ctx.stroke()
      continue
    }

    if (!showFuturePreview) continue

    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.strokeStyle = theme.inkMuted
    ctx.lineWidth = isTravel ? 0.5 : 0.8
    ctx.globalAlpha = isTravel ? Math.max(0.01, travelOpacity * 0.35) : 0.32
    ctx.setLineDash(isTravel ? [2, 3] : [])
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.setLineDash([])

  const currentMove = interpolatePositionAtTime(
    preview.moves,
    preview.moveTimings,
    scrubTimeSec,
    preview.segments,
  )
  if (currentMove) {
    const toolhead = toScreen(currentMove.x, currentMove.y)
    const penTip = toScreen(currentMove.x + penOffset.x, currentMove.y + penOffset.y)

    if (showToolhead) {
      ctx.strokeStyle = theme.accent
      ctx.lineWidth = 1
      ctx.globalAlpha = 0.8
      ctx.setLineDash([2, 2])
      ctx.beginPath()
      ctx.moveTo(toolhead.x, toolhead.y)
      ctx.lineTo(penTip.x, penTip.y)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }

    ctx.fillStyle = theme.accent
    ctx.strokeStyle = theme.ink
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(penTip.x, penTip.y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    if (showToolhead) {
      ctx.fillStyle = theme.paper
      ctx.beginPath()
      ctx.arc(toolhead.x, toolhead.y, 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(toolhead.x - 4, toolhead.y)
      ctx.lineTo(toolhead.x + 4, toolhead.y)
      ctx.moveTo(toolhead.x, toolhead.y - 4)
      ctx.lineTo(toolhead.x, toolhead.y + 4)
      ctx.stroke()
    }
  }

  ctx.font = '9px "Space Mono", monospace'
  ctx.fillStyle = theme.inkMuted
  const back = toScreen(4, preview.bedHeightMm - 6)
  const front = toScreen(4, 6)
  ctx.fillText('BACK', back.x, back.y)
  ctx.fillText('FRONT', front.x, front.y)
}

type PlotPreviewPanelProps = {
  mode: PreviewPanelMode
  onModeChange: (mode: PreviewPanelMode) => void
}

export function PlotPreviewPanel({ mode, onModeChange }: PlotPreviewPanelProps) {
  const { canvasTheme } = useColorScheme()
  const {
    preview,
    scrubTimeSec,
    activeLayerId,
    showToolhead,
    travelOpacity,
    showFuturePreview,
  } = usePlotPlayback()
  const { speedPreset } = useEditorStore()
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [viewport, setViewport] = useState({ w: 0, h: 0 })

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => setViewport({ w: el.clientWidth, h: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [mode])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || viewport.w <= 0 || viewport.h <= 0 || mode === 'minimized') return

    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(viewport.w * dpr)
    canvas.height = Math.floor(viewport.h * dpr)
    canvas.style.width = `${viewport.w}px`
    canvas.style.height = `${viewport.h}px`

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawPreview(ctx, preview, canvasTheme, viewport.w, viewport.h, {
      scrubTimeSec,
      activeLayerId,
      showToolhead,
      travelOpacity,
      showFuturePreview,
    })
  }, [
    preview,
    canvasTheme,
    viewport.w,
    viewport.h,
    scrubTimeSec,
    activeLayerId,
    showToolhead,
    travelOpacity,
    showFuturePreview,
    mode,
  ])

  const setMode = (next: PreviewPanelMode) => {
    savePanelMode(next)
    onModeChange(next)
  }

  const isMinimized = mode === 'minimized'

  return (
    <aside className={`plot-preview-panel plot-preview-panel--${mode}`}>
      <header className="plot-preview-header">
        <div className="plot-preview-header-row">
          <h2 className="plot-preview-title">Plot preview</h2>
          <div className="plot-preview-mode-btns plot-preview-speed-btns">
            {(Object.keys(SPEED_PRESETS) as SpeedPresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`plot-preview-mode-btn ${speedPreset === id ? 'active' : ''}`}
                title={`${SPEED_PRESETS[id].label} — ${SPEED_PRESETS[id].speedMmS} mm/s draw speed`}
                aria-pressed={speedPreset === id}
                onClick={() => setSpeedPreset(id)}
              >
                {SPEED_PRESETS[id].icon}
              </button>
            ))}
          </div>
          <div className="plot-preview-mode-btns">
            <button
              type="button"
              className={`plot-preview-mode-btn ${mode === 'minimized' ? 'active' : ''}`}
              title="Minimized view"
              aria-pressed={mode === 'minimized'}
              onClick={() => setMode('minimized')}
            >
              ─
            </button>
            <button
              type="button"
              className={`plot-preview-mode-btn ${mode === 'normal' ? 'active' : ''}`}
              title="Normal view"
              aria-pressed={mode === 'normal'}
              onClick={() => setMode('normal')}
            >
              ▢
            </button>
            <button
              type="button"
              className={`plot-preview-mode-btn ${mode === 'maximized' ? 'active' : ''}`}
              title="Maximized view"
              aria-pressed={mode === 'maximized'}
              onClick={() => setMode('maximized')}
            >
              ⛶
            </button>
          </div>
        </div>
      </header>

      {!isMinimized && (
        <>
          <div ref={containerRef} className="plot-preview-viewport">
            {viewport.w > 0 && viewport.h > 0 && (
              <canvas ref={canvasRef} className="plot-preview-canvas" aria-label="Bed plot preview" />
            )}
            {preview.moves.length === 0 && (
              <p className="plot-preview-empty">Add shapes to see toolpaths</p>
            )}
          </div>

          {preview.moves.length > 0 && <PlotTimeline />}

        </>
      )}

      {isMinimized && (
        <p className="plot-preview-minimized-hint">
          {preview.layers.length} layer{preview.layers.length === 1 ? '' : 's'} ·{' '}
          {preview.moves.length} moves
        </p>
      )}
    </aside>
  )
}

export { loadPanelMode }
