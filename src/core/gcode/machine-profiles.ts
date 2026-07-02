import type { MachineProfile, PlotPlacement } from '../plot-model'

/**
 * Elegoo Neptune 4 + Klipper — pen colocated with nozzle at print height.
 *
 * Setup: pen mounted so a normal print (no filament) draws correctly.
 * → Set zDrawHeight to the same Z as your slicer first layer height.
 * → zTravelHeight is a small Z-hop between strokes (like slicer travel lift).
 * → penOffsetX/Y stay 0 if the pen tip is on the nozzle axis.
 */
export const NEPTUNE4_PEN: MachineProfile = {
  name: 'neptune4-pen',
  // reccomended max print size is 225x225, but physical dimensions are 235x235
  bedWidthMm: 235,
  bedHeightMm: 235,
  penOffsetX: 42,
  penOffsetY: 15.5,
  useServo: false,
  servoAngleUp: 0,
  servoAngleDown: 90,
  /** Z-hop while moving between strokes — keep small (pen is already at print height). */
  zPenUp: 1,
  /** Same Z as your slicer first layer — the height that already works for drawing. */
  zPenDown: 0.2,
  zDwellUpMs: 50,
  zDwellDownMs: 80,
  travelFeedMmMin: 6000,
  /** 50mm/s — confirmed safe via speed calibration chart, well under the 500mm/s rated max. */
  drawFeedMmMin: 3000,
  plotAccel: 500,
  /** Matches klipper-generator penUp() G0 Z… F3000 */
  zPenUpFeedMmMin: 3000,
  /** Matches klipper-generator penDown() G0 Z… F1200 */
  zPenDownFeedMmMin: 1200,
  /**
   * Estimate-only scale after physics model.
   * Tuned vs imported image plot: naive ~5:10, timed ~7:20 (no homing).
   */
  timingCalibration: 1.1,
  disableHeaters: true,
  disableFans: true,
  /** Top-left of printable area — head clear of top-right paper. */
  parkX: 0,
  parkY: 225,
  /** Retract head high before parking so the pen clears the paper (~10 cm). */
  parkZ: 100,
}

/**
 * Tape paper flush to the top-right bed corner (0 mm from right and back edges).
 * Portrait A5: long edge along Y, top-right of page at (225, 225).
 */
export const NEPTUNE4_PEN_PLACEMENT: PlotPlacement = {
  horizontal: 'right',
  vertical: 'back',
  insetX: 0,
  insetY: 0,
}
