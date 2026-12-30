import { forwardRef } from 'react'
import { Circle, Group, Line as KonvaLine, Rect } from 'react-konva'
import type Konva from 'konva'
import { type FillPath, getShapeFillPaths, rectangleLocalFillPaths } from '@/core/fill-patterns'
import { getShapeNodePosition, textFrame, textLocalPaths } from '@/core/geometry'
import { expandPixelGrid } from '@/core/pixel-art'
import type { Drawable, LineArt, PixelGrid, Point } from '@/core/scene-model'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'
import { useColorScheme } from '@/hooks/useColorScheme'
import { useCoarsePointer } from '@/hooks/useMedia'

type Props = {
  object: Drawable
  selected: boolean
  interactive: boolean
  draggable: boolean
  isTransforming: boolean
  onSelect: (id: string, additive: boolean) => void
  onTextEdit: (id: string, position: Point, content: string, fontSize: number) => void
  onPixelGridEdit?: (grid: PixelGrid) => void
  onLineArtEdit?: (art: LineArt) => void
  onFocusCanvas: () => void
  onDragStart: () => void
  onDragMove: (id: string) => void
  onDragEnd: () => void
}

/** Runs on a double click and on a double tap. */
const onDouble = (handler: ((e: Konva.KonvaEventObject<Event>) => void) | undefined) => ({
  onDblClick: handler,
  onDblTap: handler,
})

export const DrawableShape = forwardRef<Konva.Group, Props>(function DrawableShape(
  { object, selected, interactive, draggable, isTransforming, onSelect, onTextEdit, onPixelGridEdit, onLineArtEdit, onFocusCanvas, onDragStart, onDragMove, onDragEnd },
  ref,
) {
  const { canvasTheme } = useColorScheme()
  const isCoarse = useCoarsePointer()
  const strokeColor = selected ? canvasTheme.accent : canvasTheme.ink
  const hideOutline = 'fill' in object && object.fill?.hideOutline === true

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
    // A line is hard to hit with a finger.
    hitStrokeWidth: interactive ? (isCoarse ? 12 : 8) : 0,
    listening: interactive,
  }

  const worldFillPaths: FillPath[] =
    'fill' in object && object.fill ? getShapeFillPaths(object) : []

  const renderFillPaths = (paths: FillPath[], keyPrefix: string) =>
    paths.map((path, i) =>
      path.dot ? (
        <Circle
          key={`${keyPrefix}-dot-${i}`}
          x={path.points[0].x}
          y={path.points[0].y}
          radius={0.35}
          fill={strokeColor}
          strokeEnabled={false}
          listening={false}
        />
      ) : (
        <KonvaLine
          key={`${keyPrefix}-fill-${i}`}
          points={path.points.flatMap((p) => [p.x, p.y])}
          {...lineProps}
          listening={false}
          lineCap="round"
          lineJoin="round"
          closed={path.closed}
        />
      ),
    )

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
          {renderFillPaths(worldFillPaths, 'c')}
          {hideOutline ? (
            <Circle
              x={object.center.x}
              y={object.center.y}
              radius={object.radius}
              strokeEnabled={false}
              fill="rgba(0,0,0,0.001)"
              listening={interactive}
            />
          ) : (
            <Circle
              {...lineProps}
              x={object.center.x}
              y={object.center.y}
              radius={object.radius}
              fillEnabled={false}
            />
          )}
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
          {renderFillPaths(fillPaths, 'r')}
          {hideOutline ? (
            <Rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              strokeEnabled={false}
              fill="rgba(0,0,0,0.001)"
              listening={interactive}
            />
          ) : (
            <Rect
              {...lineProps}
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fillEnabled={false}
            />
          )}
        </Group>
      )
    }

    case 'polygon': {
      const closed = [...object.points, object.points[0]]
      return (
        <Group {...groupProps}>
          {renderFillPaths(worldFillPaths, 'p')}
          {hideOutline ? (
            <KonvaLine
              points={closed.flatMap((p) => [p.x, p.y])}
              strokeEnabled={false}
              fill="rgba(0,0,0,0.001)"
              closed
              listening={interactive}
            />
          ) : (
            <KonvaLine
              {...lineProps}
              points={closed.flatMap((p) => [p.x, p.y])}
              lineCap="round"
              lineJoin="round"
              closed
            />
          )}
        </Group>
      )
    }

    case 'pixelGrid': {
      const primitives = expandPixelGrid(object)
      return (
        <Group
          {...groupProps}
          {...onDouble(
            interactive && object.source && onPixelGridEdit
              ? (e: Konva.KonvaEventObject<Event>) => {
                  e.cancelBubble = true
                  onPixelGridEdit(object)
                }
              : undefined,
          )}
        >
          {primitives.map((prim, i) => {
            switch (prim.type) {
              case 'circle':
                return (
                  <Circle
                    key={`pg-c-${i}`}
                    {...lineProps}
                    x={prim.center.x}
                    y={prim.center.y}
                    radius={prim.radius}
                    fillEnabled={false}
                    listening={false}
                  />
                )
              case 'dot':
                return (
                  <Circle
                    key={`pg-d-${i}`}
                    x={prim.center.x}
                    y={prim.center.y}
                    radius={0.35}
                    fill={strokeColor}
                    strokeEnabled={false}
                    listening={false}
                  />
                )
              case 'path':
                return (
                  <KonvaLine
                    key={`pg-p-${i}`}
                    {...lineProps}
                    points={prim.points.flatMap((p) => [p.x, p.y])}
                    lineCap="round"
                    lineJoin="round"
                    listening={false}
                  />
                )
              case 'segment':
                return (
                  <KonvaLine
                    key={`pg-s-${i}`}
                    {...lineProps}
                    points={[prim.a.x, prim.a.y, prim.b.x, prim.b.y]}
                    lineCap="round"
                    listening={false}
                  />
                )
              case 'rect':
                return (
                  <Rect
                    key={`pg-r-${i}`}
                    {...lineProps}
                    x={prim.x}
                    y={prim.y}
                    width={prim.width}
                    height={prim.height}
                    fillEnabled={false}
                    listening={false}
                  />
                )
            }
          })}
          <Rect
            x={object.x + (object.cols * object.cellWidthMm) / 2}
            y={object.y + (object.rows * object.cellHeightMm) / 2}
            offsetX={(object.cols * object.cellWidthMm) / 2}
            offsetY={(object.rows * object.cellHeightMm) / 2}
            rotation={object.turnedDeg ?? 0}
            width={object.cols * object.cellWidthMm}
            height={object.rows * object.cellHeightMm}
            fill="rgba(0,0,0,0.001)"
            stroke={selected ? canvasTheme.accent : undefined}
            strokeWidth={selected ? 0.25 : 0}
            dash={selected ? [1, 0.8] : undefined}
            listening={interactive}
          />
        </Group>
      )
    }

    case 'lineArt': {
      return (
        <Group
          {...groupProps}
          {...onDouble(
            interactive && (object.source || object.pattern || object.structure) && onLineArtEdit
              ? (e: Konva.KonvaEventObject<Event>) => {
                  e.cancelBubble = true
                  onLineArtEdit(object)
                }
              : undefined,
          )}
        >
          {object.paths.map((path, i) =>
            path.length >= 2 ? (
              <KonvaLine
                key={`la-${i}`}
                {...lineProps}
                points={path.flatMap((p) => [object.x + p.x, object.y + p.y])}
                lineCap="round"
                lineJoin="round"
                listening={false}
              />
            ) : null,
          )}
          <Rect
            x={object.x}
            y={object.y}
            width={object.widthMm}
            height={object.heightMm}
            fill="rgba(0,0,0,0.001)"
            stroke={selected ? canvasTheme.accent : undefined}
            strokeWidth={selected ? 0.25 : 0}
            dash={selected ? [1, 0.8] : undefined}
            listening={interactive}
          />
        </Group>
      )
    }

    case 'text': {
      // Drawn upright inside a turned group, so the selection box turns with the text.
      const { width: w, height: h, rotation } = textFrame(object)
      const corner = getShapeNodePosition(object)
      return (
        <Group
          {...groupProps}
          {...(isTransforming ? {} : { x: corner.x, y: corner.y, rotation })}
          {...onDouble(
            interactive
              ? (e: Konva.KonvaEventObject<Event>) => {
                  e.cancelBubble = true
                  onTextEdit(object.id, object.position, object.content, object.fontSize)
                }
              : undefined,
          )}
        >
          <Rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill="rgba(0,0,0,0.001)"
            listening={interactive}
          />
          {textLocalPaths(object).map((path, i) => (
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
