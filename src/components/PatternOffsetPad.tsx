import { useCallback, useRef, useState } from 'react'
import { beginGesture, endGesture, setPatternOffsetLive } from '@/store/editor-store'

type Props = {
  offsetX: number
  offsetY: number
  /** Total draggable range per axis (mm) — typically 2× pattern spacing. */
  rangeMm: number
}

const PAD_SIZE_PX = 120

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function offsetFromPadPoint(padX: number, padY: number, halfRange: number) {
  const nx = (padX - PAD_SIZE_PX / 2) / (PAD_SIZE_PX / 2)
  const ny = (padY - PAD_SIZE_PX / 2) / (PAD_SIZE_PX / 2)
  return {
    offsetX: clamp(nx * halfRange, -halfRange, halfRange),
    offsetY: clamp(ny * halfRange, -halfRange, halfRange),
  }
}

function padPointFromOffset(offsetX: number, offsetY: number, halfRange: number) {
  if (halfRange <= 0) return { x: PAD_SIZE_PX / 2, y: PAD_SIZE_PX / 2 }
  return {
    x: PAD_SIZE_PX / 2 + (offsetX / halfRange) * (PAD_SIZE_PX / 2),
    y: PAD_SIZE_PX / 2 + (offsetY / halfRange) * (PAD_SIZE_PX / 2),
  }
}

export function PatternOffsetPad({ offsetX, offsetY, rangeMm }: Props) {
  const [open, setOpen] = useState(false)
  const padRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const halfRange = rangeMm / 2
  const handle = padPointFromOffset(offsetX, offsetY, halfRange)
  const hasOffset = Math.abs(offsetX) > 0.05 || Math.abs(offsetY) > 0.05
  const toggleLabel = hasOffset
    ? `Pattern offset ${offsetX.toFixed(1)}, ${offsetY.toFixed(1)} mm`
    : 'Pattern offset'

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current
      if (!pad) return
      const rect = pad.getBoundingClientRect()
      const padX = clamp(clientX - rect.left, 0, PAD_SIZE_PX)
      const padY = clamp(clientY - rect.top, 0, PAD_SIZE_PX)
      const next = offsetFromPadPoint(padX, padY, halfRange)
      setPatternOffsetLive(next.offsetX, next.offsetY)
    },
    [halfRange],
  )

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    dragging.current = true
    padRef.current?.setPointerCapture(e.pointerId)
    beginGesture()
    updateFromClient(e.clientX, e.clientY)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return
    updateFromClient(e.clientX, e.clientY)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragging.current) return
    dragging.current = false
    padRef.current?.releasePointerCapture(e.pointerId)
    updateFromClient(e.clientX, e.clientY)
    endGesture()
  }

  return (
    <div className="pattern-offset">
      <button
        type="button"
        className="action-btn pattern-offset-toggle"
        onClick={() => setOpen((v) => !v)}
      >
        {toggleLabel}
      </button>
      {open && (
        <div
          ref={padRef}
          className="pattern-offset-pad"
          style={{ width: PAD_SIZE_PX, height: PAD_SIZE_PX }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="pattern-offset-crosshair-h" />
          <div className="pattern-offset-crosshair-v" />
          <div
            className="pattern-offset-handle"
            style={{ left: handle.x, top: handle.y }}
          />
        </div>
      )}
    </div>
  )
}
