import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { formatMmNumber, parseMmInput } from '@/core/geometry'
import type { Rectangle } from '@/core/scene-model'
import { updateObjectLive, commitGesture } from '@/store/editor-store'
import { mmToScreen } from './canvas-utils'
import { DimensionInput } from './DimensionInput'

type Props = {
  rectangle: Rectangle
  zoom: number
  pan: { x: number; y: number }
  containerRect: DOMRect
}

export function InlineRectangleDimension({ rectangle, zoom, pan, containerRect }: Props) {
  const w = Math.abs(rectangle.width)
  const h = Math.abs(rectangle.height)
  const [width, setWidth] = useState(formatMmNumber(w))
  const [height, setHeight] = useState(formatMmNumber(h))

  useEffect(() => {
    setWidth(formatMmNumber(Math.abs(rectangle.width)))
    setHeight(formatMmNumber(Math.abs(rectangle.height)))
  }, [rectangle.x, rectangle.y, rectangle.width, rectangle.height, rectangle.rotation])

  const cx = rectangle.x + w / 2
  const cy = rectangle.y + h / 2
  const rad = (rectangle.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)

  const widthAnchor = {
    x: cx + sin * (h / 2 + 5),
    y: cy - cos * (h / 2 + 5),
  }
  const heightAnchor = {
    x: cx - cos * (w / 2 + 8),
    y: cy - sin * (w / 2 + 8),
  }

  const widthScreen = mmToScreen(widthAnchor.x, widthAnchor.y, containerRect, pan, zoom)
  const heightScreen = mmToScreen(heightAnchor.x, heightAnchor.y, containerRect, pan, zoom)

  const commitWidth = () => {
    const parsed = parseMmInput(width)
    if (parsed !== null && parsed > 0) {
      updateObjectLive(rectangle.id, {
        x: cx - parsed / 2,
        width: parsed,
      })
      commitGesture()
    }
  }

  const commitHeight = () => {
    const parsed = parseMmInput(height)
    if (parsed !== null && parsed > 0) {
      updateObjectLive(rectangle.id, {
        y: cy - parsed / 2,
        height: parsed,
      })
      commitGesture()
    }
  }

  return createPortal(
    <>
      <div
        className="dimension-overlay dimension-overlay--shape"
        style={{ left: widthScreen.left, top: widthScreen.top, '--dock-top': `${containerRect.top + 8}px`, '--dock-left': `${containerRect.left + 8 + 0}px` } as CSSProperties}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <DimensionInput
          value={width}
          onChange={setWidth}
          onSubmit={commitWidth}
          onCancel={() => {}}
          label="W"
        />
      </div>
      <div
        className="dimension-overlay dimension-overlay--shape"
        style={{ left: heightScreen.left, top: heightScreen.top, '--dock-top': `${containerRect.top + 8}px`, '--dock-left': `${containerRect.left + 8 + 122}px` } as CSSProperties}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <DimensionInput
          value={height}
          onChange={setHeight}
          onSubmit={commitHeight}
          onCancel={() => {}}
          label="H"
        />
      </div>
    </>,
    document.body,
  )
}
