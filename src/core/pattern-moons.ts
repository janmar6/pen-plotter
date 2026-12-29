import { arc } from './draw-shapes'
import { lettering } from './lettering'
import { clipToPage } from './pattern-tools'
import type { Point } from './scene-model'
import { moon } from './sky'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The dark part of the Moon as lines, up to the curved edge of the light. */
export function shadedMoon(x: number, y: number, r: number, phase: number, spacing: number, isSouth: boolean): Point[][] {
  const paths = [arc(x, y, r)]
  const edge = Math.cos(phase * Math.PI * 2)
  const flip = isSouth ? -1 : 1
  const count = Math.max(2, Math.round((r * 2) / spacing))
  let isBack = false
  // One zigzag per moon, so the pen is lifted only once.
  let zigzag: Point[] = []
  for (let i = 1; i < count; i++) {
    const dy = -r + (r * 2 * i) / count
    const half = Math.sqrt(r * r - dy * dy) - 0.05
    const [from, to] = phase < 0.5 ? [-half, half * edge] : [-half * edge, half]
    if (to - from < 0.12) {
      if (zigzag.length > 1) paths.push(zigzag)
      zigzag = []
      continue
    }
    const ends = [from, to].map((dx) => ({ x: x + dx * flip, y: y + dy }))
    zigzag.push(...(isBack ? ends.reverse() : ends))
    isBack = !isBack
  }
  if (zigzag.length > 1) paths.push(zigzag)
  return paths
}

/** Every night of a year with the Moon as it really looks. */
export function moonCalendar(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const isTall = height >= width
  const titleRoom = Math.min(width, height) * 0.13
  const year = Math.round(v.year)
  const letter = Math.min(width, height) * 0.02
  // Months across and days down on a tall page; the other way round on a wide one.
  const [left, top] = [letter * (isTall ? 2.6 : 6), titleRoom + letter * 2.4]
  const [across, down] = isTall ? [12, 31] : [31, 12]
  const [stepX, stepY] = [(width - left) / across, (height - top) / down]
  const r = Math.min(stepX, stepY) * 0.5 * (v.size / 100)

  paths.push(...lettering(texts.title || String(year), { x: width / 2, y: titleRoom * 0.55, size: titleRoom * 0.5, align: 'middle', maxWidth: width * 0.9, font: 'script' }))
  for (let month = 0; month < 12; month++) {
    const name = MONTHS[month].slice(0, 3).toUpperCase()
    const middle = month + 0.5
    if (isTall) paths.push(...lettering(name, { x: left + middle * stepX, y: top - letter, size: letter, align: 'middle', spacing: 0.15 }))
    else paths.push(...lettering(name, { x: 0, y: top + middle * stepY + letter / 2, size: letter * 1.2, spacing: 0.15 }))
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    for (let day = 1; day <= days; day++) {
      const [column, row] = isTall ? [month, day - 1] : [day - 1, month]
      const [x, y] = [left + (column + 0.5) * stepX, top + (row + 0.5) * stepY]
      const { phase } = moon(new Date(Date.UTC(year, month, day, 21)))
      paths.push(...shadedMoon(x, y, r, phase, v.shade, v.south > 0))
      // Rays around the night that's closest to full.
      const off = (d: number) => Math.abs(moon(new Date(Date.UTC(year, month, day + d, 21))).phase - 0.5)
      if (v.full && off(0) < 0.05 && off(0) <= off(-1) && off(0) < off(1)) {
        const reach = Math.min(Math.min(stepX, stepY) * 0.5 - 0.1, r * 1.45)
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6
          paths.push([r * 1.12, reach].map((far) => ({ x: x + Math.cos(a) * far, y: y + Math.sin(a) * far })))
        }
      }
    }
  }
  for (let day = 1; day <= 31; day++) {
    if (isTall) paths.push(...lettering(String(day), { x: letter * 1.6, y: top + (day - 0.5) * stepY + letter / 2, size: letter, align: 'right' }))
    else paths.push(...lettering(String(day), { x: left + (day - 0.5) * stepX, y: top - letter, size: letter, align: 'middle' }))
  }
  return clipToPage(paths, width, height)
}
