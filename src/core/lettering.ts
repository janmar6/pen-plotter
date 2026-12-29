import { estimateTextWidth, type HersheyFontId, textToPaths } from '@/fonts/hershey'
import type { Point } from './scene-model'

export type Lettering = {
  /** Where the text starts, is centred or ends, on its baseline. */
  x: number
  y: number
  size: number
  align?: 'left' | 'middle' | 'right'
  /** Text wider than this is made smaller. */
  maxWidth?: number
  font?: HersheyFontId
  /** Extra room between letters, as a share of the size. */
  spacing?: number
  /** Turned clockwise around its starting point, in radians. */
  angle?: number
}

/** One line of text as pen strokes, placed by its baseline. */
export function lettering(text: string, options: Lettering): Point[][] {
  const { x, y, align = 'left', maxWidth = Infinity, font = 'sans', spacing = 0, angle = 0 } = options
  const letters = [...text]
  const widthAt = (size: number) =>
    letters.reduce((sum, letter) => sum + estimateTextWidth(letter, size, font) + spacing * size, -spacing * size)
  let { size } = options
  if (widthAt(size) > maxWidth) size *= maxWidth / widthAt(size)
  let at = align === 'left' ? 0 : align === 'middle' ? -widthAt(size) / 2 : -widthAt(size)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const paths: Point[][] = []
  for (const letter of letters) {
    // The capital on the line above fixes the height, whatever the letter looks like.
    const strokes = textToPaths(`H\n${letter}`, size, 3, false, font).slice(textToPaths('H', size, 3, false, font).length)
    for (const stroke of strokes) {
      paths.push(
        stroke.map((p) => {
          const [dx, dy] = [p.x + at, p.y - size * 4]
          return { x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos }
        }),
      )
    }
    at += estimateTextWidth(letter, size, font) + spacing * size
  }
  return paths
}
