import type { LineArtProcessInput } from './line-art'
import { sampleCompositedLuminance } from './line-art-pixels'
import { resizeField } from './photo-regions'
import type { LineArtSettings, Point } from './scene-model'
import { hatchLines, TONE_SKIP, waveLines, type ToneArea } from './tone-lines'

type Masks = { width: number; height: number; suppress: Float32Array | null; boost: Float32Array | null; cut: Float32Array | null; clear: Uint8Array | null }

/** Wavy or hatch lines over the photo, in mm from its top left corner. */
export function toneLines(image: ImageData, input: LineArtProcessInput & { settings: LineArtSettings }, masks: Masks): Point[][] {
  const { widthMm, heightMm, contrast, brightness, invert, settings } = input
  const cols = Math.max(8, Math.round(settings.toneDetail))
  const rows = Math.max(8, Math.round((cols * image.height) / image.width))
  const light = sampleCompositedLuminance(image.data, image.width, image.height, cols, rows)
  const ink = light.map((v) => {
    const adjusted = Math.max(0, Math.min(255, (v - 128) * contrast + 128 + brightness))
    return invert ? adjusted : 255 - adjusted
  })
  // Finer than the grid, so a cut follows its outline.
  const { width, height, suppress, boost, cut, clear } = masks
  const field = resizeField({ width: cols, height: rows, values: ink }, width, height)
  const strength = input.maskSuppressStrength ?? 1
  const eager = Math.max(1, input.boost?.sensitivity ?? 2)
  for (let i = 0; i < field.length; i++) {
    if (boost && boost[i] > 0) field[i] = 255 * (field[i] / 255) ** (1 / (1 + (eager - 1) * boost[i]))
    if (suppress && suppress[i] > 0) field[i] *= Math.max(0, 1 - suppress[i] * strength)
    if ((cut && cut[i] > 0.5) || clear?.[i]) field[i] = 0
    // Fewer lines means none where it is painted fully, also of the flat ones between waves.
    if (suppress && suppress[i] * strength > 0.95) field[i] = 0
  }
  const area: ToneArea = {
    x: 0,
    y: 0,
    widthMm,
    heightMm,
    toneAt: (x, y) => {
      const px = Math.min(width - 1, Math.max(0, Math.floor((x / widthMm) * width)))
      const py = Math.min(height - 1, Math.max(0, Math.floor((y / heightMm) * height)))
      return field[py * width + px]
    },
  }
  return settings.tone === 'wave' ? waveLines(area, settings.toneSpacing, TONE_SKIP) : hatchLines(area, settings.toneDirection, TONE_SKIP, Math.max(0.4, settings.toneSpacing))
}
