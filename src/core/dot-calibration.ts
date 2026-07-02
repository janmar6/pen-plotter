import { textToPaths } from '@/fonts/hershey'
import type { NewDrawable } from './scene-model'

const LABEL_FONT_SIZE = 3
const LABEL_COL_WIDTH = 14
const COL_GAP = 3
const ROW_GAP = 6

export type DotCalibrationOptions = {
  /** Smallest dot diameter to test, mm. */
  startSizeMm: number
  /** Largest dot diameter to test, mm. */
  endSizeMm: number
  /** Diameter increment between rows, mm. */
  stepMm: number
  /** How many dots to draw per row. */
  dotsPerRow: number
  originX?: number
  originY?: number
}

/** Diameters tested, smallest to largest, inclusive of both ends. */
export function calibrationSizes(options: Pick<DotCalibrationOptions, 'startSizeMm' | 'endSizeMm' | 'stepMm'>): number[] {
  const { startSizeMm, endSizeMm, stepMm } = options
  if (stepMm <= 0 || startSizeMm <= 0) return []
  const dir = endSizeMm >= startSizeMm ? 1 : -1
  const sizes: number[] = []
  for (
    let s = startSizeMm;
    dir > 0 ? s <= endSizeMm + 1e-9 : s >= endSizeMm - 1e-9;
    s += dir * stepMm
  ) {
    sizes.push(Math.round(s * 1000) / 1000)
  }
  return sizes
}

export function calibrationChartSizeMm(options: DotCalibrationOptions): { widthMm: number; heightMm: number } {
  const sizes = calibrationSizes(options)
  const maxDiameter = sizes.length > 0 ? Math.max(...sizes) : 0
  const colPitch = maxDiameter + COL_GAP
  const rowPitch = maxDiameter + ROW_GAP
  return {
    widthMm: LABEL_COL_WIDTH + Math.max(0, options.dotsPerRow) * colPitch,
    heightMm: sizes.length * rowPitch,
  }
}

/**
 * A row per tested diameter, each row a line of same-size circles (labeled with
 * their diameter) — for finding the smallest dot size that a given pen actually
 * deposits ink for, since a real pen needs the tip to move, not just touch down.
 */
export function generateDotCalibrationChart(options: DotCalibrationOptions): NewDrawable[] {
  const { dotsPerRow } = options
  const sizes = calibrationSizes(options)
  if (sizes.length === 0 || dotsPerRow <= 0) return []

  const originX = options.originX ?? 10
  const originY = options.originY ?? 10
  const maxDiameter = Math.max(...sizes)
  const colPitch = maxDiameter + COL_GAP
  const rowPitch = maxDiameter + ROW_GAP

  const objects: NewDrawable[] = []

  sizes.forEach((sizeMm, row) => {
    const radius = sizeMm / 2
    const rowY = originY + row * rowPitch + maxDiameter / 2
    const label = sizeMm.toFixed(2)

    objects.push({
      type: 'text',
      content: label,
      position: { x: originX, y: rowY - LABEL_FONT_SIZE / 2 },
      fontSize: LABEL_FONT_SIZE,
      fontFamily: 'sans',
      lineSpacing: 1,
      fat: false,
      paths: textToPaths(label, LABEL_FONT_SIZE, 1, false, 'sans'),
    })

    for (let col = 0; col < dotsPerRow; col++) {
      const cx = originX + LABEL_COL_WIDTH + col * colPitch + maxDiameter / 2
      objects.push({
        type: 'circle',
        center: { x: cx, y: rowY },
        radius,
      })
    }
  })

  return objects
}
