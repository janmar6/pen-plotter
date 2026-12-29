import { arc, box } from './draw-shapes'
import { lettering } from './lettering'
import { Cover, isInside } from './pattern-cranes'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

export const EMBLEMS = ['Heart', 'Star', 'Crown', 'Paw']

const inOval = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1

const HEART = Array.from({ length: 80 }, (_, i) => {
  const t = (i / 80) * Math.PI * 2
  return [(Math.sin(t) ** 3 * 16) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 - 0.12]
})
const STAR = Array.from({ length: 10 }, (_, i) => [Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.42 : 1.05), -Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.42 : 1.05)])
const CROWN = [[-0.85, 0.65], [-1, -0.45], [-0.48, 0.05], [0, -0.8], [0.48, 0.05], [1, -0.45], [0.85, 0.65]]

/** Whether a spot is part of the emblem, which is about one across from its middle. */
const EMBLEM_AT = [
  (x: number, y: number) => isInside(HEART, x, y),
  (x: number, y: number) => isInside(STAR, x, y),
  (x: number, y: number) => isInside(CROWN, x, y),
  (x: number, y: number) =>
    inOval(x, y, 0, 0.42, 0.56, 0.46) || inOval(x, y, -0.72, -0.08, 0.2, 0.28) || inOval(x, y, -0.27, -0.52, 0.2, 0.3) || inOval(x, y, 0.27, -0.52, 0.2, 0.3) || inOval(x, y, 0.72, -0.08, 0.2, 0.28),
]

/** Play money in the style of real notes: guilloche rosettes, woven borders, and an emblem raised out of straight lines. */
export function banknote(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  // As many notes as fit under each other, all in the shape of a real one.
  const count = Math.max(1, Math.round(v.notes))
  const gap = 4
  const h = Math.min((height - gap * (count - 1)) / count, width / 1.9)
  const w = Math.min(width, h * 2.3)
  const spare = (height - h * count) / (count + 1)
  // The notes only differ in their numbers.
  const { paths: same, serial } = note(w, h, seed, v, texts)
  for (let i = 0; i < count; i++) {
    const [ox, oy] = [(width - w) / 2, count === 1 ? (height - h) / 2 : spare < gap ? i * (h + gap) : spare + i * (h + spare)]
    paths.push(...[...same, ...serial(i)].map((path) => path.map((p) => ({ x: p.x + ox, y: p.y + oy }))))
  }
  return clipToPage(paths, width, height)
}

function note(w: number, h: number, seed: number, v: Record<string, number>, texts: Record<string, string>) {
  const random = createRandom(seed)
  const pick = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
  const paths: Point[][] = []
  const cover = new Cover(w, h)
  const u = h / 60
  const write = (text: string, x: number, y: number, size: number, options: { align?: 'left' | 'middle' | 'right'; font?: 'sans' | 'script'; maxWidth?: number; spacing?: number; isClear?: boolean } = {}) => {
    const { isClear, ...rest } = options
    const strokes = lettering(text, { x, y, size, ...rest })
    paths.push(...strokes)
    const all = strokes.flat()
    if (!isClear || all.length === 0) return
    const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)]
    const room = 0.9 * u
    cover.addShape(box(Math.min(...xs) - room, Math.min(...ys) - room, Math.max(...xs) - Math.min(...xs) + room * 2, Math.max(...ys) - Math.min(...ys) + room * 2))
  }
  const behind = (path: Point[]) => paths.push(...cover.visible(path))
  /** A family of closed waves, each a little further round than the last. */
  const rosette = (cx: number, cy: number, r: number, inner: number, waves: number, lines: number, beat: number) => {
    for (let k = 0; k < lines; k++) {
      const shift = (k / lines) * Math.PI * 2
      behind(
        Array.from({ length: 361 }, (_, i) => {
          const a = (i / 360) * Math.PI * 2
          const swing = 0.5 + 0.5 * Math.sin(a * waves + shift) * (0.72 + 0.28 * Math.cos(a * beat))
          const d = r * (inner + (1 - inner) * swing)
          return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d }
        }),
      )
    }
  }

  const rim = 6 * u
  const value = texts.value.trim() || '1'
  // Corners: the value on a small rosette.
  const corners = [[rim + 2.6 * u, rim + 2.2 * u], [w - rim - 2.6 * u, rim + 2.2 * u], [rim + 2.6 * u, h - rim - 2.2 * u], [w - rim - 2.6 * u, h - rim - 2.2 * u]]
  for (const [x, y] of corners) {
    write(value, x, y + 1.9 * u, 3.8 * u, { align: 'middle', maxWidth: 7 * u })
    cover.addShape(arc(x, y, 4.4 * u))
    paths.push(arc(x, y, 4.4 * u))
  }
  for (const [x, y] of corners) {
    rosette(x, y, 7.4 * u, 0.62, 12, 6, 0)
    cover.addShape(arc(x, y, 7.4 * u))
  }

  // Left: the emblem in an oval, made of level lines that rise over it.
  const oval = { x: w * 0.235, y: h * 0.5, rx: h * 0.225, ry: h * 0.3 }
  const ring = (k: number) => arc(0, 0, 100).map((p) => ({ x: oval.x + (p.x / 100) * oval.rx * k, y: oval.y + (p.y / 100) * oval.ry * k }))
  const emblem = EMBLEM_AT[Math.round(v.emblem)] ?? EMBLEM_AT[0]
  const size = oval.rx * 0.78
  const raised = (x: number, y: number) => {
    // Smoothed by looking around: the edge becomes a slope.
    let sum = 0
    for (let i = 0; i < 40; i++) {
      const [a, r] = [i * 2.4, Math.sqrt((i + 0.5) / 40) * 0.2]
      if (emblem((x - oval.x) / size + Math.cos(a) * r, (y - oval.y) / size + Math.sin(a) * r)) sum++
    }
    return sum / 40
  }
  const pitch = Math.max(0.55, 1.35 - v.fineness / 110)
  for (let y = oval.y - oval.ry + pitch; y < oval.y + oval.ry; y += pitch) {
    const reach = oval.rx * Math.sqrt(Math.max(0, 1 - ((y - oval.y) / oval.ry) ** 2))
    const row = Array.from({ length: 141 }, (_, i) => {
      const x = oval.x + reach * (i / 70 - 1)
      return { x, y: y - raised(x, y) * pitch * 2.4 }
    })
    paths.push(row.filter((p) => inOval(p.x, p.y, oval.x, oval.y, oval.rx, oval.ry)))
    // Twice as many lines on the emblem itself, so it stands out dark.
    let part: Point[] = []
    for (const { x } of row) {
      if (emblem((x - oval.x) / size, (y + pitch / 2 - oval.y) / size)) part.push({ x, y: y + pitch / 2 - raised(x, y + pitch / 2) * pitch * 2.4 })
      else {
        if (part.length > 1) paths.push(part)
        part = []
      }
    }
  }
  for (const k of [1, 1.05]) paths.push(ring(k))
  cover.addShape(ring(1.05))
  for (let k = 0; k < 6; k++) {
    behind(
      Array.from({ length: 361 }, (_, i) => {
        const a = (i / 360) * Math.PI * 2
        const d = 1.14 + 0.09 * Math.sin(a * 28 + (k / 6) * Math.PI * 2)
        return { x: oval.x + Math.cos(a) * oval.rx * d, y: oval.y + Math.sin(a) * oval.ry * d }
      }),
    )
  }
  cover.addShape(ring(1.23))

  // Right: what it is worth, on the great rosette.
  const heart = { x: w * 0.655, y: h * 0.47 }
  const room = w * 0.44
  write(texts.bank, heart.x - w * 0.02, rim + 5.2 * u, 4.4 * u, { align: 'middle', maxWidth: room, isClear: true })
  write(value, heart.x, heart.y + 4.2 * u, 8.4 * u, { align: 'middle', maxWidth: 15 * u, isClear: true })
  write(texts.unit, heart.x, 47.6 * u, 5 * u, { align: 'middle', maxWidth: room, font: 'script', isClear: true })
  write(texts.promise, heart.x - w * 0.02, h - rim - 1.4 * u, 1.8 * u, { align: 'middle', maxWidth: room, isClear: true })
  const letters = `${'ABCDEFGHJKLMNPRSTUVWXYZ'[pick(0, 22)]}${'ABCDEFGHJKLMNPRSTUVWXYZ'[pick(0, 22)]}`
  const first = pick(100000, 989999)
  const serial = (number: number) => lettering(`${letters} ${first + number}`, { x: w - rim - 1.8 * u, y: 19.6 * u, size: 2.1 * u, align: 'right', maxWidth: 17 * u })
  const [a, b, c, d] = [pick(9, 14), pick(16, 24), pick(5, 9), pick(2, 5)]
  // Small notes get fewer lines, or the ink would run together.
  const lines = Math.max(3, Math.round((4 + v.fineness / 14) * Math.max(0.4, Math.min(1.7, u))))
  const great = 13.4 * u
  rosette(heart.x, heart.y, great, 0.7, b, lines, d)
  rosette(heart.x, heart.y, great * 0.76, 0.42, a, lines, d)
  rosette(heart.x, heart.y, great * 0.42, 0.1, c, Math.round(lines * 0.7), 0)
  cover.addShape(arc(heart.x, heart.y, great * 0.99))
  // Fans of fine waves run out from it on both sides.
  const [from, to] = [oval.x + oval.rx * 1.2, w - rim - 1.5 * u]
  for (let k = 0; k < lines * 1.8; k++) {
    const phase = (k / (lines * 1.8)) * Math.PI * 2
    behind(
      Array.from({ length: 241 }, (_, i) => {
        const x = from + ((to - from) * i) / 240
        const near = Math.exp(-(((x - heart.x) / (w * 0.2)) ** 2))
        return { x, y: heart.y + Math.sin((x / (h * 0.42)) * Math.PI + phase) * h * (0.05 + 0.09 * near) }
      }),
    )
  }

  // The border: waves woven round all four sides.
  const middle = rim / 2
  for (let k = 0; k < 6; k++) {
    const phase = (k / 6) * Math.PI * 2
    for (const isUpright of [false, true]) {
      const long = (isUpright ? h : w) - middle * 0.6
      const waves = Math.round(long / (4.6 * u))
      for (const side of [middle, (isUpright ? w : h) - middle]) {
        behind(
          Array.from({ length: waves * 14 + 1 }, (_, i) => {
            const t = i / (waves * 14)
            const [along, off] = [middle * 0.3 + t * long, side + Math.sin(t * waves * Math.PI * 2 + phase) * middle * 0.62]
            return isUpright ? { x: off, y: along } : { x: along, y: off }
          }).filter((p) => isUpright === (Math.min(p.x, w - p.x) < Math.min(p.y, h - p.y))),
        )
      }
    }
  }
  for (const inset of [0, 0.35 * u, rim - 0.4 * u, rim]) paths.push(...(inset < 1 ? [box(inset, inset, w - inset * 2, h - inset * 2)] : cover.visible(box(inset, inset, w - inset * 2, h - inset * 2))))
  return { paths, serial }
}
