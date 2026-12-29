import { arc, box, line } from './draw-shapes'
import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

export type Gear = { x: number; y: number; teeth: number; turn: number; speed: number; layer: 0 | 1; driver: number; style: number }

const PRESSURE = (20 * Math.PI) / 180
const involute = (a: number) => Math.tan(a) - a

/** The outline of a real gear: flanks are the curves that roll on each other without slipping. */
export function gearOutline(gear: Pick<Gear, 'x' | 'y' | 'teeth' | 'turn'>, module: number): Point[] {
  const { x, y, teeth, turn } = gear
  const pitch = (teeth * module) / 2
  const base = pitch * Math.cos(PRESSURE)
  const [root, tip] = [pitch - module * 1.2, pitch + module * 0.95]
  // A little thinner than half the pitch, so neighbours don't touch.
  const half = Math.PI / (2 * teeth) - 0.05 / pitch
  const halfAt = (r: number) => half + involute(PRESSURE) - involute(Math.acos(Math.min(1, base / Math.max(r, base))))
  const at = (r: number, a: number) => ({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r })
  const outline: Point[] = []
  const radii = Array.from({ length: 6 }, (_, i) => root + ((tip - root) * i) / 5)
  for (let i = 0; i < teeth; i++) {
    const middle = turn + (i * Math.PI * 2) / teeth
    for (const r of radii) outline.push(at(r, middle - halfAt(r)))
    outline.push(at(tip, middle))
    for (const r of [...radii].reverse()) outline.push(at(r, middle + halfAt(r)))
    outline.push(at(root, middle + Math.PI / teeth))
  }
  outline.push(outline[0])
  return outline
}

/** Gears set out so that every one is driven by another. */
export function planGears(width: number, floor: number, seed: number, v: Record<string, number>): Gear[] {
  const random = createRandom(seed)
  const whole = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
  const module = v.module
  const outer = (teeth: number) => (teeth * module) / 2 + module
  const most = Math.max(12, Math.min(v.largest, Math.floor(((Math.min(width, floor) / 2 - module) * 2) / module)))
  const few = Math.min(most, 11)

  const gears: Gear[] = []
  const fits = (x: number, y: number, teeth: number, layer: number, partner: number) => {
    const r = outer(teeth)
    if (x < r || y < r || x > width - r || y > floor - r) return false
    return gears.every((g, i) => {
      const apart = Math.hypot(g.x - x, g.y - y)
      if (g.layer === layer) return i === partner || apart > r + outer(g.teeth) + module * 0.6
      // The hub of the one behind stays in sight, and clear of the other's teeth.
      return apart < 0.01 || apart > (layer === 0 ? r : outer(g.teeth)) + 5
    })
  }
  const first = whole(Math.ceil(most * 0.55), Math.ceil(most * 0.8))
  gears.push({ x: width * (0.35 + random() * 0.3), y: floor * (0.35 + random() * 0.3), teeth: first, turn: random(), speed: 1, layer: 0, driver: -1, style: 0 })
  for (let tries = 0; tries < 6000 && gears.length < v.gears; tries++) {
    const driver = whole(0, gears.length - 1)
    const g = gears[driver]
    const teeth = Math.round(few + (most - few) * random() ** (1 + tries / 1500))
    const style = whole(0, 3)
    if (random() < 0.2) {
      // A second gear on the same axle, behind or in front.
      if (gears.some((o, i) => i !== driver && o.x === g.x && o.y === g.y)) continue
      const layer = g.layer ? 0 : 1
      if (layer === 0 ? teeth > g.teeth * 0.6 : teeth < g.teeth * 1.5) continue
      if (fits(g.x, g.y, teeth, layer, -1)) gears.push({ ...g, teeth, turn: random(), layer, driver, style })
      continue
    }
    const a = random() * Math.PI * 2
    const far = ((g.teeth + teeth) * module) / 2
    const [x, y] = [g.x + Math.cos(a) * far, g.y + Math.sin(a) * far]
    if (!fits(x, y, teeth, g.layer, driver)) continue
    // A tooth of one always faces a gap of the other.
    const part = (((a - g.turn) * g.teeth) / (Math.PI * 2)) % 1
    const turn = a + Math.PI + ((part + 0.5) * Math.PI * 2) / teeth
    gears.push({ x, y, teeth, turn, speed: (-g.speed * g.teeth) / teeth, layer: g.layer, driver, style })
  }

  return gears
}

/** A train of gears that would really turn, with a parts list. */
export function gearTrain(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const module = v.module
  const listRoom = v.list ? Math.min(height * 0.24, 46) : 0
  const floor = height - listRoom
  const gears = planGears(width, floor, seed, v)
  const cover = new Cover(width, height)
  const paths: Point[][] = []
  const draw = (path: Point[]) => paths.push(...cover.visible(path))
  const axles = new Set<string>()
  for (const layer of [0, 1]) {
    gears.forEach((gear, index) => {
      if (gear.layer !== layer) return
      const { x, y, teeth } = gear
      const root = (teeth * module) / 2 - module * 1.2
      // Small gears have no room for curved spokes, and holes behind another gear only confuse.
      const style = gear.style === 2 && root < 13 ? 3 : gear.style === 1 && layer === 1 ? 0 : gear.style
      const isFirstOnAxle = !axles.has(`${x},${y}`)
      axles.add(`${x},${y}`)
      const bore = Math.max(1, Math.min(2.6, root * 0.16))
      const hub = Math.min(root * 0.8, bore * 2.1)
      const label = String(index + 1)
      const letter = Math.min(2.6, root * 0.3)
      const rim = root - Math.max(1.2, root * 0.13)
      if (isFirstOnAxle) {
        // The hole for the axle, with a notch for the key.
        const notch = 0.35
        const slot = bore * 0.35
        const from = -Math.PI / 2 + notch
        const hole = arc(x, y, bore, from, from + Math.PI * 2 - notch * 2)
        draw([...hole, { x: x - Math.sin(notch) * bore, y: y - bore - slot }, { x: x + Math.sin(notch) * bore, y: y - bore - slot }, hole[0]])
        const reach = root + module * 2.8
        // Centre lines: long, short, long.
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          draw(line(x - dx * bore * 0.35, y - dy * bore * 0.35, x + dx * bore * 0.35, y + dy * bore * 0.35))
          for (const way of [1, -1]) draw(line(x + dx * (reach - 1.4) * way, y + dy * (reach - 1.4) * way, x + dx * reach * way, y + dy * reach * way))
        }
      }
      const middle = (hub + rim) / 2
      const spotAt = (a: number, r = middle) => ({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r })
      /** The first of so many spots around the axle, from the bottom, that no other gear hides. */
      const findSpot = (count: number, shift = 0, r = middle) => {
        const angles = Array.from({ length: count }, (_, i) => Math.PI / 2 + shift + (i * Math.PI * 2) / count)
        const isOpen = (a: number) => {
          const p = spotAt(a, r)
          return ![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => cover.hides({ x: p.x + i * letter * 0.8, y: p.y + j * letter * 0.7 })))
        }
        return angles.find(isOpen)
      }
      // Off the centre lines when there's a gear in front.
      const shift = layer === 1 ? Math.PI / 8 : 0
      let numberAt: Point | null = null
      for (const r of [middle, rim * 0.85, rim * 0.72]) {
        const a = findSpot(16, shift, r)
        if (a !== undefined) numberAt ??= spotAt(a, r)
      }
      if (root > hub * 1.9) {
        draw(arc(x, y, hub))
        if (style === 0 || rim - hub < 3.5) {
          // Plain, with a turned face.
          draw(arc(x, y, rim))
        } else if (style === 1) {
          // Round holes to save weight.
          const holes = Math.max(4, Math.min(8, Math.round(((hub + rim) * Math.PI) / ((rim - hub) * 1.15))))
          // The number takes the place of one hole.
          const free = findSpot(holes) ?? Math.PI / 2
          numberAt = spotAt(free)
          for (let i = 1; i < holes; i++) {
            const a = free + (i * Math.PI * 2) / holes
            draw(arc(x + Math.cos(a) * middle, y + Math.sin(a) * middle, (rim - hub) * 0.36))
          }
        } else {
          // Spokes: the openings between them are drawn, with rounded corners.
          const spokes = root > 16 ? 6 : 5
          const thick = Math.max(0.9, root * (style === 2 ? 0.06 : 0.1))
          const [inner, outerR] = [hub + 0.9, rim]
          for (let i = 0; i < spokes; i++) {
            const [a, b] = [i, i + 1].map((k) => Math.PI / 2 + (k * Math.PI * 2) / spokes)
            const trim = (r: number) => Math.asin(Math.min(0.9, thick / r))
            const curve = style === 2 ? 0.35 : 0
            const side = (from: number, sign: number) =>
              Array.from({ length: 9 }, (_, k) => {
                const r = inner + ((outerR - inner) * k) / 8
                const angle = from + sign * trim(r) + curve * Math.sin((k / 8) * Math.PI) * 0.6
                return { x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r }
              })
            const hole = [
              ...side(a, 1),
              ...arc(x, y, outerR, a + trim(outerR), b - trim(outerR)),
              ...side(b, -1).reverse(),
              ...arc(x, y, inner, b - trim(inner), a + trim(inner)),
            ]
            draw(hole)
          }
          const far = middle + (rim - hub) * 0.12
          const a = findSpot(spokes, Math.PI / spokes + (style === 2 ? 0.2 : 0), far)
          numberAt = a === undefined ? null : spotAt(a, far)
        }
      }
      if (v.numbers) {
        const open = Math.min(letter * (style > 1 ? 0.8 : 1), (rim - hub) * 0.55)
        if (numberAt && open > 0.8) for (const stroke of lettering(label, { x: numberAt.x, y: numberAt.y + open / 2, size: open, align: 'middle' })) draw(stroke)
      }
      const outline = gearOutline(gear, module)
      draw(outline)
      cover.addShape(outline)
    })
  }

  if (v.list) {
    const top = floor + 3
    const tall = height - top
    const rows = Math.ceil(gears.length / 2) + 1
    const titleWide = width * 0.34
    const row = Math.min(tall / rows, 5)
    const size = row * 0.46
    const half = (width - titleWide) / 2
    const heads = ['NO', 'TEETH', 'TURNS', 'WAY']
    const stops = [0.12, 0.38, 0.68, 0.9]
    for (let side = 0; side < 2; side++) {
      const x = side * half
      paths.push(box(x, top, half, row * rows))
      paths.push(line(x, top + row, x + half, top + row))
      heads.forEach((head, i) => paths.push(...lettering(head, { x: x + half * stops[i], y: top + row * 0.72, size: size * 0.8, align: 'middle', maxWidth: half * 0.22 })))
      gears.slice(side * (rows - 1), (side + 1) * (rows - 1)).forEach((g, i) => {
        const y = top + row * (i + 1.73)
        const cells = [String(side * (rows - 1) + i + 1), String(g.teeth), Math.abs(g.speed).toFixed(2), g.speed > 0 ? 'CW' : 'CCW']
        cells.forEach((cell, k) => paths.push(...lettering(cell, { x: x + half * stops[k], y, size, align: 'middle' })))
      })
    }
    const x = width - titleWide
    paths.push(box(x, top, titleWide, row * rows))
    const middle = x + titleWide / 2
    const block = row * rows
    paths.push(...lettering(texts.title.toUpperCase(), { x: middle, y: top + block * 0.4, size: Math.min(4.5, block * 0.2), align: 'middle', maxWidth: titleWide * 0.88 }))
    paths.push(line(x, top + block * 0.56, width, top + block * 0.56))
    const ratio = Math.max(...gears.map((g) => Math.abs(g.speed)))
    paths.push(...lettering(`MODULE ${module.toFixed(1)}   ${gears.length} GEARS`, { x: middle, y: top + block * 0.75, size: Math.min(2.2, block * 0.11), align: 'middle', maxWidth: titleWide * 0.88 }))
    paths.push(...lettering(`FASTEST 1:${ratio.toFixed(1)}`, { x: middle, y: top + block * 0.93, size: Math.min(2.2, block * 0.11), align: 'middle', maxWidth: titleWide * 0.88 }))
  }
  return clipToPage(paths, width, height)
}
