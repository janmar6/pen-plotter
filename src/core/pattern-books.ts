import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

const box = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
  { x, y },
]

/** Shelves filled with your own books. */
export function bookshelf(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const random = createRandom(seed)
  const between = (from: number, to: number) => from + (to - from) * random()
  const titles = texts.titles.split('\n').map((line) => line.trim()).filter(Boolean)
  const cover = new Cover(width, height)
  const paths: Point[][] = []
  const draw = (path: Point[]) => paths.push(...cover.visible(path))

  const board = 2.2
  const side = 3
  const caption = texts.caption ? Math.min(14, height * 0.09) : 0
  const shelves = Math.max(1, Math.round(v.shelves))
  const tall = (height - caption - board) / shelves
  const right = width - side

  // First all books are set out, then titles go to the ones with the most room.
  type Book = { x: number; y: number; w: number; h: number; lean: number; lying: boolean; title?: string; style: number }
  const books: Book[] = []
  const things: { x: number; y: number; w: number; h: number; kind: number }[] = []
  const share = v.things / 100
  const firstThing = Math.floor(random() * 5)
  for (let shelf = 0; shelf < shelves; shelf++) {
    const floor = tall * (shelf + 1)
    const room = tall - board - 2
    let x = side + 0.4
    let run = 0
    while (x < right - 3) {
      const rest = right - x
      const pick = run > 3 ? random() : 1
      if (pick < 0.13 * share * 2 && rest > room * 0.5) {
        const w = Math.min(rest - 1, room * between(0.4, 0.55))
        things.push({ x: x + 0.8, y: floor, w: w - 1, h: room * between(0.55, 0.85), kind: (firstThing + things.length * 2) % 5 })
        x += w + 0.6
        run = 0
      } else if (pick < 0.13 * share * 2 + 0.07 && rest > room * 0.8) {
        // A pile lying down.
        const longest = room * between(0.62, 0.78)
        let y = floor
        for (let i = Math.floor(between(3, 6)); i > 0; i--) {
          const [w, h] = [longest * between(0.8, 1), v.thickness * between(0.75, 1.15)]
          if (floor - y + h > room) break
          books.push({ x: x + 0.6 + (longest - w) * random(), y: y - h, w, h, lean: 0, lying: true, style: Math.floor(random() * 6) })
          y -= h
        }
        x += longest + 1.4
        run = 0
      } else {
        let w = v.thickness * between(0.65, 1.45)
        // The last one is made to fit.
        if (rest - w < v.thickness * 0.65) w = rest - 0.4
        if (w > v.thickness * 1.9) w /= 2
        const h = room * between(0.66, 0.97)
        const isLast = run > 2 && pick < 0.3 && rest > w + h * 0.3
        const lean = isLast ? between(0.12, 0.2) : 0
        if (isLast) x += h * Math.sin(lean)
        books.push({ x, y: floor - h, w, h, lean, lying: false, style: Math.floor(random() * 6) })
        x += w * (isLast ? Math.cos(lean) : 1) + (isLast ? 0.4 : 0)
        run = isLast ? 0 : run + 1
      }
    }
  }
  const order = books.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  // Long titles go on long, thick spines.
  const roomFor = (b: Book) => (b.lying ? b.w : b.h) * 0.9 + (b.lying ? b.h : b.w) * 4
  const chosen = order.slice(0, titles.length).sort((a, b) => roomFor(books[b]) - roomFor(books[a]))
  const longest = [...titles].slice(0, chosen.length).sort((a, b) => b.length - a.length)
  chosen.forEach((index, i) => (books[index].title = longest[i]))

  for (const { x, y, w, h, kind } of things) {
    const cx = x + w / 2
    const oval = (ox: number, oy: number, rx: number, ry: number, from = 0, to = Math.PI * 2, steps = 36) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = from + ((to - from) * i) / steps
        return { x: ox + Math.cos(a) * rx, y: oy + Math.sin(a) * ry }
      })
    if (kind === 0) {
      // A pot plant with long leaves.
      const [potW, potH] = [w * 0.62, h * 0.32]
      const pot = [
        { x: cx - potW / 2, y: y - potH },
        { x: cx + potW / 2, y: y - potH },
        { x: cx + potW * 0.36, y },
        { x: cx - potW * 0.36, y },
        { x: cx - potW / 2, y: y - potH },
      ]
      draw(box(cx - potW * 0.56, y - potH * 1.25, potW * 1.12, potH * 0.27))
      cover.addShape(box(cx - potW * 0.56, y - potH * 1.25, potW * 1.12, potH * 0.27))
      draw(pot)
      cover.addShape(pot)
      for (let i = 0; i < 11; i++) {
        const lean = ((i % 2 ? 1 : -1) * (Math.floor((i + 1) / 2) * 0.17)) + between(-0.05, 0.05)
        const long = (h - potH * 1.2) * between(0.75, 1) * (1 - Math.abs(lean) * 0.35)
        const spine = Array.from({ length: 13 }, (_, k) => {
          const t = k / 12
          return { x: cx + Math.sin(lean * (0.5 + t)) * long * t * 0.85, y: y - potH * 1.25 - Math.cos(lean * (0.5 + t)) * long * t }
        })
        const wide = w * 0.075
        const edge = (way: number) => spine.map((p, k) => ({ x: p.x + way * wide * Math.sin(Math.PI * (k / 12) ** 0.7), y: p.y }))
        const leaf = [...edge(1), ...edge(-1).reverse()]
        draw(leaf)
        draw(spine)
        cover.addShape(leaf)
      }
    } else if (kind === 1) {
      // A globe.
      const r = Math.min(w * 0.44, h * 0.38)
      const oy = y - r * 1.55
      for (const k of [-0.6, -0.25, 0.25, 0.6]) draw(oval(cx, oy, r * Math.abs(k), r, k < 0 ? Math.PI / 2 : -Math.PI / 2, k < 0 ? Math.PI * 1.5 : Math.PI / 2))
      for (const k of [-0.5, 0, 0.5]) draw([{ x: cx - r * Math.sqrt(1 - k * k), y: oy + r * k }, { x: cx + r * Math.sqrt(1 - k * k), y: oy + r * k }])
      draw([{ x: cx, y: oy - r }, { x: cx, y: oy + r }])
      draw(oval(cx, oy, r, r))
      cover.addShape(oval(cx, oy, r, r))
      draw(oval(cx, oy, r * 1.14, r * 1.14, -Math.PI * 0.42, Math.PI * 0.58))
      draw([{ x: cx, y: oy + r * 1.14 }, { x: cx, y: y - r * 0.18 }])
      draw(oval(cx, y, r * 0.6, r * 0.2, Math.PI, Math.PI * 2))
    } else if (kind === 2) {
      // A candle that has dripped.
      const [cw, ch] = [w * 0.34, h * 0.55]
      const drip = Array.from({ length: 25 }, (_, i) => ({ x: cx - cw / 2 + (cw * i) / 24, y: y - ch + ch * 0.16 * Math.abs(Math.sin(i * 0.8)) * (i % 7 > 2 ? 1.5 : 0.6) + 0.8 }))
      draw(box(cx - cw / 2, y - ch, cw, ch - 1.4))
      draw(drip)
      draw(oval(cx, y - 1.2, w * 0.38, 1.1))
      draw([{ x: cx, y: y - ch }, { x: cx + 0.2, y: y - ch - 1.6 }])
      const flame = Array.from({ length: 21 }, (_, i) => {
        const t = (i / 20) * Math.PI * 2
        return { x: cx + 0.2 + Math.sin(t) * cw * 0.24 * (1 - Math.cos(t)) * 0.6, y: y - ch - 3.6 - Math.cos(t) * 2.4 }
      })
      draw(flame)
    } else if (kind === 3) {
      // A cat, sitting with its back to us.
      const s = Math.min(w / 1.05, h)
      const at = (a: number, b: number): Point => ({ x: x + a * s, y: y + b * s })
      const head = [
        ...[125, 145, 165, 180, 195, 210].map((a) => at(0.45 + Math.cos((a * Math.PI) / 180) * 0.19, -0.74 - Math.sin((a * Math.PI) / 180) * -0.16)),
        at(0.27, -1),
        at(0.38, -0.89),
        at(0.45, -0.9),
        at(0.52, -0.89),
        at(0.63, -1),
        ...[-30, -15, 0, 15, 35, 55].map((a) => at(0.45 + Math.cos((a * Math.PI) / 180) * 0.19, -0.74 + Math.sin((a * Math.PI) / 180) * 0.16)),
      ]
      draw(head)
      cover.addShape(head)
      const half = Array.from({ length: 16 }, (_, i) => {
        const t = i / 15
        return [0.12 + 0.2 * Math.sin(Math.min(1, t * 1.25) * 1.57) - (t > 0.8 ? (t - 0.8) * 0.35 : 0), -0.62 + 0.62 * t]
      })
      const body = [...half.map(([a, b]) => at(0.45 - a, b)).reverse(), ...half.map(([a, b]) => at(0.45 + a, b))]
      draw(body)
      cover.addShape([...body, body[0]])
      draw(Array.from({ length: 20 }, (_, i) => {
        const t = i / 19
        return { x: x + s * (0.74 + 0.24 * Math.sin(t * 2.6)), y: y - s * (0.02 + 0.32 * t) + (t > 0.8 ? (t - 0.8) * s * 0.3 : 0) }
      }))
      for (const k of [-0.05, 0, 0.05]) draw([{ x: x + s * (0.45 + k), y: y - s * 0.8 }, { x: x + s * (0.45 + k), y: y - s * 0.72 }])
    } else {
      // A framed picture of mountains.
      const [fw, fh] = [w * 0.95, Math.min(h, w * 1.2)]
      const [fx, fy] = [cx - fw / 2, y - fh]
      draw(box(fx, fy, fw, fh))
      draw(box(fx + 1, fy + 1, fw - 2, fh - 2))
      const [ix, iy, iw, ih] = [fx + 2, fy + 2, fw - 4, fh - 4]
      draw(box(ix, iy, iw, ih))
      const ridge = [[0, 0.8], [0.28, 0.42], [0.42, 0.6], [0.66, 0.26], [1, 0.75]].map(([a, b]) => ({ x: ix + a * iw, y: iy + b * ih }))
      draw(ridge)
      for (let k = 0.55; k < 1; k += 0.09) draw([{ x: ix + iw * (0.66 + 0.1 * (k - 0.5)), y: iy + ih * (k - 0.22) }, { x: ix + iw * (0.66 + (k - 0.5) * 0.55), y: iy + ih * (k - 0.02) }])
      draw(oval(ix + iw * 0.25, iy + ih * 0.22, iw * 0.09, iw * 0.09, 0, Math.PI * 2, 18))
    }
  }

  for (const book of books) {
    const { x, y, w, h, lean, lying, title, style } = book
    // Across the spine and along it, from its foot; a lying book is the same spine on its side.
    const [thick, long] = lying ? [h, w] : [w, h]
    const [cos, sin] = [Math.cos(lean), Math.sin(lean)]
    const put = (across: number, up: number): Point => {
      if (lying) return { x: x + up, y: y + across }
      return { x: x + across * cos - up * sin, y: y + h - up * cos - across * sin }
    }
    const strip = (from: number, to: number) => [put(0, from), put(thick, from), put(thick, to), put(0, to), put(0, from)]
    const band = (up: number) => draw([put(0, up), put(thick, up)])
    const outline = strip(0, long)
    draw(outline)
    const end = long * 0.1
    if (style === 0) [0.8, 1.6].forEach((d) => [d, long - d].forEach(band))
    if (style === 1) [end, end + 0.7, long - end, long - end - 0.7].forEach(band)
    if (style === 2) {
      for (let k = 0; k < end; k += 0.55) band(k + 0.5)
      band(long - end)
    }
    if (style === 3 && thick > 3) {
      const c = [thick / 2, long - end * 0.9]
      const d = Math.min(thick * 0.28, end * 0.6)
      draw([put(c[0] - d, c[1]), put(c[0], c[1] + d), put(c[0] + d, c[1]), put(c[0], c[1] - d), put(c[0] - d, c[1])])
      band(end * 0.7)
    }
    if (style === 4) [0.8, long - 0.8].forEach(band)
    const [from, to] = [long * 0.13, long * (style === 3 && thick > 3 ? 0.79 : 0.85)]
    if (title) {
      const isScript = style % 3 === 1
      const size = Math.min(thick * (isScript ? 0.42 : 0.52), 4.2)
      const strokes = lettering(title, { x: 0, y: 0, size, align: 'middle', maxWidth: to - from, font: isScript ? 'script' : 'sans' })
      const heights = strokes.flat().map((p) => p.y)
      const middle = (Math.min(...heights, 0) + Math.max(...heights, 0)) / 2
      for (const stroke of strokes) {
        // Read with the head tilted to the right, like English spines.
        draw(stroke.map((p) => (lying ? put(thick / 2 - middle + p.y, (from + to) / 2 + p.x) : put(thick / 2 + middle - p.y, (from + to) / 2 - p.x))))
      }
    } else if (v.dark > 0 && random() < v.dark / 100) {
      // A dark cover: lines along the spine.
      const count = Math.max(2, Math.floor(thick / 0.6))
      const [low, high] = [long * 0.18, long * 0.82]
      band(low)
      band(high)
      for (let i = 1; i < count; i++) draw([put((thick * i) / count, low), put((thick * i) / count, high)])
    }
    cover.addShape(outline)
  }

  // The case itself, behind everything.
  for (let shelf = 0; shelf <= shelves; shelf++) {
    const y = tall * shelf
    draw([{ x: side, y }, { x: right, y }])
    draw([{ x: side, y: y + board }, { x: right, y: y + board }])
  }
  const bottom = tall * shelves + board
  for (const x of [0, right]) paths.push(box(x, 0, side, bottom))
  if (v.grain) {
    for (let shelf = 0; shelf <= shelves; shelf++) {
      for (let x = side + 2; x < right - 8; ) {
        const long = between(4, 16)
        const y = tall * shelf + between(0.6, board - 0.6)
        if (x + long < right) paths.push([{ x, y }, { x: x + long, y }])
        x += long + between(3, 14)
      }
    }
  }
  if (texts.caption) paths.push(...lettering(texts.caption, { x: width / 2, y: height - caption * 0.22, size: caption * 0.42, align: 'middle', maxWidth: width, font: 'script' }))
  return clipToPage(paths, width, height)
}
