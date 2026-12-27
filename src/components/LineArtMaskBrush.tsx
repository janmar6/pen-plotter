import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import {
  cloneLineArtMask,
  paintLineArtMask,
  renderLineArtMaskOverlay,
  type LineArtMaskData,
  type LineArtMaskTool,
} from '@/core/line-art-mask'

type MaskPaintingOptions = {
  /** Element covering exactly the image area, at whatever zoom. */
  surfaceRef: RefObject<HTMLElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  mask: LineArtMaskData | null
  /** Null while not painting. */
  tool: LineArtMaskTool | null
  /** Brush radius as a fraction of the image width. */
  brushRadius: number
  showSuppress: boolean
  showBoost: boolean
  onStrokeEnd: (mask: LineArtMaskData) => void
}

/** Paints straight onto the overlay canvas; React only hears about finished strokes. */
export function useLineArtMaskPainting({
  surfaceRef,
  overlayRef,
  mask,
  tool,
  brushRadius,
  showSuppress,
  showBoost,
  onStrokeEnd,
}: MaskPaintingOptions): (e: ReactPointerEvent) => void {
  const workingRef = useRef<LineArtMaskData | null>(null)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  const frameRef = useRef<number | null>(null)
  const onStrokeEndRef = useRef(onStrokeEnd)
  onStrokeEndRef.current = onStrokeEnd

  const draw = useCallback(() => {
    const ctx = overlayRef.current?.getContext('2d')
    if (!ctx || !workingRef.current) return
    renderLineArtMaskOverlay(ctx, workingRef.current, { suppress: showSuppress, boost: showBoost })
  }, [overlayRef, showBoost, showSuppress])

  useEffect(() => {
    if (!mask || !tool || lastPointRef.current) return
    workingRef.current = cloneLineArtMask(mask)
    draw()
  }, [draw, mask, tool])

  const paintTo = useCallback(
    (clientX: number, clientY: number) => {
      const rect = surfaceRef.current?.getBoundingClientRect()
      const working = workingRef.current
      if (!rect || rect.width === 0 || !working || !tool) return
      const point = {
        x: ((clientX - rect.left) / rect.width) * working.width,
        y: ((clientY - rect.top) / rect.height) * working.height,
      }
      paintLineArtMask(
        working,
        lastPointRef.current ?? point,
        point,
        brushRadius * working.width,
        tool,
      )
      lastPointRef.current = point
      frameRef.current ??= requestAnimationFrame(() => {
        frameRef.current = null
        draw()
      })
    },
    [brushRadius, draw, surfaceRef, tool],
  )

  useEffect(() => {
    if (!tool) return
    const onMove = (e: PointerEvent) => {
      if (lastPointRef.current) paintTo(e.clientX, e.clientY)
    }
    const onUp = () => {
      if (!lastPointRef.current || !workingRef.current) return
      lastPointRef.current = null
      onStrokeEndRef.current(cloneLineArtMask(workingRef.current))
    }
    globalThis.addEventListener('pointermove', onMove)
    globalThis.addEventListener('pointerup', onUp)
    globalThis.addEventListener('pointercancel', onUp)
    return () => {
      globalThis.removeEventListener('pointermove', onMove)
      globalThis.removeEventListener('pointerup', onUp)
      globalThis.removeEventListener('pointercancel', onUp)
    }
  }, [paintTo, tool])

  return useCallback(
    (e: ReactPointerEvent) => {
      if (!tool || e.button !== 0) return
      e.preventDefault()
      paintTo(e.clientX, e.clientY)
    },
    [paintTo, tool],
  )
}
