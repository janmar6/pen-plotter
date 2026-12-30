import { useRef } from 'react'
import { Rect } from 'react-konva'
import type Konva from 'konva'
import { fromTextFrame, textFrame, toTextFrame } from '@/core/geometry'
import type { TextObject } from '@/core/scene-model'
import { useColorScheme } from '@/hooks/useColorScheme'
import { beginGesture, dragTextWidth, endGesture } from '@/store/editor-store'

const HANDLE_WIDTH_PX = 8
const HANDLE_HEIGHT_PX = 20
const MIN_TOUCH_WIDTH_PX = 110

type Props = {
  text: TextObject
  /** Screen pixels per page mm, to keep the handles the same size at any zoom. */
  pxPerMm: number
  snapMm: number | null
  isCoarse: boolean
}

/** Handles on the sides of a text box: dragging one changes where the text wraps. */
export function TextWrapHandles({ text, pxPerMm, snapMm, isCoarse }: Props) {
  const { canvasTheme } = useColorScheme()
  const original = useRef<TextObject | null>(null)
  const frame = textFrame(text)
  const middle = frame.top + frame.height / 2

  const setCursor = (e: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container()
    if (container) container.style.cursor = cursor
  }

  const handle = (side: 'left' | 'right') => {
    const at = fromTextFrame(
      { x: side === 'left' ? frame.left : frame.left + frame.width, y: middle },
      frame.rotation,
    )
    return (
      <Rect
        key={side}
        name={`text-wrap-${side}`}
        x={at.x}
        y={at.y}
        rotation={frame.rotation}
        width={HANDLE_WIDTH_PX / pxPerMm}
        height={HANDLE_HEIGHT_PX / pxPerMm}
        offsetX={HANDLE_WIDTH_PX / pxPerMm / 2}
        offsetY={HANDLE_HEIGHT_PX / pxPerMm / 2}
        hitStrokeWidth={(isCoarse ? 30 : 10) / pxPerMm}
        fill={canvasTheme.accent}
        stroke={canvasTheme.ink}
        strokeWidth={1 / pxPerMm}
        draggable
        onMouseEnter={(e) => setCursor(e, 'ew-resize')}
        onMouseLeave={(e) => setCursor(e, '')}
        onMouseDown={(e) => {
          e.cancelBubble = true
        }}
        onDragStart={(e) => {
          e.cancelBubble = true
          original.current = text
          beginGesture()
        }}
        onDragMove={(e) => {
          e.cancelBubble = true
          const start = original.current
          if (!start) return
          const box = textFrame(start)
          const pointer = toTextFrame(e.target.position(), box.rotation)
          const edge = snapMm && !box.rotation ? Math.round(pointer.x / snapMm) * snapMm : pointer.x
          const width = side === 'right' ? edge - box.left : box.left + box.width - edge
          // Room for at least about one letter.
          const wrapWidth = Math.max(width, start.fontSize * 0.8)
          const x = side === 'right' ? box.left + wrapWidth : box.left + box.width - wrapWidth
          e.target.position(fromTextFrame({ x, y: box.top + box.height / 2 }, box.rotation))
          dragTextWidth(start, wrapWidth, side)
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true
          original.current = null
          endGesture()
          // The text grew or shrank below, so the middle has moved.
          e.target.position(at)
        }}
      />
    )
  }

  // On a short text they would leave no room to drag the text itself.
  if (isCoarse && frame.width * pxPerMm < MIN_TOUCH_WIDTH_PX) return null

  return (
    <>
      {handle('left')}
      {handle('right')}
    </>
  )
}
