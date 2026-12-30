import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { formatMmNumber, parseMmInput } from '@/core/geometry'
import type { Circle } from '@/core/scene-model'
import { updateObjectLive, commitGesture } from '@/store/editor-store'
import { mmToScreen } from './canvas-utils'
import { DimensionInput } from './DimensionInput'

type Props = {
  circle: Circle
  zoom: number
  pan: { x: number; y: number }
  containerRect: DOMRect
}

export function InlineCircleDimension({ circle, zoom, pan, containerRect }: Props) {
  const [value, setValue] = useState(formatMmNumber(circle.radius * 2))

  useEffect(() => {
    setValue(formatMmNumber(circle.radius * 2))
  }, [circle.radius])

  const anchor = {
    x: circle.center.x,
    y: circle.center.y - circle.radius - 5,
  }
  const screen = mmToScreen(anchor.x, anchor.y, containerRect, pan, zoom)

  const commit = () => {
    const parsed = parseMmInput(value)
    if (parsed !== null) {
      updateObjectLive(circle.id, { radius: parsed / 2 })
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
        label="⌀"
      />
    </div>,
    document.body,
  )
}
