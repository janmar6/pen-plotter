import { textToPaths } from '@/fonts/hershey'
import { CANVAS_SIZES } from './canvas-sizes'
import { NEPTUNE4_PEN, NEPTUNE4_PEN_PLACEMENT } from './gcode/machine-profiles'
import { generateKlipperGcode } from './gcode/klipper-generator'
import { transformPolylinesToNozzle } from './machine-transform'
import type { MachineProfile, PlotPlacement, PlotPolyline } from './plot-model'
import type { Point } from './scene-model'
import { planStrokes } from './stroke-planner'

// Laid out on an A5 sheet (same placement the rest of the app uses — tape it
// to the bed the usual way) so it fits on paper, not just the bare bed.
const PAPER_SIZE = CANVAS_SIZES.A5

const CELL_MM = 9
const COL_GAP_MM = 2
const ROW_GAP_MM = 2
const LABEL_COL_WIDTH_MM = 14
const ORIGIN_X = 6
const ORIGIN_Y = 11
const HEADER_FONT_SIZE = 2.5
const LABEL_FONT_SIZE = 3
const TITLE_FONT_SIZE = 4.5

// Long straight line, full paper width — short cell-sized lines never leave the
// machine's acceleration ramp, so every speed above ~sqrt(accel × cellSize) looks
// identical. A run this long actually reaches (and holds) the commanded feed.
const LONG_LINE_ORIGIN_X = 4
const LONG_LINE_ROW_GAP = 2
const LONG_LINE_LABEL_FONT_SIZE = 3
const LONG_LINE_HEADING_FONT_SIZE = 4
const LONG_LINE_SECTION_GAP = 6

type Cell = { x: number; y: number; size: number }
type ShapeStroke = { points: Point[]; closed: boolean }

function shapeZigzag(cell: Cell): ShapeStroke[] {
  const top = cell.y + 2
  const bottom = cell.y + cell.size - 2
  const points: Point[] = []
  for (let i = 0; i <= 4; i++) {
    points.push({ x: cell.x + (cell.size / 4) * i, y: i % 2 === 0 ? top : bottom })
  }
  return [{ points, closed: false }]
}

function shapeSquare(cell: Cell): ShapeStroke[] {
  const x0 = cell.x + 1
  const y0 = cell.y + 1
  const x1 = cell.x + cell.size - 1
  const y1 = cell.y + cell.size - 1
  return [
    {
      points: [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
      closed: true,
    },
  ]
}

function shapeCircle(cell: Cell): ShapeStroke[] {
  const center = { x: cell.x + cell.size / 2, y: cell.y + cell.size / 2 }
  const radius = cell.size / 2 - 1
  const segments = 32
  const points: Point[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    points.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius })
  }
  return [{ points, closed: true }]
}

const SHAPES: { name: string; build: (cell: Cell) => ShapeStroke[] }[] = [
  { name: 'zigzag', build: shapeZigzag },
  { name: 'square', build: shapeSquare },
  { name: 'circle', build: shapeCircle },
]

function pushText(polylines: PlotPolyline[], text: string, position: Point, fontSize: number) {
  for (const path of textToPaths(text, fontSize, 1, false, 'sans')) {
    if (path.length < 2) continue
    polylines.push({
      points: path.map((p) => ({ x: p.x + position.x, y: p.y + position.y })),
      closed: false,
    })
  }
}

export type SpeedCalibrationOptions = {
  /** Slowest draw speed to test, mm/s. */
  startSpeedMmS: number
  /** Fastest draw speed to test, mm/s. */
  endSpeedMmS: number
  /** Speed increment between rows, mm/s. */
  stepMmS: number
  profile?: MachineProfile
  placement?: PlotPlacement
}

/** Draw speeds tested, slowest to fastest, inclusive of both ends. */
export function calibrationSpeeds(
  options: Pick<SpeedCalibrationOptions, 'startSpeedMmS' | 'endSpeedMmS' | 'stepMmS'>,
): number[] {
  const { startSpeedMmS, endSpeedMmS, stepMmS } = options
  if (stepMmS <= 0 || startSpeedMmS <= 0) return []
  const dir = endSpeedMmS >= startSpeedMmS ? 1 : -1
  const speeds: number[] = []
  for (
    let s = startSpeedMmS;
    dir > 0 ? s <= endSpeedMmS + 1e-9 : s >= endSpeedMmS - 1e-9;
    s += dir * stepMmS
  ) {
    speeds.push(Math.round(s * 100) / 100)
  }
  return speeds
}

/** Long line spans the full paper width, minus a small margin either side. */
function longLineLengthMm(): number {
  return PAPER_SIZE.widthMm - 2 * LONG_LINE_ORIGIN_X
}

function shapeGridHeightMm(rowCount: number): number {
  return ORIGIN_Y + rowCount * (CELL_MM + ROW_GAP_MM)
}

function longLineBlockHeightMm(rowCount: number): number {
  const rowPitch = LONG_LINE_LABEL_FONT_SIZE + LONG_LINE_ROW_GAP
  return LONG_LINE_SECTION_GAP + LONG_LINE_HEADING_FONT_SIZE + 2 + rowCount * rowPitch
}

export function speedChartSizeMm(
  options: Pick<SpeedCalibrationOptions, 'startSpeedMmS' | 'endSpeedMmS' | 'stepMmS'>,
): { widthMm: number; heightMm: number } {
  const speeds = calibrationSpeeds(options)
  const gridWidth = LABEL_COL_WIDTH_MM + SHAPES.length * CELL_MM + (SHAPES.length - 1) * COL_GAP_MM
  const longLineWidth = LONG_LINE_ORIGIN_X + longLineLengthMm()
  return {
    widthMm: Math.max(gridWidth, longLineWidth),
    heightMm: shapeGridHeightMm(speeds.length) + longLineBlockHeightMm(speeds.length),
  }
}

export type SpeedCalibrationResult = {
  gcode: string
  speeds: number[]
  warnings: string[]
}

/**
 * Two blocks, one row per tested draw speed in each:
 *  1. A small zigzag/square/circle per speed — corners, reversals and curves
 *     fail locally regardless of travel distance, so this works even at a
 *     few mm across.
 *  2. A full paper-width straight line per speed — short segments never
 *     leave the machine's acceleration ramp (distance to reach v at accel a
 *     is v²/a), so every speed above that ramp distance looks the same. A
 *     140mm run actually reaches and holds the commanded feed.
 *
 * Builds the plot plan directly (no scene/canvas involved) since this is a
 * disposable diagnostic chart, not something you'd want to keep editing.
 */
export function generateSpeedCalibrationGcode(options: SpeedCalibrationOptions): SpeedCalibrationResult {
  const profile = options.profile ?? NEPTUNE4_PEN
  const placement = options.placement ?? NEPTUNE4_PEN_PLACEMENT
  const speeds = calibrationSpeeds(options)
  if (speeds.length === 0) return { gcode: '', speeds: [], warnings: ['No speeds in range.'] }

  const { widthMm, heightMm } = speedChartSizeMm(options)
  const warnings: string[] = []
  if (widthMm > PAPER_SIZE.widthMm || heightMm > PAPER_SIZE.heightMm) {
    warnings.push(
      `Chart (${widthMm}×${heightMm}mm) is larger than A5 paper (${PAPER_SIZE.widthMm}×${PAPER_SIZE.heightMm}mm) — lower the speed range or step.`,
    )
  }

  const polylines: PlotPolyline[] = []

  pushText(polylines, 'Speed test (mm/s)', { x: ORIGIN_X, y: 4 }, TITLE_FONT_SIZE)

  SHAPES.forEach((shape, col) => {
    const x = ORIGIN_X + LABEL_COL_WIDTH_MM + col * (CELL_MM + COL_GAP_MM)
    pushText(polylines, shape.name, { x, y: ORIGIN_Y - 6 }, HEADER_FONT_SIZE)
  })

  speeds.forEach((speedMmS, row) => {
    const feed = Math.round(speedMmS * 60)
    const y = ORIGIN_Y + row * (CELL_MM + ROW_GAP_MM)

    pushText(
      polylines,
      `${speedMmS}`,
      { x: ORIGIN_X, y: y + CELL_MM / 2 - LABEL_FONT_SIZE / 2 },
      LABEL_FONT_SIZE,
    )

    SHAPES.forEach((shape, col) => {
      const x = ORIGIN_X + LABEL_COL_WIDTH_MM + col * (CELL_MM + COL_GAP_MM)
      for (const stroke of shape.build({ x, y, size: CELL_MM })) {
        polylines.push({ ...stroke, feed })
      }
    })
  })

  const longLineLength = longLineLengthMm()
  const longLineOriginY = shapeGridHeightMm(speeds.length) + LONG_LINE_SECTION_GAP
  const longLineRowPitch = LONG_LINE_LABEL_FONT_SIZE + LONG_LINE_ROW_GAP

  pushText(
    polylines,
    `${longLineLength.toFixed(0)}mm line (mm/s)`,
    { x: LONG_LINE_ORIGIN_X, y: longLineOriginY },
    LONG_LINE_HEADING_FONT_SIZE,
  )

  speeds.forEach((speedMmS, row) => {
    const feed = Math.round(speedMmS * 60)
    const rowY = longLineOriginY + LONG_LINE_HEADING_FONT_SIZE + 2 + row * longLineRowPitch

    pushText(polylines, `${speedMmS}`, { x: LONG_LINE_ORIGIN_X, y: rowY }, LONG_LINE_LABEL_FONT_SIZE)

    const lineY = rowY + LONG_LINE_LABEL_FONT_SIZE
    polylines.push({
      points: [
        { x: LONG_LINE_ORIGIN_X, y: lineY },
        { x: LONG_LINE_ORIGIN_X + longLineLength, y: lineY },
      ],
      closed: false,
      feed,
    })
  })

  const { polylines: nozzlePolylines, warnings: placementWarnings } = transformPolylinesToNozzle(
    polylines,
    'A5',
    0,
    profile,
    placement,
  )
  const plan = planStrokes(nozzlePolylines, profile, [...warnings, ...placementWarnings], {
    optimizeOrder: false,
  })
  const gcode = generateKlipperGcode(plan, profile, 'speed-test')

  return { gcode, speeds, warnings: plan.warnings }
}
