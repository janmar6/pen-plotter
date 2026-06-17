import { Circle as KonvaCircle, Text } from 'react-konva'
import type Konva from 'konva'
import { distance, formatMm, snapLineEnd } from '@/core/geometry'
import type { Drawable, Point } from '@/core/scene-model'
import { beginGesture, endGesture, updateObjectLive } from '@/store/editor-store'
import { useColorScheme } from '@/hooks/useColorScheme'

const HANDLE_RADIUS = 1.2

type Props = {
  object: Drawable
  ctrlHeld: boolean
}

function EndpointHandle({
  x,
  y,
  canvasTheme,
  onDrag,
  onDragEnd,
}: {
  x: number
  y: number
  canvasTheme: { accent: string; ink: string }
  onDrag: (pos: Point, node: Konva.Circle) => void
  onDragEnd?: () => void
}) {
  return (
    <KonvaCircle
      x={x}
      y={y}
      radius={HANDLE_RADIUS}
      fill={canvasTheme.accent}
      stroke={canvasTheme.ink}
      strokeWidth={0.3}
      draggable
      onMouseDown={(e) => { e.cancelBubble = true }}
      onDragStart={() => beginGesture()}
      onDragMove={(e) => {
        const node = e.target as Konva.Circle
        onDrag({ x: node.x(), y: node.y() }, node)
      }}
      onDragEnd={() => {
        endGesture()
        onDragEnd?.()
      }}
    />
  )
}

export function ShapeHandles({ object, ctrlHeld }: Props) {
  const { canvasTheme } = useColorScheme()

  if (object.type === 'line') {
    const len = distance(object.start, object.end)
    const midX = (object.start.x + object.end.x) / 2
    const midY = (object.start.y + object.end.y) / 2

    return (
      <>
        <Text
          x={midX}
          y={midY - 4}
          text={formatMm(len)}
          fontSize={3}
          fill={canvasTheme.accent}
          offsetX={formatMm(len).length * 0.75}
          listening={false}
        />
        <EndpointHandle
          canvasTheme={canvasTheme}
          x={object.start.x}
          y={object.start.y}
          onDrag={(pos, node) => {
            const start = snapLineEnd(object.end, pos, ctrlHeld)
            updateObjectLive(object.id, { start })
            node.position({ x: start.x, y: start.y })
          }}
        />
        <EndpointHandle
          canvasTheme={canvasTheme}
          x={object.end.x}
          y={object.end.y}
          onDrag={(pos, node) => {
            const end = snapLineEnd(object.start, pos, ctrlHeld)
            updateObjectLive(object.id, { end })
            node.position({ x: end.x, y: end.y })
          }}
        />
      </>
    )
  }

  if (object.type === 'circle') {
    const diameter = object.radius * 2
    return (
      <>
        <Text
          x={object.center.x}
          y={object.center.y - object.radius - 4}
          text={`⌀ ${formatMm(diameter)}`}
          fontSize={3}
          fill={canvasTheme.accent}
          offsetX={formatMm(diameter).length * 0.85}
          listening={false}
        />
        <EndpointHandle
        canvasTheme={canvasTheme}
        x={object.center.x + object.radius}
        y={object.center.y}
        onDrag={(_pos, node) => {
          const radius = Math.max(node.x() - object.center.x, 0.1)
          updateObjectLive(object.id, { radius })
          node.position({ x: object.center.x + radius, y: object.center.y })
        }}
      />
      </>
    )
  }

  return null
}
