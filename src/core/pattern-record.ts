import { estimateTextWidth } from '@/fonts/hershey'
import { arc } from './draw-shapes'
import { lettering } from './lettering'
import { clipToPage } from './pattern-tools'
import type { Point } from './scene-model'

/** A record whose groove is the words of the song, in one long spiral. */
export function lyricRecord(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const caption = texts.title || texts.artist ? Math.min(height * 0.2, 34) : 0
  const r = Math.min(width, height - caption) / 2 - 0.5
  const [cx, cy] = [width / 2, r + 0.5 + Math.max(0, height - caption - r * 2 - 1) * 0.45]
  const label = r * (v.label / 100)
  const [outside, inside] = [r * 0.965, label + r * 0.05]
  const words = `${texts.lyrics.split(/\s*\n\s*/).filter(Boolean).join('  /  ')}   *   `

  // One round of the spiral moves in by one line of text.
  const measure = (size: number) => [...words].reduce((sum, c) => sum + estimateTextWidth(c, size, 'sans') + size * 0.16, 0)
  const roomAt = (size: number) => (Math.PI * (outside ** 2 - inside ** 2)) / (size * v.spacing)
  const needed = measure(1)
  // The words fill the record exactly once, or repeat when that would make them too big.
  const largest = v.largest
  let repeats = 1
  let size = Math.sqrt((Math.PI * (outside ** 2 - inside ** 2)) / (v.spacing * needed))
  if (size > largest) {
    repeats = Math.max(1, Math.round(roomAt(largest) / (needed * largest)))
    size = Math.min(largest, Math.sqrt((Math.PI * (outside ** 2 - inside ** 2)) / (v.spacing * needed * repeats)))
  }
  size = Math.max(size, 0.9)
  const pitch = size * v.spacing
  let angle = -Math.PI / 2
  let radius = outside - size
  const text = words.repeat(repeats).trimEnd()
  for (const letter of text) {
    if (radius < inside) break
    const wide = estimateTextWidth(letter, size, 'sans')
    const step = (wide + size * 0.16) / radius
    const turn = angle + step / 2
    if (letter !== ' ') {
      const middle = { x: cx + Math.cos(turn) * radius, y: cy + Math.sin(turn) * radius }
      paths.push(...lettering(letter, { ...middle, size, align: 'middle', angle: turn + Math.PI / 2 }))
    }
    angle += step
    radius -= (pitch * step) / (Math.PI * 2)
  }

  paths.push(arc(cx, cy, r), arc(cx, cy, r - 0.7))
  for (const k of [1, 0.965, 0.5]) paths.push(arc(cx, cy, label * k))
  paths.push(arc(cx, cy, Math.max(0.8, r * 0.025)))
  const small = label * 0.17
  // Names on the label follow its curve, above and below the hole.
  const curved = (words: string, at: number, isTop: boolean, letterSize: number) => {
    const letters = [...words.toUpperCase()]
    const spaced = (s: number) => letters.reduce((sum, c) => sum + estimateTextWidth(c, s, 'sans') + s * 0.25, 0)
    const fitted = Math.min(letterSize, (letterSize * at * Math.PI * 0.85) / Math.max(1e-6, spaced(letterSize)))
    let a = isTop ? -Math.PI / 2 - spaced(fitted) / at / 2 : Math.PI / 2 + spaced(fitted) / at / 2
    const base = isTop ? at - fitted / 2 : at + fitted / 2
    for (const c of letters) {
      const step = (estimateTextWidth(c, fitted, 'sans') + fitted * 0.25) / at
      const turn = isTop ? a + step / 2 : a - step / 2
      paths.push(...lettering(c, { x: cx + Math.cos(turn) * base, y: cy + Math.sin(turn) * base, size: fitted, align: 'middle', angle: turn + (isTop ? 1 : -1) * (Math.PI / 2) }))
      a += isTop ? step : -step
    }
  }
  if (texts.title) curved(texts.title, label * 0.74, true, small)
  if (texts.artist) curved(texts.artist, label * 0.74, false, small)
  if (caption) {
    const top = cy + r
    const room = height - top
    paths.push(...lettering(texts.title, { x: cx, y: top + room * 0.5, size: caption * 0.26, align: 'middle', maxWidth: width, font: 'script' }))
    paths.push(...lettering(texts.artist.toUpperCase(), { x: cx, y: top + room * 0.5 + caption * 0.24, size: caption * 0.1, align: 'middle', maxWidth: width, spacing: 0.35 }))
  }
  return clipToPage(paths, width, height)
}
