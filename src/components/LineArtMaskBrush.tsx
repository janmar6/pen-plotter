import { useCallback, useEffect, useRef, type RefObject } from 'react'
import {
  cloneLineArtMask,
  createEmptyLineArtMask,
  lineArtMaskIsEmpty,
  maskBrushMmToPx,
  paintLineArtMask,
  previewToImageCoords,
  renderLineArtMaskOverlay,
  type LineArtMaskData,
  type LineArtMaskTool,
} from '@/core/line-art-mask'

export type LineArtMaskBrushProps = {
  containerRef: RefObject<HTMLElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  mask: LineArtMaskData
  imageW: number
  imageH: number
  layoutWidthMm: number
  previewWidth: number
  tool: LineArtMaskTool
  brushRadiusMm: number
  enabled: boolean
  onStrokeEnd: (mask: LineArtMaskData) => void
  onCursorMove?: (clientX: number, clientY: number) => void
  onCursorLeave?: () => void
}

export function useLineArtMaskPainting({
  containerRef,
  overlayRef,
  mask,
  imageW,
  imageH,
  layoutWidthMm,
  previewWidth,
  tool,
  brushRadiusMm,
  enabled,
  onStrokeEnd,
  onCursorMove,
  onCursorLeave,
}: LineArtMaskBrushProps): {
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerLeave: () => void
} {
  const paintingRef = useRef(false)
  const maskRef = useRef(mask)
  const rafRef = useRef<number | null>(null)
  const onStrokeEndRef = useRef(onStrokeEnd)
  onStrokeEndRef.current = onStrokeEnd

  const brushRadiusPx = maskBrushMmToPx(brushRadiusMm, imageW, layoutWidthMm)

  const redrawOverlay = useCallback(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    renderLineArtMaskOverlay(ctx, maskRef.current, previewWidth)
  }, [overlayRef, previewWidth])

  const scheduleOverlayRedraw = useCallback(() => {
    if (rafRef.current != null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      redrawOverlay()
    })
  }, [redrawOverlay])

  useEffect(() => {
    const canvas = overlayRef.current
    if (!enabled) {
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
      return
    }
    if (paintingRef.current) return
    maskRef.current = mask
    redrawOverlay()
  }, [enabled, mask, redrawOverlay, overlayRef])

  const paintAt = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current
      if (!el) return
      const coords = previewToImageCoords(clientX, clientY, el, imageW, imageH)
      if (!coords) return
      paintLineArtMask(maskRef.current, coords.x, coords.y, brushRadiusPx, tool, 1)
      scheduleOverlayRedraw()
    },
    [brushRadiusPx, containerRef, imageH, imageW, scheduleOverlayRedraw, tool],
  )

  useEffect(() => {
    if (!enabled) return

    const onMove = (e: PointerEvent) => {
      if (!paintingRef.current) return
      paintAt(e.clientX, e.clientY)
    }
    const onUp = () => {
      if (!paintingRef.current) return
      paintingRef.current = false
      onStrokeEndRef.current(cloneLineArtMask(maskRef.current))
    }

    globalThis.addEventListener('pointermove', onMove)
    globalThis.addEventListener('pointerup', onUp)
    globalThis.addEventListener('pointercancel', onUp)
    return () => {
      globalThis.removeEventListener('pointermove', onMove)
      globalThis.removeEventListener('pointerup', onUp)
      globalThis.removeEventListener('pointercancel', onUp)
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [enabled, paintAt])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      paintingRef.current = true
      containerRef.current?.setPointerCapture(e.pointerId)
      paintAt(e.clientX, e.clientY)
    },
    [containerRef, enabled, paintAt],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (enabled) onCursorMove?.(e.clientX, e.clientY)
    },
    [enabled, onCursorMove],
  )

  const onPointerLeave = useCallback(() => {
    onCursorLeave?.()
  }, [onCursorLeave])

  return { onPointerDown, onPointerMove, onPointerLeave }
}

type MaskToolbarProps = {
  tool: LineArtMaskTool
  onToolChange: (tool: LineArtMaskTool) => void
  brushRadiusMm: number
  onBrushRadiusChange: (radius: number) => void
  suppressStrength: number
  onSuppressStrengthChange: (v: number) => void
  boostStrength: number
  onBoostStrengthChange: (v: number) => void
  paintMode: boolean
  onPaintModeChange: (on: boolean) => void
  hasMask: boolean
  onClear: () => void
}

export function LineArtMaskToolbar({
  tool,
  onToolChange,
  brushRadiusMm,
  onBrushRadiusChange,
  suppressStrength,
  onSuppressStrengthChange,
  boostStrength,
  onBoostStrengthChange,
  paintMode,
  onPaintModeChange,
  hasMask,
  onClear,
}: MaskToolbarProps) {
  return (
    <div className="line-art-mask-toolbar">
      <div className="line-art-mask-toolbar-row">
        <button
          type="button"
          className={`line-art-mask-mode${paintMode ? ' active' : ''}`}
          onClick={() => onPaintModeChange(!paintMode)}
        >
          {paintMode ? 'Done highlighting' : 'Highlight mask'}
        </button>
        <span className="line-art-mask-toolbar-sep" aria-hidden />
        <button
          type="button"
          className={`line-art-mask-tool suppress${tool === 'suppress' ? ' active' : ''}`}
          disabled={!paintMode}
          title="Highlight areas to remove lines"
          onClick={() => onToolChange('suppress')}
        >
          Suppress
        </button>
        <button
          type="button"
          className={`line-art-mask-tool boost${tool === 'boost' ? ' active' : ''}`}
          disabled={!paintMode}
          title="Highlight areas to keep more detail"
          onClick={() => onToolChange('boost')}
        >
          Boost
        </button>
        <button
          type="button"
          className={`line-art-mask-tool erase${tool === 'erase' ? ' active' : ''}`}
          disabled={!paintMode}
          title="Erase highlights"
          onClick={() => onToolChange('erase')}
        >
          Eraser
        </button>
        <button type="button" className="line-art-mask-clear" disabled={!hasMask} onClick={onClear}>
          Clear
        </button>
      </div>
      <div className="line-art-mask-sliders">
        <label className="slider-label line-art-mask-brush-size">
          Brush size
          <div className="range-slider-row">
            <input
              type="range"
              min={1}
              max={40}
              step={0.5}
              value={brushRadiusMm}
              disabled={!paintMode}
              onChange={(e) => onBrushRadiusChange(Number.parseFloat(e.target.value))}
            />
            <span className="range-slider-value">{brushRadiusMm.toFixed(1)} mm</span>
          </div>
        </label>
        <label className="slider-label">
          Suppress strength
          <div className="range-slider-row">
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(suppressStrength * 100)}
              disabled={!paintMode}
              onChange={(e) => onSuppressStrengthChange(Number.parseInt(e.target.value, 10) / 100)}
            />
            <span className="range-slider-value">{Math.round(suppressStrength * 100)}%</span>
          </div>
        </label>
        <label className="slider-label">
          Boost strength
          <div className="range-slider-row">
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(boostStrength * 100)}
              disabled={!paintMode}
              onChange={(e) => onBoostStrengthChange(Number.parseInt(e.target.value, 10) / 100)}
            />
            <span className="range-slider-value">{Math.round(boostStrength * 100)}%</span>
          </div>
        </label>
      </div>
      <p className="png-import-grid-hint">
        Strength affects how strongly highlighted areas change the plot. Ctrl+Z undo · Ctrl+Shift+Z redo
      </p>
    </div>
  )
}

export function initLineArtMask(width: number, height: number): LineArtMaskData {
  return createEmptyLineArtMask(width, height)
}

export { lineArtMaskIsEmpty }
