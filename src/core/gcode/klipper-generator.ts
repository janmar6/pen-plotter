import type { MachineProfile, PlotPlan } from '../plot-model'

function fmt(n: number, digits = 3): string {
  return n.toFixed(digits)
}

function penUp(profile: MachineProfile): string[] {
  if (profile.useServo) {
    return [
      `SET_SERVO SERVO=pen ANGLE=${profile.servoAngleUp}`,
      `G4 P${profile.zDwellUpMs}`,
    ]
  }
  return [`G0 Z${fmt(profile.zPenUp)} F3000`, `G4 P${profile.zDwellUpMs}`]
}

function penDown(profile: MachineProfile): string[] {
  if (profile.useServo) {
    return [
      `SET_SERVO SERVO=pen ANGLE=${profile.servoAngleDown}`,
      `G4 P${profile.zDwellDownMs}`,
    ]
  }
  return [`G0 Z${fmt(profile.zPenDown)} F1200`, `G4 P${profile.zDwellDownMs}`]
}

function header(profile: MachineProfile, jobName: string): string[] {
  const lines = [
    `; Pen plot — ${jobName}`,
    `; Machine profile: ${profile.name}`,
    '; --- plot start ---',
  ]

  if (profile.disableHeaters) {
    lines.push('M140 S0', 'M104 S0')
  }
  if (profile.disableFans) {
    lines.push('M106 S0', 'M107')
  }

  lines.push(
    `SET_VELOCITY_LIMIT ACCEL=${profile.plotAccel} ACCEL_TO_DECEL=${profile.plotAccel}`,
    'G90',
    'G21',
    ...penUp(profile),
  )

  return lines
}

function footer(profile: MachineProfile): string[] {
  const lines: string[] = ['; --- plot end ---', ...penUp(profile)]

  if (profile.parkZ > 0) {
    lines.push(
      `; Retract Z — head clear of paper`,
      `G0 Z${fmt(profile.parkZ)} F3000`,
    )
  }

  lines.push(
    `; Park top-left — head out of the way`,
    `G0 X${fmt(profile.parkX)} Y${fmt(profile.parkY)} F${profile.travelFeedMmMin}`,
    ...(profile.disableHeaters ? ['M140 S0', 'M104 S0'] : []),
    ...(profile.disableFans ? ['M106 S0'] : []),
  )

  return lines
}

export function generateKlipperGcode(
  plan: PlotPlan,
  profile: MachineProfile,
  jobName = 'plot',
): string {
  const lines: string[] = [...header(profile, jobName)]

  if (plan.warnings.length > 0) {
    for (const w of plan.warnings) {
      lines.push(`; WARNING: ${w}`)
    }
  }

  let penState: 'up' | 'down' = 'up'

  for (const move of plan.moves) {
    if (move.pen === 'up' && penState !== 'up') {
      lines.push(...penUp(profile))
      penState = 'up'
    }
    if (move.pen === 'down' && penState !== 'down') {
      lines.push(...penDown(profile))
      penState = 'down'
    }

    const cmd = move.pen === 'down' ? 'G1' : 'G0'
    const feed = move.feed ?? (move.pen === 'down' ? profile.drawFeedMmMin : profile.travelFeedMmMin)
    lines.push(`${cmd} X${fmt(move.x)} Y${fmt(move.y)} F${Math.round(feed)}`)
    if (move.dwell) {
      lines.push(`G4 P${profile.zDwellDownMs}`)
    }
  }

  lines.push(...footer(profile))
  return lines.join('\n') + '\n'
}
