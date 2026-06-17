import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatScrubTime } from '@/core/plot-timing'
import type { PlotPreviewLayer } from '@/core/plot-preview'
import { usePlotPlayback } from '@/hooks/usePlotPlayback'

function shortBlockLabel(layer: PlotPreviewLayer): string {
  const parts = layer.label.split(' · ')
  if (parts.length >= 2) {
    const role = parts[parts.length - 1]
    if (role.length <= 10) return role
    return role.slice(0, 9) + '…'
  }
  const base = parts[0]
  if (base.length <= 10) return base
  return base.slice(0, 9) + '…'
}

export function PlotTimeline() {
  const { preview, scrubTimeSec, setScrubTimeSec, activeLayerId, selectLayer } = usePlotPlayback()
  const trackRef = useRef<HTMLDivElement>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  const dragging = useRef(false)

  useLayoutEffect(() => {
    const el = trackRef.current
    if (!el) return
    const update = () => setTrackWidth(el.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [preview.layers.length])

  const playheadPct = useMemo(() => {
    if (preview.totalDurationSec <= 0) return 0
    return (scrubTimeSec / preview.totalDurationSec) * 100
  }, [scrubTimeSec, preview.totalDurationSec])

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect || preview.totalDurationSec <= 0) return
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
      setScrubTimeSec(ratio * preview.totalDurationSec)
    },
    [preview.totalDurationSec, setScrubTimeSec],
  )

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.plot-timeline-block')) return
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    seekFromClientX(e.clientX)
  }

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    seekFromClientX(e.clientX)
  }

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = false
    e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const startPlayheadDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    dragging.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const movePlayheadDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return
    seekFromClientX(e.clientX)
  }

  const endPlayheadDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragging.current = false
    e.currentTarget.releasePointerCapture(e.pointerId)
  }

  if (preview.layers.length === 0 || preview.totalDurationSec <= 0) return null

  return (
    <div className="plot-timeline">
      <div
        ref={trackRef}
        className="plot-timeline-track"
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
      >
        {preview.layers.map((layer) => {
          const widthPct = (layer.durationSec / preview.totalDurationSec) * 100
          const blockPx = (widthPct / 100) * trackWidth
          const showLabel = blockPx >= 36
          const isActive = activeLayerId === layer.id
          const isPast = scrubTimeSec >= layer.endSec - 0.001

          return (
            <button
              key={layer.id}
              type="button"
              className={`plot-timeline-block ${isActive ? 'active' : ''} ${isPast ? 'past' : 'future'}`}
              style={{ width: `${widthPct}%`, flex: '0 0 auto' }}
              title={layer.label}
              onClick={(e) => {
                e.stopPropagation()
                selectLayer(layer)
              }}
            >
              {showLabel && (
                <span className="plot-timeline-block-label">{shortBlockLabel(layer)}</span>
              )}
            </button>
          )
        })}
        <button
          type="button"
          className="plot-timeline-playhead"
          style={{ left: `${playheadPct}%` }}
          aria-label={`Plot time ${formatScrubTime(scrubTimeSec)}`}
          onPointerDown={startPlayheadDrag}
          onPointerMove={movePlayheadDrag}
          onPointerUp={endPlayheadDrag}
          onPointerCancel={endPlayheadDrag}
        >
          <span className="plot-timeline-playhead-time">{formatScrubTime(scrubTimeSec)}</span>
          <span className="plot-timeline-playhead-arrow" aria-hidden />
        </button>
      </div>
    </div>
  )
}
