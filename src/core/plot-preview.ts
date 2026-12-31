import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { getPaperDimensions } from './canvas-sizes'
import { NEPTUNE4_PEN, NEPTUNE4_PEN_PLACEMENT } from './gcode/machine-profiles'
import {
  computePlacementMargins,
  paperToNozzle,
} from './machine-transform'
import { orientOpenPolylinesAwayFromEdge } from './edge-safety'
import { drawableToTaggedPolylines, type PlotPolylineRole } from './normalize-paths'
import type { PlotCompileOptions } from './plot-pipeline'
import type { MachineProfile, PlotMove, PlotPlacement, PlotPolyline } from './plot-model'
import { planStrokes } from './stroke-planner'
import type { Drawable, Scene, Point } from './scene-model'
import { PATTERNS } from './generative-patterns'
import type { FillPatternId } from './fill-patterns'
import { STRUCTURES } from './structures/kinds'
import { computeMoveTimings, type MoveTiming } from './plot-timing'

export type PreviewSegment = {
  x1: number
  y1: number
  x2: number
  y2: number
  pen: 'up' | 'down'
  layerId: string
  moveIndex: number
}

export type PlotPreviewLayer = {
  id: string
  objectId: string
  label: string
  objectType: Drawable['type']
  role: PlotPolylineRole
  moveStartIndex: number
  moveEndIndex: number
  moveCount: number
  durationSec: number
  startSec: number
  endSec: number
  /** Reserved for future manual reorder / pause points. */
  order: number
}

export type PlotPreviewPlan = {
  profile: MachineProfile
  placement: PlotPlacement
  bedWidthMm: number
  bedHeightMm: number
  paper: { widthMm: number; heightMm: number; label: string }
  /** Paper on bed (pen-tip coordinates, front-left origin). */
  paperOnBed: { x: number; y: number; width: number; height: number }
  penOffset: { x: number; y: number }
  moves: PlotMove[]
  segments: PreviewSegment[]
  layers: PlotPreviewLayer[]
  moveTimings: MoveTiming[]
  totalDurationSec: number
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  warnings: string[]
}

const ROLE_ORDER: PlotPolylineRole[] = ['outline', 'content', 'fill']

const FILL_LABELS: Record<FillPatternId, string> = {
  none: '',
  dots: 'dots',
  hex: 'hex dots',
  hexLines: 'hex lines',
  square: 'square grid',
  circles: 'circles',
  labyrinth: 'labyrinth',
  asanoha: 'asanoha',
  seigaiha: 'seigaiha',
  shippo: 'shippo',
  kikko: 'kikko',
  higaki: 'higaki',
  yabane: 'yabane',
  masu: 'masu',
  nowaki: 'nowaki',
  hitomezashi: 'hitomezashi',
}

function roleSortKey(role: PlotPolylineRole): number {
  const i = ROLE_ORDER.indexOf(role)
  return i >= 0 ? i : ROLE_ORDER.length
}

export function collectSceneLayerIds(objects: Drawable[]): string[] {
  const ids: string[] = []
  for (const object of objects) {
    const tagged = drawableToTaggedPolylines(object)
    if (tagged.length === 0) continue
    const roles = [...new Set(tagged.map((t) => t.role))].sort(
      (a, b) => roleSortKey(a) - roleSortKey(b),
    )
    for (const role of roles) {
      ids.push(`${object.id}:${role}`)
    }
  }
  return ids
}

export function normalizeSceneLayerOrder(
  objects: Drawable[],
  layerOrder?: string[],
): string[] {
  const valid = new Set(collectSceneLayerIds(objects))
  const kept = (layerOrder ?? []).filter((id) => valid.has(id))
  const keptSet = new Set(kept)
  for (const id of collectSceneLayerIds(objects)) {
    if (!keptSet.has(id)) kept.push(id)
  }
  return kept
}

function baseObjectLabel(object: Drawable): string {
  switch (object.type) {
    case 'line':
      return 'Line'
    case 'polyline':
      return 'Freehand'
    case 'circle':
      return 'Circle'
    case 'rectangle':
      return 'Rectangle'
    case 'polygon':
      return 'Polygon'
    case 'text': {
      const snippet = object.content.replace(/\s+/g, ' ').trim().slice(0, 22)
      return snippet ? `Text · ${snippet}${object.content.length > 22 ? '…' : ''}` : 'Text'
    }
    case 'pixelGrid':
      return 'Imported image'
    case 'lineArt':
      if (object.structure) return STRUCTURES[object.structure.kind]?.label ?? 'Structure'
      if (object.title) return `Technical drawing · ${object.title}`
      return object.pattern
        ? `Pattern · ${PATTERNS[object.pattern.kind]?.label ?? 'custom'}`
        : 'Imported image · line art'
  }
}

function roleLayerLabel(object: Drawable, role: PlotPolylineRole): string {
  const base = baseObjectLabel(object)
  if (role === 'outline') return `${base} · outline`
  if (role === 'fill') {
    const pattern = 'fill' in object && object.fill?.pattern
    const fillName = pattern ? FILL_LABELS[pattern as FillPatternId] : 'pattern'
    return `${base} · ${fillName} fill`
  }
  return base
}

/** @deprecated use roleLayerLabel */
export function getObjectPreviewLabel(object: Drawable): string {
  return baseObjectLabel(object)
}

function movesToSegments(moves: PlotMove[], layerId: string, startIndex: number): PreviewSegment[] {
  const segments: PreviewSegment[] = []
  for (let i = 1; i < moves.length; i++) {
    const prev = moves[i - 1]
    const curr = moves[i]
    segments.push({
      x1: prev.x,
      y1: prev.y,
      x2: curr.x,
      y2: curr.y,
      pen: curr.pen,
      layerId,
      moveIndex: startIndex + i,
    })
  }
  return segments
}

function groupTaggedByRole(
  tagged: ReturnType<typeof drawableToTaggedPolylines>,
): Map<PlotPolylineRole, PlotPolyline[]> {
  const groups = new Map<PlotPolylineRole, PlotPolyline[]>()
  for (const poly of tagged) {
    const list = groups.get(poly.role) ?? []
    list.push({ points: poly.points, closed: poly.closed, dot: poly.dot })
    groups.set(poly.role, list)
  }
  return groups
}

/** Less than this over the edge is rounding, not a mistake. */
const OFF_PAPER_MM = 0.1

/** Says how far the drawing leaves the paper, or nothing when it fits. */
function offPaperWarning(lines: Point[][], paper: { widthMm: number; heightMm: number }): string | null {
  const over = { left: 0, top: 0, right: 0, bottom: 0 }
  for (const points of lines) {
    for (const { x, y } of points) {
      over.left = Math.max(over.left, -x)
      over.top = Math.max(over.top, -y)
      over.right = Math.max(over.right, x - paper.widthMm)
      over.bottom = Math.max(over.bottom, y - paper.heightMm)
    }
  }
  const sides = Object.entries(over).filter(([, mm]) => mm > OFF_PAPER_MM)
  if (sides.length === 0) return null
  return `Drawing goes off the paper (${sides.map(([side, mm]) => `${mm.toFixed(1)} mm past the ${side} edge`).join(', ')}).`
}

export function compileSceneToPreviewPlan(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  options: PlotCompileOptions = {},
): PlotPreviewPlan {
  const profile = options.profile ?? NEPTUNE4_PEN
  const placement = options.placement ?? NEPTUNE4_PEN_PLACEMENT
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const { marginX, marginY } = computePlacementMargins(
    profile,
    paper.widthMm,
    paper.heightMm,
    placement,
  )

  const warnings: string[] = []
  if (paper.widthMm > profile.bedWidthMm || paper.heightMm > profile.bedHeightMm) {
    warnings.push(
      `Paper (${paper.widthMm}×${paper.heightMm} mm) exceeds bed (${profile.bedWidthMm}×${profile.bedHeightMm} mm).`,
    )
  }

  const layerDrafts: PlotPreviewLayer[] = []
  const layerMoves = new Map<string, PlotMove[]>()
  const drawnLines: Point[][] = []

  const paperCornersNozzle = [
    { x: 0, y: 0 },
    { x: paper.widthMm, y: 0 },
    { x: 0, y: paper.heightMm },
    { x: paper.widthMm, y: paper.heightMm },
  ].map((p) => paperToNozzle(p, paper.heightMm, marginX, marginY, profile))
  const paperBoundsNozzle = {
    minX: Math.min(...paperCornersNozzle.map((p) => p.x)),
    minY: Math.min(...paperCornersNozzle.map((p) => p.y)),
    maxX: Math.max(...paperCornersNozzle.map((p) => p.x)),
    maxY: Math.max(...paperCornersNozzle.map((p) => p.y)),
  }

  for (const object of scene.objects) {
    const tagged = drawableToTaggedPolylines(object)
    if (tagged.length === 0) continue
    for (const { points } of tagged) drawnLines.push(points)

    // Patterns are more fun to watch when they grow line by line, so travel isn't shortened.
    // Handwriting is written letter by letter, the way a person would.
    const keepsOrder =
      (object.type === 'lineArt' && (object.pattern != null || object.structure != null)) ||
      (object.type === 'text' && object.fontFamily === 'handwriting')
    const roleGroups = groupTaggedByRole(tagged)
    const roles = [...roleGroups.keys()].sort(
      (a, b) => roleSortKey(a) - roleSortKey(b),
    )

    for (const role of roles) {
      const nozzlePolylines = (roleGroups.get(role) ?? []).map(({ points, closed, dot }) => ({
        points: points.map((p) => paperToNozzle(p, paper.heightMm, marginX, marginY, profile)),
        closed,
        dot,
      }))
      const polylines = orientOpenPolylinesAwayFromEdge(nozzlePolylines, paperBoundsNozzle)

      const layerPlan = planStrokes(polylines, profile, [], {
        optimizeOrder: (options.optimizeOrder ?? true) && !keepsOrder,
      })
      if (layerPlan.moves.length === 0) continue

      const layerId = `${object.id}:${role}`
      layerMoves.set(layerId, layerPlan.moves)
      layerDrafts.push({
        id: layerId,
        objectId: object.id,
        label: roleLayerLabel(object, role),
        objectType: object.type,
        role,
        moveStartIndex: 0,
        moveEndIndex: 0,
        moveCount: layerPlan.moves.length,
        durationSec: 0,
        startSec: 0,
        endSec: 0,
        order: 0,
      })
    }
  }

  const orderedLayerIds = normalizeSceneLayerOrder(scene.objects, scene.layerOrder)
  const layerById = new Map(layerDrafts.map((l) => [l.id, l]))
  const layers: PlotPreviewLayer[] = []
  const allMoves: PlotMove[] = []
  const allSegments: PreviewSegment[] = []
  let moveCursor = 0

  for (const layerId of orderedLayerIds) {
    const draft = layerById.get(layerId)
    const layerPlanMoves = layerMoves.get(layerId)
    if (!draft || !layerPlanMoves) continue

    const moveStartIndex = moveCursor
    const moveEndIndex = moveCursor + layerPlanMoves.length - 1

    layers.push({
      ...draft,
      moveStartIndex,
      moveEndIndex,
      moveCount: layerPlanMoves.length,
      order: layers.length,
    })

    for (const segment of movesToSegments(layerPlanMoves, layerId, moveStartIndex)) allSegments.push(segment)
    for (const move of layerPlanMoves) allMoves.push(move)
    moveCursor += layerPlanMoves.length
  }

  for (const draft of layerDrafts) {
    if (orderedLayerIds.includes(draft.id)) continue
    const layerPlanMoves = layerMoves.get(draft.id)
    if (!layerPlanMoves) continue
    const moveStartIndex = moveCursor
    const moveEndIndex = moveCursor + layerPlanMoves.length - 1
    layers.push({
      ...draft,
      moveStartIndex,
      moveEndIndex,
      moveCount: layerPlanMoves.length,
      order: layers.length,
    })
    for (const segment of movesToSegments(layerPlanMoves, draft.id, moveStartIndex)) allSegments.push(segment)
    for (const move of layerPlanMoves) allMoves.push(move)
    moveCursor += layerPlanMoves.length
  }

  const bounds =
    allMoves.length > 0
      ? allMoves.reduce(
          (b, m) => ({
            minX: Math.min(b.minX, m.x),
            minY: Math.min(b.minY, m.y),
            maxX: Math.max(b.maxX, m.x),
            maxY: Math.max(b.maxY, m.y),
          }),
          { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
        )
      : { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  const offPaper = offPaperWarning(drawnLines, paper)
  if (offPaper) warnings.push(offPaper)

  if (allMoves.length > 0) {
    const { minX, minY, maxX, maxY } = bounds
    if (minX < 0 || minY < 0 || maxX > profile.bedWidthMm || maxY > profile.bedHeightMm) {
      warnings.push(
        `Drawing extends outside bed (X ${minX.toFixed(1)}–${maxX.toFixed(1)}, Y ${minY.toFixed(1)}–${maxY.toFixed(1)} mm).`,
      )
    }
  }

  if (allMoves.length === 0) {
    warnings.push('No drawable paths in scene.')
  }

  const { timings: moveTimings, totalSec: totalDurationSec } = computeMoveTimings(
    allMoves,
    profile,
  )

  for (const layer of layers) {
    const endTiming = moveTimings[layer.moveEndIndex]
    layer.startSec =
      layer.moveStartIndex > 0
        ? moveTimings[layer.moveStartIndex - 1]?.cumulativeSec ?? 0
        : 0
    layer.endSec = endTiming?.cumulativeSec ?? layer.startSec
    layer.durationSec = Math.max(0, layer.endSec - layer.startSec)
  }

  return {
    profile,
    placement,
    bedWidthMm: profile.bedWidthMm,
    bedHeightMm: profile.bedHeightMm,
    paper,
    paperOnBed: {
      x: marginX,
      y: marginY,
      width: paper.widthMm,
      height: paper.heightMm,
    },
    penOffset: { x: profile.penOffsetX, y: profile.penOffsetY },
    moves: allMoves,
    segments: allSegments,
    layers,
    moveTimings,
    totalDurationSec,
    bounds,
    warnings,
  }
}

export function nozzleSegmentToBedPen(
  seg: PreviewSegment,
  penOffset: { x: number; y: number },
): PreviewSegment {
  return {
    ...seg,
    x1: seg.x1 + penOffset.x,
    y1: seg.y1 + penOffset.y,
    x2: seg.x2 + penOffset.x,
    y2: seg.y2 + penOffset.y,
  }
}
