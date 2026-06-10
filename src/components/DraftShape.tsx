import { Circle, Group, Line as KonvaLine, Rect, Text } from 'react-konva'
import { distance, formatMm, normalizeRectangle } from '@/core/geometry'
import type { Point } from '@/core/scene-model'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'
import type { DimensionEdit, DraftShape } from '@/store/editor-store'

type Props = {
  draft?: DraftShape | null
  dimensionEdit?: DimensionEdit | null
}

const dimStyle = { fontSize: 3, fill: '#64748b', listening: false }

const previewStroke = {
  stroke: '#64748b',
  strokeWidth: PEN_VISUAL_WIDTH,
  listening: false as const,
}

const highlightStroke = {
  stroke: '#2563eb',
  strokeWidth: PEN_VISUAL_WIDTH,
  listening: false as const,
}

function renderLine(
  start: { x: number; y: number },
  end: { x: number; y: number },
  highlight: boolean,
) {
  const len = distance(start, end)
  const midX = (start.x + end.x) / 2
  const midY = (start.y + end.y) / 2

  return (
    <Group>
      <KonvaLine
        {...(highlight ? highlightStroke : previewStroke)}
        points={[start.x, start.y, end.x, end.y]}
        lineCap="round"
      />
      {len >= 0.5 && (
        <Text
          {...dimStyle}
          fill={highlight ? '#2563eb' : dimStyle.fill}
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
) {
  return (
    <Group>
      <Circle
        {...(highlight ? highlightStroke : previewStroke)}
        x={center.x}
        y={center.y}
        radius={radius}
        fillEnabled={false}
      />
      {radius >= 0.5 && (
        <Text
          {...dimStyle}
          fill={highlight ? '#2563eb' : dimStyle.fill}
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
) {
  const rect = normalizeRectangle(c1, c2)
  return (
    <Group>
      <Rect
        {...(highlight ? highlightStroke : previewStroke)}
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        fillEnabled={false}
      />
      {rect.width >= 0.5 && (
        <Text
          {...dimStyle}
          fill={highlight ? '#2563eb' : dimStyle.fill}
          x={rect.x + rect.width / 2}
          y={rect.y - 4}
          text={formatMm(rect.width)}
          offsetX={formatMm(rect.width).length * 0.75}
        />
      )}
      {rect.height >= 0.5 && (
        <Text
          {...dimStyle}
          fill={highlight ? '#2563eb' : dimStyle.fill}
          x={rect.x - 6}
          y={rect.y + rect.height / 2}
          text={formatMm(rect.height)}
          offsetX={formatMm(rect.height).length * 0.75}
        />
      )}
    </Group>
  )
}

export function DraftShapePreview({ draft, dimensionEdit }: Props) {
  if (dimensionEdit) {
    switch (dimensionEdit.type) {
      case 'line':
        return renderLine(dimensionEdit.start, dimensionEdit.end, true)
      case 'circle':
        return renderCircle(dimensionEdit.center, dimensionEdit.radius, true)
      case 'rectangle':
        return renderRectangle(dimensionEdit.corner1, dimensionEdit.corner2, true)
    }
  }

  if (!draft) return null

  switch (draft.type) {
    case 'line':
      return renderLine(draft.start, draft.end, false)
    case 'circle':
      return renderCircle(draft.center, draft.radius, false)
    case 'rectangle':
      return renderRectangle(draft.corner1, draft.corner2, false)
    case 'freehand':
      return (
        <KonvaLine
          {...previewStroke}
          points={draft.points.flatMap((p) => [p.x, p.y])}
          lineCap="round"
          lineJoin="round"
        />
      )
    case 'polygon':
      return renderPolygon(draft.points, draft.cursor)
  }
}

function renderPolygon(points: Point[], cursor: Point) {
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
          {...previewStroke}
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
          fill={i === 0 ? '#2563eb' : '#64748b'}
          stroke="#fff"
          strokeWidth={0.2}
          listening={false}
        />
      ))}
    </Group>
  )
}
