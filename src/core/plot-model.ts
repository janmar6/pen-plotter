import type { Point } from './scene-model'

export type MachineProfile = {
  name: string
  bedWidthMm: number
  bedHeightMm: number
  /** Pen tip is this far right of the nozzle reference point. */
  penOffsetX: number
  /** Pen tip is this far toward the back of the bed from the nozzle. */
  penOffsetY: number
  useServo: boolean
  servoAngleUp: number
  servoAngleDown: number
  /** Z for pen-up travel (small hop above draw height). */
  zPenUp: number
  /** Z for drawing — match slicer first layer height when pen is at nozzle. */
  zPenDown: number
  zDwellUpMs: number
  zDwellDownMs: number
  travelFeedMmMin: number
  drawFeedMmMin: number
  /** Klipper SET_VELOCITY_LIMIT ACCEL (mm/s²) during plot. */
  plotAccel: number
  /** Z feed during pen-up hop in G-code (mm/min). Used for time estimates. */
  zPenUpFeedMmMin: number
  /** Z feed during pen-down approach in G-code (mm/min). Used for time estimates. */
  zPenDownFeedMmMin: number
  /**
   * Scales plot-time estimates after the physics model (does not affect exported G-code).
   * Tune by timing a representative plot: factor = actual_sec / estimated_sec.
   */
  timingCalibration: number
  disableHeaters: boolean
  disableFans: boolean
  /** Nozzle park X after plot (mm). */
  parkX: number
  /** Nozzle park Y after plot (mm) — back/high Y is top of bed. */
  parkY: number
  /** Z clearance after plot (mm) — lift head well above the paper before XY park. */
  parkZ: number
}

export type PlotPlacement = {
  /** Where the paper sits horizontally on the bed (left edge X in pen coordinates). */
  horizontal: 'left' | 'center' | 'right'
  /** Where the paper sits vertically on the bed (bottom edge Y in pen coordinates). */
  vertical: 'front' | 'center' | 'back'
  /** Inset from the chosen horizontal edge (mm). */
  insetX: number
  /** Inset from the chosen vertical edge (mm). */
  insetY: number
}

/** A chain of draw segments in paper space (mm, Y-down). */
export type PlotPolyline = {
  points: Point[]
  closed: boolean
  /** Pen tap at first point (no stroke — for fill dots). */
  dot?: boolean
  /** Overrides profile.drawFeedMmMin for this stroke's pen-down moves (mm/min). */
  feed?: number
}

export type PlotMove = {
  x: number
  y: number
  pen: 'up' | 'down'
  feed?: number
  /** Brief dwell after pen down (for dots). */
  dwell?: boolean
}

export type PlotPlan = {
  moves: PlotMove[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  warnings: string[]
}
