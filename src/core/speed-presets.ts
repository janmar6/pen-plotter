import type { MachineProfile } from './plot-model'

export type SpeedPresetId = 'turtle' | 'bunny'

export const SPEED_PRESETS: Record<SpeedPresetId, { label: string; icon: string; speedMmS: number }> = {
  turtle: { label: 'Turtle', icon: '🐢', speedMmS: 20 },
  bunny: { label: 'Bunny', icon: '🐇', speedMmS: 150 },
}

/** Overrides the profile's draw speed with a preset — leaves travel speed and accel untouched. */
export function applySpeedPreset(profile: MachineProfile, preset: SpeedPresetId | null): MachineProfile {
  if (!preset) return profile
  return { ...profile, drawFeedMmMin: SPEED_PRESETS[preset].speedMmS * 60 }
}
