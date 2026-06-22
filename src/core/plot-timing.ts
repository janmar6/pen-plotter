import type { MachineProfile, PlotMove } from './plot-model'

export type MoveTiming = {
  moveIndex: number
  durationSec: number
  cumulativeSec: number
}

function moveDistance(prev: PlotMove, move: PlotMove): number {
  return Math.hypot(move.x - prev.x, move.y - prev.y)
}

/** Trapezoidal or triangular move time with acceleration cap (accel in mm/s²). */
export function moveTimeSec(distanceMm: number, feedMmMin: number, accelMmS2: number): number {
  if (distanceMm <= 0) return 0
  if (feedMmMin <= 0) return 0

  const vMax = feedMmMin / 60
  if (accelMmS2 <= 0) return (distanceMm / feedMmMin) * 60

  const dToVMax = (vMax * vMax) / accelMmS2
  if (distanceMm >= 2 * dToVMax) {
    const tRamp = vMax / accelMmS2
    return 2 * tRamp + (distanceMm - 2 * dToVMax) / vMax
  }

  const vPeak = Math.sqrt(distanceMm * accelMmS2)
  return (2 * vPeak) / accelMmS2
}

function zTravelSec(zFrom: number, zTo: number, feedMmMin: number): number {
  const dist = Math.abs(zTo - zFrom)
  if (dist <= 0 || feedMmMin <= 0) return 0
  return (dist / feedMmMin) * 60
}

function penChangeOverheadSec(
  move: PlotMove,
  prevPen: 'up' | 'down',
  profile: MachineProfile,
): number {
  let sec = 0
  const zHop = Math.abs(profile.zPenUp - profile.zPenDown)

  if (move.pen === 'up' && prevPen !== 'up') {
    sec += profile.zDwellUpMs / 1000
    sec += zTravelSec(profile.zPenDown, profile.zPenUp, profile.zPenUpFeedMmMin)
  }
  if (move.pen === 'down' && prevPen !== 'down') {
    sec += profile.zDwellDownMs / 1000
    sec += zTravelSec(profile.zPenUp, profile.zPenDown, profile.zPenDownFeedMmMin)
  }
  if (move.dwell) {
    sec += profile.zDwellDownMs / 1000
  }
  return sec
}

/**
 * Estimate plot duration from the move list (excludes header, park, and homing G-code).
 *
 * XY: acceleration-limited move time at plotAccel and commanded feed.
 * Pen changes: dwell + Z-hop (matches klipper-generator pen up/down).
 * Final total is scaled by profile.timingCalibration (estimate-only).
 */
export function computeMoveTimings(
  moves: PlotMove[],
  profile: MachineProfile,
): { timings: MoveTiming[]; totalSec: number } {
  const timings: MoveTiming[] = []
  let cumulativeSec = 0
  let prevPen: 'up' | 'down' = 'up'
  const calibration = profile.timingCalibration > 0 ? profile.timingCalibration : 1

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]
    let durationSec = penChangeOverheadSec(move, prevPen, profile)

    if (i > 0) {
      const dist = moveDistance(moves[i - 1], move)
      const feed =
        move.feed ??
        (move.pen === 'down' ? profile.drawFeedMmMin : profile.travelFeedMmMin)
      durationSec += moveTimeSec(dist, feed, profile.plotAccel)
    }

    durationSec *= calibration
    cumulativeSec += durationSec
    timings.push({ moveIndex: i, durationSec, cumulativeSec })
    prevPen = move.pen
  }

  return { timings, totalSec: cumulativeSec }
}

/** Last move index whose cumulative time is at or before targetSec. */
export function moveIndexForTime(timings: MoveTiming[], targetSec: number): number {
  if (timings.length === 0) return 0
  let best = 0
  for (const t of timings) {
    if (t.cumulativeSec <= targetSec) best = t.moveIndex
    else break
  }
  return best
}

export function interpolatePositionAtTime(
  moves: PlotMove[],
  timings: MoveTiming[],
  timeSec: number,
  segments?: Array<{ x1: number; y1: number; x2: number; y2: number; pen: 'up' | 'down'; moveIndex: number }>,
): { x: number; y: number; pen: 'up' | 'down' } | null {
  if (moves.length === 0) return null

  if (segments && segments.length > 0) {
    for (const seg of segments) {
      const endTime = timings[seg.moveIndex]?.cumulativeSec ?? 0
      const startTime =
        seg.moveIndex > 0 ? timings[seg.moveIndex - 1]?.cumulativeSec ?? 0 : 0
      if (timeSec > endTime) continue
      const span = endTime - startTime
      const t = span > 0 ? Math.max(0, Math.min(1, (timeSec - startTime) / span)) : 1
      return {
        x: seg.x1 + (seg.x2 - seg.x1) * t,
        y: seg.y1 + (seg.y2 - seg.y1) * t,
        pen: seg.pen,
      }
    }
    const last = moves[moves.length - 1]
    return { x: last.x, y: last.y, pen: last.pen }
  }

  const idx = moveIndexForTime(timings, timeSec)
  const move = moves[idx]
  if (idx === 0 || timeSec <= 0) {
    return { x: move.x, y: move.y, pen: move.pen }
  }

  const cum = timings[idx]?.cumulativeSec ?? 0
  const prevCum = timings[idx - 1]?.cumulativeSec ?? 0
  const moveDur = cum - prevCum
  if (moveDur <= 0) {
    return { x: move.x, y: move.y, pen: move.pen }
  }

  const t = Math.max(0, Math.min(1, (timeSec - prevCum) / moveDur))
  const prev = moves[idx - 1]
  return {
    x: prev.x + (move.x - prev.x) * t,
    y: prev.y + (move.y - prev.y) * t,
    pen: move.pen,
  }
}

export function formatPlotDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '0s'
  const total = Math.round(totalSec)
  if (total < 60) return `${total}s`
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m`
  if (s === 0) return `${m}m`
  return `${m}m ${s}s`
}

export function formatLayerDuration(sec: number): string {
  if (sec < 1) return '<1s'
  if (sec < 60) return `${Math.round(sec)}s`
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return s === 0 ? `${m}m` : `${m}m ${s}s`
}

/** Compact clock for the timeline playhead. */
export function formatScrubTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  if (sec < 60) return `${sec.toFixed(1)}s`
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
