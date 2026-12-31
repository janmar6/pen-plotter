import { Circle, Group, Line as KonvaLine, Rect, Text } from 'react-konva'
import { distance, formatMm, normalizeRectangle } from '@/core/geometry'
import type { Point } from '@/core/scene-model'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'
import { useColorScheme } from '@/hooks/useColorScheme'
import type { CanvasTheme } from '@/theme'
import type { DimensionEdit, DraftShape } from '@/store/editor-store'

type Props = {
  /** How near the first corner closes a shape. */
  closeMm: number
  draft?: DraftShape | null
  dimensionEdit?: DimensionEdit | null
}

function renderLine(
  start: { x: number; y: number },
  end: { x: number; y: number },
  highlight: boolean,
  theme: CanvasTheme,
) {
  const len = distance(start, end)
  const midX = (start.x + end.x) / 2
  const midY = (start.y + end.y) / 2
  const stroke = highlight ? theme.accent : theme.inkMuted

  return (
    <Group>
      <KonvaLine
        stroke={stroke}
        strokeWidth={PEN_VISUAL_WIDTH}
        listening={false}
        points={[start.x, start.y, end.x, end.y]}
        lineCap="round"
      />
      {len >= 0.5 && (
        <Text
          fontSize={3}
          fill={highlight ? theme.accent : theme.inkMuted}
          listening={false}
          x={midX}
          y={midY - 4}
          text={formatMm(len)}
          offsetX={formatMm(len).length * 0.75}
        />
      )}
    </Group>
  )
}

function renderCircle(
  center: { x: number; y: number },
  radius: number,
  highlight: boolean,
  theme: CanvasTheme,
) {
  const stroke = highlight ? theme.accent : theme.inkMuted

  return (
    <Group>
      <Circle
        stroke={stroke}
        strokeWidth={PEN_VISUAL_WIDTH}
        listening={false}
        x={center.x}
        y={center.y}
        radius={radius}
        fillEnabled={false}
      />
      {radius >= 0.5 && (
        <Text
          fontSize={3}
          fill={highlight ? theme.accent : theme.inkMuted}
          listening={false}
          x={center.x}
          y={center.y - radius - 4}
          text={`⌀ ${formatMm(radius * 2)}`}
          offsetX={formatMm(radius * 2).length * 0.85}
        />
      )}
    </Group>
  )
}

function renderRectangle(
  c1: { x: number; y: number },
  c2: { x: number; y: number },
  highlight: boolean,
  theme: CanvasTheme,
) {
  const rect = normalizeRectangle(c1, c2)
  const stroke = highlight ? theme.accent : theme.inkMuted
  const dimFill = highlight ? theme.accent : theme.inkMuted

  return (
    <Group>
      <Rect
        stroke={stroke}
        strokeWidth={PEN_VISUAL_WIDTH}
        listening={false}
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        fillEnabled={false}
      />
      {rect.width >= 0.5 && (
        <Text
          fontSize={3}
          fill={dimFill}
          listening={false}
          x={rect.x + rect.width / 2}
          y={rect.y - 4}
          text={formatMm(rect.width)}
          offsetX={formatMm(rect.width).length * 0.75}
        />
      )}
      {rect.height >= 0.5 && (
        <Text
          fontSize={3}
          fill={dimFill}
          listening={false}
          x={rect.x - 6}
          y={rect.y + rect.height / 2}
          text={formatMm(rect.height)}
          offsetX={formatMm(rect.height).length * 0.75}
        />
      )}
    </Group>
  )
}

/** Shows that the first corner can be hit to close the shape, as large as the area that does. */
function CloseTarget({ at, cursor, radius, theme }: Readonly<{ at: Point; cursor: Point; radius: number; theme: CanvasTheme }>) {
  const isHit = cursor.x === at.x && cursor.y === at.y
  return (
    <Circle
      x={at.x}
      y={at.y}
      radius={radius}
      fill={theme.accent}
      stroke={theme.accent}
      strokeWidth={PEN_VISUAL_WIDTH}
      opacity={isHit ? 0.45 : 0.18}
      listening={false}
    />
  )
}

function renderPolygon(points: Point[], cursor: Point, theme: CanvasTheme) {
  const segs: number[] = []
  for (const p of points) segs.push(p.x, p.y)
  if (points.length > 0) {
    segs.push(cursor.x, cursor.y)
    if (points.length >= 2) {
      segs.push(points[0].x, points[0].y)
    }
  }

  return (
    <Group>
      {points.length >= 1 && (
        <KonvaLine
          stroke={theme.inkMuted}
          strokeWidth={PEN_VISUAL_WIDTH}
          listening={false}
          points={segs}
          lineCap="round"
          lineJoin="round"
          dash={points.length >= 3 ? [2, 2] : undefined}
        />
      )}
      {points.map((p, i) => (
        <Circle
          key={i}
          x={p.x}
          y={p.y}
          radius={i === 0 ? 1.2 : 0.8}
          fill={i === 0 ? theme.accent : theme.inkMuted}
          stroke={theme.paper}
          strokeWidth={0.2}
          listening={false}
        />
      ))}
    </Group>
  )
}

function renderPolylinePath(points: Point[], cursor: Point, theme: CanvasTheme) {
  const segs: number[] = []
  for (const p of points) segs.push(p.x, p.y)
  if (points.length > 0) segs.push(cursor.x, cursor.y)

  return (
    <Group>
      {points.length >= 1 && (
        <KonvaLine
          stroke={theme.inkMuted}
          strokeWidth={PEN_VISUAL_WIDTH}
          listening={false}
          points={segs}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {points.map((p, i) => (
        <Circle
          key={i}
          x={p.x}
          y={p.y}
          radius={0.8}
          fill={theme.inkMuted}
          stroke={theme.paper}
          strokeWidth={0.2}
          listening={false}
        />
      ))}
    </Group>
  )
}

export function DraftShapePreview({ draft, dimensionEdit, closeMm }: Props) {
  const { canvasTheme } = useColorScheme()

  if (dimensionEdit) {
    switch (dimensionEdit.type) {
      case 'line':
        return renderLine(dimensionEdit.start, dimensionEdit.end, true, canvasTheme)
      case 'circle':
        return renderCircle(dimensionEdit.center, dimensionEdit.radius, true, canvasTheme)
      case 'rectangle':
        return renderRectangle(dimensionEdit.corner1, dimensionEdit.corner2, true, canvasTheme)
    }
  }

  if (!draft) return null

  switch (draft.type) {
    case 'line':
      return renderLine(draft.start, draft.end, false, canvasTheme)
    case 'circle':
      return renderCircle(draft.center, draft.radius, false, canvasTheme)
    case 'rectangle':
      return renderRectangle(draft.corner1, draft.corner2, false, canvasTheme)
    case 'eraser': {
      if (draft.shape === 'box') {
        const box = normalizeRectangle(draft.points[0], draft.points[draft.points.length - 1])
        return (
          <Rect
            {...box}
            fill={canvasTheme.paper}
            stroke={canvasTheme.accent}
            strokeWidth={1.5}
            strokeScaleEnabled={false}
            listening={false}
          />
        )
      }
      // Paper over the lines, until they are really gone. A tap is a line without a length.
      const points = draft.points.length > 1 ? draft.points : [draft.points[0], draft.points[0]]
      return (
        <KonvaLine
          stroke={canvasTheme.paper}
          strokeWidth={draft.radius * 2}
          listening={false}
          points={points.flatMap((p) => [p.x, p.y])}
          lineCap="round"
          lineJoin="round"
        />
      )
    }
    case 'freehand':
      return (
        <KonvaLine
          stroke={canvasTheme.inkMuted}
          strokeWidth={PEN_VISUAL_WIDTH}
          listening={false}
          points={draft.points.flatMap((p) => [p.x, p.y])}
          lineCap="round"
          lineJoin="round"
        />
      )
    case 'polylinePath':
    case 'polygon':
      return (
        <>
          {draft.points.length >= 3 && <CloseTarget at={draft.points[0]} cursor={draft.cursor} radius={closeMm} theme={canvasTheme} />}
          {draft.type === 'polygon'
            ? renderPolygon(draft.points, draft.cursor, canvasTheme)
            : renderPolylinePath(draft.points, draft.cursor, canvasTheme)}
        </>
      )
  }
}
