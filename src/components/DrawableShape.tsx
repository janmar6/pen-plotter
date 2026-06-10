import { forwardRef } from 'react'
import { Circle, Group, Line as KonvaLine, Rect } from 'react-konva'
import type Konva from 'konva'
import { getShapeFillPaths, rectangleLocalFillPaths } from '@/core/fill-patterns'
import { getObjectBounds } from '@/core/geometry'
import type { Drawable, Point } from '@/core/scene-model'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'

type Props = {
  object: Drawable
  selected: boolean
  interactive: boolean
  draggable: boolean
  isTransforming: boolean
  onSelect: (id: string, additive: boolean) => void
  onTextEdit: (id: string, position: Point, content: string, fontSize: number) => void
  onFocusCanvas: () => void
  onDragStart: () => void
  onDragMove: (id: string) => void
  onDragEnd: () => void
}

export const DrawableShape = forwardRef<Konva.Group, Props>(function DrawableShape(
  { object, selected, interactive, draggable, isTransforming, onSelect, onTextEdit, onFocusCanvas, onDragStart, onDragMove, onDragEnd },
  ref,
) {
  const strokeColor = selected ? '#2563eb' : '#1a1a1a'

  const groupProps = {
    ref,
    draggable: interactive && draggable,
    listening: interactive,
    onMouseDown: interactive
      ? (e: Konva.KonvaEventObject<MouseEvent>) => {
          e.cancelBubble = true
          onFocusCanvas()
        }
      : undefined,
    onClick: interactive
      ? (e: Konva.KonvaEventObject<MouseEvent>) => {
          e.cancelBubble = true
          onSelect(object.id, e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey)
        }
      : undefined,
    onTap: interactive
      ? (e: Konva.KonvaEventObject<TouchEvent>) => {
          e.cancelBubble = true
          onSelect(object.id, false)
        }
      : undefined,
    onDragStart: interactive
      ? (e: Konva.KonvaEventObject<DragEvent>) => {
          e.cancelBubble = true
          onDragStart()
        }
      : undefined,
    onDragMove: interactive ? () => onDragMove(object.id) : undefined,
    onDragEnd: interactive ? () => onDragEnd() : undefined,
  }

  const lineProps = {
    stroke: strokeColor,
    strokeWidth: PEN_VISUAL_WIDTH,
    hitStrokeWidth: interactive ? 8 : 0,
    listening: interactive,
  }

  const worldFillPaths = 'fill' in object && object.fill ? getShapeFillPaths(object) : []

  switch (object.type) {
    case 'line':
      return (
        <Group {...groupProps}>
          <KonvaLine
            {...lineProps}
            points={[object.start.x, object.start.y, object.end.x, object.end.y]}
            lineCap="round"
          />
        </Group>
      )

    case 'polyline':
      return (
        <Group {...groupProps}>
          <KonvaLine
            {...lineProps}
            points={object.points.flatMap((p) => [p.x, p.y])}
            lineCap="round"
            lineJoin="round"
          />
        </Group>
      )

    case 'circle':
      return (
        <Group {...groupProps}>
          {worldFillPaths.map((path, i) => (
            <KonvaLine
              key={`fill-${i}`}
              points={path.flatMap((p) => [p.x, p.y])}
              {...lineProps}
              listening={false}
              lineCap="round"
              lineJoin="round"
            />
          ))}
          <Circle
            {...lineProps}
            x={object.center.x}
            y={object.center.y}
            radius={object.radius}
            fillEnabled={false}
          />
        </Group>
      )

    case 'rectangle': {
      const cx = object.x + object.width / 2
      const cy = object.y + object.height / 2
      const w = Math.abs(object.width)
      const h = Math.abs(object.height)
      const fillPaths = rectangleLocalFillPaths(object, worldFillPaths)
      return (
        <Group
          {...groupProps}
          {...(isTransforming ? {} : { x: cx, y: cy, rotation: object.rotation })}
        >
          {fillPaths.map((path, i) => (
            <KonvaLine
              key={`fill-${i}`}
              points={path.flatMap((p) => [p.x, p.y])}
              {...lineProps}
              listening={false}
              lineCap="round"
              lineJoin="round"
            />
          ))}
          <Rect
            {...lineProps}
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fillEnabled={false}
          />
        </Group>
      )
    }

    case 'polygon': {
      const closed = [...object.points, object.points[0]]
      return (
        <Group {...groupProps}>
          {worldFillPaths.map((path, i) => (
            <KonvaLine
              key={`fill-${i}`}
              points={path.flatMap((p) => [p.x, p.y])}
              {...lineProps}
              listening={false}
              lineCap="round"
              lineJoin="round"
            />
          ))}
          <KonvaLine
            {...lineProps}
            points={closed.flatMap((p) => [p.x, p.y])}
            lineCap="round"
            lineJoin="round"
            closed
          />
        </Group>
      )
    }

    case 'text': {
      const bounds = getObjectBounds(object)
      const w = bounds ? bounds.maxX - bounds.minX : 10
      const h = bounds ? bounds.maxY - bounds.minY : 10
      return (
        <Group
          {...groupProps}
          {...(isTransforming ? {} : { x: object.position.x, y: object.position.y })}
          onDblClick={
            interactive
              ? (e: Konva.KonvaEventObject<MouseEvent>) => {
                  e.cancelBubble = true
                  onTextEdit(object.id, object.position, object.content, object.fontSize)
                }
              : undefined
          }
        >
          <Rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill="rgba(0,0,0,0.001)"
            listening={interactive}
          />
          {object.paths.map((path, i) => (
            <KonvaLine
              key={i}
              points={path.flatMap((p) => [p.x, p.y])}
              stroke={strokeColor}
              strokeWidth={PEN_VISUAL_WIDTH}
              lineCap="round"
              lineJoin="round"
              listening={false}
            />
          ))}
        </Group>
      )
    }
  }
})
