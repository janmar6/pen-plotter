import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { distance, formatMmNumber, parseMmInput, setLineLength } from '@/core/geometry'
import type { Line } from '@/core/scene-model'
import { updateObjectLive, commitGesture } from '@/store/editor-store'
import { mmToScreen } from './canvas-utils'
import { DimensionInput } from './DimensionInput'

type Props = {
  line: Line
  zoom: number
  pan: { x: number; y: number }
  containerRect: DOMRect
}

export function InlineLineDimension({ line, zoom, pan, containerRect }: Props) {
  const [value, setValue] = useState(formatMmNumber(distance(line.start, line.end)))

  useEffect(() => {
    setValue(formatMmNumber(distance(line.start, line.end)))
  }, [line.start.x, line.start.y, line.end.x, line.end.y])

  const anchor = {
    x: (line.start.x + line.end.x) / 2,
    y: (line.start.y + line.end.y) / 2 - 5,
  }
  const screen = mmToScreen(anchor.x, anchor.y, containerRect, pan, zoom)

  const commit = () => {
    const parsed = parseMmInput(value)
    if (parsed !== null) {
      updateObjectLive(line.id, { end: setLineLength(line.start, line.end, parsed) })
      commitGesture()
    }
  }

  return createPortal(
    <div
      className="dimension-overlay dimension-overlay--shape"
      style={{ left: screen.left, top: screen.top, '--dock-top': `${containerRect.top + 8}px`, '--dock-left': `${containerRect.left + 8 + 0}px` } as CSSProperties}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <DimensionInput
        value={value}
        onChange={setValue}
        onSubmit={commit}
        onCancel={() => {}}
      />
    </div>,
    document.body,
  )
}
