import { arc, box, line } from './draw-shapes'
import { lettering } from './lettering'
import { clipToPage } from './pattern-tools'
import type { Point } from './scene-model'

/** Millimetres from one key to the next on nearly every mechanical keyboard. */
const PITCH = 19.05

const LETTERS = {
  QWERTY: ['Q W E R T Y U I O P', 'A S D F G H J K L ;', 'Z X C V B N M , . /', "- = [ ] '"],
  Colemak: ['Q W F P G J L U Y ;', 'A R S T D H N E I O', 'Z X C V B K M , . /', "- = [ ] '"],
  Dvorak: ["' , . P Y F G C R L", 'A O E U I D H T N S', '; Q J K X B M W V Z', '[ ] / = -'],
}
export const KEY_SETS = Object.keys(LETTERS) as (keyof typeof LETTERS)[]

/** Rows of keys as "label:width"; a name of "" with a width is a gap. */
function layoutRows(kind: number, set: keyof typeof LETTERS): string[][] {
  const [top, home, low, signs] = LETTERS[set].map((row) => row.split(' '))
  const numbers = '1 2 3 4 5 6 7 8 9 0'.split(' ')
  const main = [
    ['`', ...numbers, signs[0], signs[1], 'Backspace:2'],
    ['Tab:1.5', ...top, signs[2], signs[3], '\\:1.5'],
    ['Caps:1.75', ...home, signs[4], 'Enter:2.25'],
    ['Shift:2.25', ...low, 'Shift:2.75'],
    ['Ctrl:1.25', 'Win:1.25', 'Alt:1.25', 'Space:6.25', 'Alt:1.25', 'Win:1.25', 'Fn:1.25', 'Ctrl:1.25'],
  ]
  if (kind === 0) return [['Esc', ...main[0].slice(1)], ...main.slice(1)]
  if (kind === 1) {
    return [
      ['Esc', ...main[0].slice(1), 'Home'],
      [...main[1], 'PgUp'],
      [...main[2], 'PgDn'],
      ['Shift:2.25', ...low, 'Shift:1.75', '^', 'End'],
      ['Ctrl:1.25', 'Win:1.25', 'Alt:1.25', 'Space:6.25', 'Alt', 'Fn', 'Ctrl', '<', 'v', '>'],
    ]
  }
  const functions = ['Esc', ':1', 'F1', 'F2', 'F3', 'F4', ':0.5', 'F5', 'F6', 'F7', 'F8', ':0.5', 'F9', 'F10', 'F11', 'F12']
  const cluster = [
    [...functions, ':0.25', 'PrtSc', 'ScrLk', 'Pause'],
    [...main[0], ':0.25', 'Ins', 'Home', 'PgUp'],
    [...main[1], ':0.25', 'Del', 'End', 'PgDn'],
    main[2],
    [...main[3], ':1.25', '^'],
    [...main[4], ':0.25', '<', 'v', '>'],
  ]
  if (kind === 2) return cluster
  const pad = [[], ['Num', '/', '*', '-'], ['7', '8', '9', '+'], [':3.5', '4', '5', '6', ','], [':1.25', '1', '2', '3', '='], ['0:2', '.', 'Ent']]
  return cluster.map((row, i) => [...row, ...(i > 0 && i !== 3 && i !== 4 ? [':0.25'] : []), ...pad[i]])
}

export const BOARDS = ['60 %', '65 %', 'Tenkeyless', 'Full size']

const rounded = (x: number, y: number, w: number, h: number, r: number): Point[] => {
  const q = Math.PI / 2
  const path = [
    ...arc(x + w - r, y + r, r, -q, 0),
    ...arc(x + w - r, y + h - r, r, 0, q),
    ...arc(x + r, y + h - r, r, q, q * 2),
    ...arc(x + r, y + r, r, q * 2, q * 3),
  ]
  return [...path, path[0]]
}

/** A mechanical keyboard as a drawing for the workshop, with one switch taken apart. */
export function keyboardDrawing(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const rows = layoutRows(Math.round(v.board), KEY_SETS[Math.round(v.letters)] ?? 'QWERTY')
  const size = Math.max(1.5, Math.min(width, height) * 0.0165)
  const measure = (row: string[]) => row.reduce((sum, key) => sum + Number(/:([\d.]+)$/.exec(key)?.[1] ?? 1), 0)
  const across = Math.max(...rows.map(measure))
  const text = (words: string, x: number, y: number, s = size, align: 'left' | 'middle' | 'right' = 'middle', maxWidth?: number, angle?: number) =>
    paths.push(...lettering(words, { x, y, size: s, align, maxWidth, angle }))

  // Frame and title block.
  paths.push(box(0, 0, width, height))
  const pad = size * 2.4
  const block = { w: Math.min(width * 0.62, 100), h: size * 9 }
  const blockY = height - block.h

  /** A size with arrows, along the bottom or up the side. */
  const dimension = (a: number, b: number, at: number, label: string, isUpright = false) => {
    const p = (along: number, off = 0) => (isUpright ? { x: at + off, y: along } : { x: along, y: at + off })
    const middle = (a + b) / 2
    const strokes = lettering(label, { x: 0, y: 0, size, align: 'middle' })
    const half = Math.max(...strokes.flat().map((q) => q.x), 0) + size * 0.6
    const fits = (b - a) / 2 > half + size
    paths.push(...(fits ? [[p(a), p(middle - half)], [p(middle + half), p(b)]] : [[p(a), p(b)]]))
    for (const [end, way] of [[a, 1], [b, -1]]) paths.push([p(end + way * size * 0.9, -size * 0.28), p(end), p(end + way * size * 0.9, size * 0.28)])
    const place = fits ? middle : b + half + size * 0.4
    if (isUpright) text(label, at + size / 2, place, size, 'middle', undefined, -Math.PI / 2)
    else text(label, place, at + size / 2)
  }

  const bezel = 0.45
  const isWide = width > height
  const scale = Math.min((width - pad * 2 - size * 7) / ((across + bezel * 2) * PITCH), (height * (isWide ? 0.4 : 0.42)) / ((rows.length + bezel * 2) * PITCH))
  const u = PITCH * scale
  const [boardW, boardH] = [(across + bezel * 2) * u, (rows.length + bezel * 2) * u]
  const [bx, by] = [(width - boardW + size * 5) / 2, pad + size * 7]
  paths.push(rounded(bx, by, boardW, boardH, u * 0.35), rounded(bx + u * 0.22, by + u * 0.22, boardW - u * 0.44, boardH - u * 0.44, u * 0.2))
  rows.forEach((row, j) => {
    let x = bx + bezel * u
    const y = by + (bezel + j) * u
    for (const key of row) {
      const [, name, wide] = /^(.*?)(?::([\d.]+))?$/.exec(key) ?? []
      const w = Number(wide ?? 1) * u
      if (name) {
        const gap = 0.045 * u
        paths.push(rounded(x + gap, y + gap, w - gap * 2, u - gap * 2, u * 0.1))
        // The top of the cap is smaller and sits a little to the back.
        const [ix, iy, iw, ih] = [x + u * 0.16, y + u * 0.1, w - u * 0.32, u * 0.68]
        paths.push(rounded(ix, iy, iw, ih, u * 0.12))
        const arrow = { '^': -Math.PI / 2, v: Math.PI / 2, '<': Math.PI, '>': 0 }[name]
        const [cx, cy] = [ix + iw / 2, iy + ih / 2]
        if (arrow !== undefined) {
          const r = u * 0.15
          paths.push([0, 2.4, -2.4, 0].map((a) => ({ x: cx + Math.cos(arrow + a) * r, y: cy + Math.sin(arrow + a) * r })))
        } else if (name === 'Space') {
          if (texts.space) text(texts.space, cx, cy + u * 0.12, u * 0.24, 'middle', iw * 0.8)
        } else {
          const s = name.length === 1 ? u * 0.3 : u * 0.2
          if (s > 0.7) text(name, cx, cy + s / 2, s, 'middle', iw * 0.8)
        }
      }
      x += w
    }
  })
  dimension(bx, bx + boardW, by - size * 5, ((across + bezel * 2) * PITCH).toFixed(1))
  for (const x of [bx, bx + boardW]) paths.push(line(x, by - size * 0.6, x, by - size * 5.8))
  dimension(by, by + boardH, bx - size * 2.6, ((rows.length + bezel * 2) * PITCH).toFixed(1), true)
  for (const y of [by, by + boardH]) paths.push(line(bx - size * 0.6, y, bx - size * 3.4, y))
  // From the middle of one key to the middle of the next.
  const below = by + boardH
  const keyX = bx + (bezel + (v.board < 2 ? 1.5 : 2.5)) * u
  for (const x of [keyX, keyX + u]) paths.push(line(x, by + (bezel + 0.04) * u, x, by - size * 3))
  dimension(keyX, keyX + u, by - size * 2.2, PITCH.toFixed(2))

  // From the side: a wedge with the rows of caps on it.
  const lower = below + size * 3.5
  const room = blockY - lower - size * 3
  const sideScale = Math.min((width * 0.4) / ((rows.length + 1) * PITCH), (room * (isWide ? 0.6 : 0.34)) / 46)
  const s = sideScale
  const deep = (rows.length + bezel * 2) * PITCH
  const tilt = (v.tilt * Math.PI) / 180
  const sx = width - pad - deep * s - size * 4
  const floor = lower + size * 2 + (deep * Math.sin(tilt) + 32) * s
  const tip = (along: number, up: number) => ({
    x: sx + (along * Math.cos(tilt) - up * -Math.sin(tilt) * -1) * s,
    y: floor - 9 * s - (along * Math.sin(tilt) + up * Math.cos(tilt)) * s,
  })
  paths.push([{ x: sx, y: floor }, tip(0, 0), tip(0, 9), tip(deep, 9), tip(deep, 0), { x: tip(deep, 0).x, y: floor }, { x: sx, y: floor }])
  for (let i = 0; i < rows.length; i++) {
    const from = (bezel + i) * PITCH + 0.6
    // Each row's cap has its own height and slant.
    const up = [9.5, 7.6, 7.2, 8, 9.2, 9.2][i] ?? 9
    const lean = [1.6, 0.6, -0.2, -1, -1.8, -1.8][i] ?? 0
    paths.push([tip(from, 10.5), tip(from + 3, 10.5 + up - lean), tip(from + PITCH - 4.2, 10.5 + up + lean), tip(from + PITCH - 1.2, 10.5), tip(from, 10.5)])
  }
  text('SIDE VIEW', sx + (deep * s) / 2, floor + size * 4.6)
  dimension(sx, tip(deep, 0).x, floor + size * 1.8, (deep * Math.cos(tilt)).toFixed(1))
  const reach = deep * s * 0.55
  if (v.tilt > 0) {
    text(`${v.tilt.toFixed(0)}°`.replace('°', ' DEG'), sx - size * 0.8, floor - 18 * s + size * 0.5, size, 'right')
    paths.push(arc(sx, floor - 18 * s, reach, -tilt, 0), line(sx, floor - 18 * s, sx + reach * 1.08, floor - 18 * s))
  }

  // One switch, taken apart along its axis; on its side when the page is wide.
  const k = isWide ? Math.min((sx - pad * 3 - size * 6) / 92, (room - size * 4) / 27) : Math.min((room * 0.98) / 92, (width * 0.3) / 34)
  const at = (px: number, py: number): Point =>
    isWide ? { x: pad * 1.5 + py * k, y: lower + (13 + px) * k } : { x: pad + width * 0.2 + px * k, y: lower + py * k }
  const stroke = (...points: number[][]) => paths.push(points.map(([px, py]) => at(px, py)))
  const mirror = (points: number[][]) => stroke(...points, ...[...points].reverse().map(([px, py]) => [-px, py]), points[0])
  const block4 = (px: number, py: number, w: number, h: number) => stroke([px, py], [px + w, py], [px + w, py + h], [px, py + h], [px, py])
  // Cap, with the cross that takes the stem shown dashed.
  mirror([[6, 0], [9, 11]])
  for (const px of [-2.7, 2.7]) for (let py = 4; py < 11; py += 1.8) stroke([px, py], [px, Math.min(11, py + 1.1)])
  // Stem.
  mirror([[0.65, 19], [0.65, 22.6], [2.7, 22.6], [2.7, 25], [3.6, 25], [3.6, 32], [1.4, 32], [1.4, 36]])
  stroke([-2.7, 25], [2.7, 25])
  // Top housing.
  mirror([[3.9, 41], [5.6, 41], [7.8, 47.5], [7.8, 49]])
  block4(-3.9, 41, 7.8, 3)
  stroke([-7.8, 47.5], [7.8, 47.5])
  // Spring.
  stroke(...Array.from({ length: 181 }, (_, i) => {
    const a = (i / 180) * Math.PI * 18
    return [Math.cos(a) * 2.2, 53.5 + (i / 180) * 12 + Math.sin(a) * 0.35]
  }))
  // Bottom housing with its pins.
  mirror([[7.8, 70], [7.8, 71.2], [6.9, 71.2], [6.9, 76.5], [2, 76.5], [2, 79.8]])
  stroke([-6.9, 71.2], [6.9, 71.2])
  block4(-5, 76.5, 0.9, 3.4)
  block4(4.1, 76.5, 0.9, 3.4)
  // Circuit board.
  for (const [from, to] of [[-12, -2.4], [2.4, 12]]) {
    block4(from, 85, to - from, 1.8)
    for (let px = from + 1; px < to; px += 1.3) stroke([px, 86.8], [Math.min(to, px + 1), 85.4])
  }
  // The axis: short dashes.
  for (const [a, b] of [[12.4, 18], [37, 40.4], [50, 53], [66, 69.4], [80.6, 88.5]]) {
    for (let py = a; py < b; py += 2.6) stroke([0, py], [0, Math.min(b, py + 1.7)])
  }
  const names = [[5.5, 7.5, 'KEYCAP'], [28, 3.6, 'STEM'], [45, 7, 'TOP HOUSING'], [59.5, 2.6, 'SPRING'], [74, 6.9, 'BOTTOM HOUSING'], [86, 12, 'PCB']] as const
  const r = size * 1.05
  names.forEach(([py, px, name], i) => {
    const [from, to] = [at(px, py), at(15, py)]
    const middle = isWide ? { x: to.x, y: to.y + r } : { x: to.x + r, y: to.y }
    paths.push([from, to], arc(middle.x, middle.y, r))
    text(String(i + 1), middle.x, middle.y + size * 0.45, size * 0.9)
    if (!isWide) text(name, middle.x + r + size * 0.7, middle.y + size * 0.5, size, 'left')
    // Beside the title block there's room for a list instead.
    else text(`${i + 1}  ${name}`, pad + (i % 3) * (width - block.w - pad * 1.5) * 0.33, blockY + block.h * (i < 3 ? 0.4 : 0.75), size, 'left', (width - block.w) * 0.28)
  })

  // Title block.
  const x0 = width - block.w
  paths.push(box(x0, blockY, block.w, block.h), line(x0, blockY + block.h * 0.55, width, blockY + block.h * 0.55), line(x0 + block.w * 0.62, blockY, x0 + block.w * 0.62, height))
  text(texts.title.toUpperCase(), x0 + block.w * 0.31, blockY + block.h * 0.38, size * 1.9, 'middle', block.w * 0.56)
  text(`${BOARDS[Math.round(v.board)] ?? ''}   ${rows.flat().filter((key) => !key.startsWith(':')).length} KEYS   ${KEY_SETS[Math.round(v.letters)] ?? ''}`.toUpperCase(), x0 + block.w * 0.31, blockY + block.h * 0.86, size, 'middle', block.w * 0.56)
  text(texts.owner.toUpperCase(), x0 + block.w * 0.81, blockY + block.h * 0.36, size, 'middle', block.w * 0.34)
  text(`SCALE 1:${(1 / scale).toFixed(1)}   MM`, x0 + block.w * 0.81, blockY + block.h * 0.86, size, 'middle', block.w * 0.34)
  return clipToPage(paths, width, height)
}
