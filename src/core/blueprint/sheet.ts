import { estimateTextWidth, textToPaths } from '@/fonts/hershey'
import { joinEnds } from '../pattern-tools'
import type { Point } from '../scene-model'
import { boundsOf, measure, type Mesh, turnMesh } from './mesh'
import { type BlueprintSettings, MATERIALS } from './settings'
import { type Circle, DIRECTIONS, drawView, type Segment, type View } from './view'

const SCALES = [20, 10, 5, 4, 3, 2.5, 2, 1.5, 1, 1 / 1.5, 1 / 2, 1 / 2.5, 1 / 3, 1 / 4, 1 / 5, 1 / 7.5, 1 / 10, 1 / 15, 1 / 20, 1 / 25, 1 / 50, 1 / 100]
const MAX_HOLE_ROWS = 8

const plain = (value: number, digits = 1) => String(Number(value.toFixed(digits)))
const scaleName = (scale: number) => (scale >= 1 ? `${plain(scale, 2)}:1` : `1:${plain(1 / scale, 2)}`)

/** Lines closer together than this on paper would run into one. */
const TOO_CLOSE = 0.3
const ANGLE_STEP = Math.PI / 90
const CELL = 3

/** Leaves out lines that lie on top of earlier ones and joins the rest into long strokes. */
export class Lines {
  /** Earlier lines by direction and by the squares of the page they pass through. */
  private readonly near = new Map<number, Segment[]>()

  add(segments: Segment[]): Point[][] {
    const fresh: Segment[] = []
    for (const [a, b] of segments) {
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length < 0.002) continue
      const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length]
      const bin = Math.round((Math.atan2(uy, ux) + Math.PI) / ANGLE_STEP) % 90
      const at = (t: number) => (t === 0 ? a : t === length ? b : { x: a.x + ux * t, y: a.y + uy * t })
      const keysFor = (way: number, reach: number) => {
        const keys = new Set<number>()
        const steps = Math.ceil(length / (CELL / 2))
        for (let i = 0; i <= steps; i++) {
          const p = at((length * i) / steps)
          for (const dx of reach ? [-reach, reach] : [0]) {
            for (const dy of reach ? [-reach, reach] : [0]) {
              const [column, row] = [Math.floor((p.x + dx) / CELL) + 8, Math.floor((p.y + dy) / CELL) + 8]
              keys.add((row * 4096 + column) * 90 + ((bin + way + 90) % 90))
            }
          }
        }
        return keys
      }
      let gaps: [number, number][] = [[0, length]]
      const beside = (p: Point) => Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux)
      const along = (p: Point) => (p.x - a.x) * ux + (p.y - a.y) * uy
      for (let way = -1; way <= 1; way++) {
        for (const key of keysFor(way, TOO_CLOSE)) {
          if (gaps.length === 0) break
          for (const [c, d] of this.near.get(key) ?? []) {
            if (beside(c) > TOO_CLOSE || beside(d) > TOO_CLOSE) continue
            const [start, end] = [Math.min(along(c), along(d)), Math.max(along(c), along(d))]
            if (end <= 0 || start >= length) continue
            gaps = gaps.flatMap(([p, q]): [number, number][] =>
              end <= p || start >= q
                ? [[p, q]]
                : ([[p, start], [end, q]] as [number, number][]).filter(([x, y]) => y - x > 1e-3),
            )
          }
        }
      }
      for (const [p, q] of gaps) fresh.push([at(p), at(q)])
      if (gaps.length === 0) continue
      for (const key of keysFor(0, 0)) {
        const list = this.near.get(key)
        if (list) list.push([a, b])
        else this.near.set(key, [[a, b]])
      }
    }
    return joinEnds(fresh)
      .map(simplify)
      .filter((path) => path.length > 2 || Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y) > 0.1)
  }
}

/** Drops points that make no visible difference. */
function simplify(path: Point[]): Point[] {
  const kept = new Set([0, path.length - 1])
  const open = [[0, path.length - 1]]
  for (let range = open.pop(); range; range = open.pop()) {
    const [from, to] = range
    const [a, b] = [path[from], path[to]]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let [furthest, most] = [-1, 0.01]
    for (let i = from + 1; i < to; i++) {
      const p = path[i]
      const off =
        length < 0.01
          ? Math.hypot(p.x - a.x, p.y - a.y)
          : Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length
      if (off > most) [furthest, most] = [i, off]
    }
    if (furthest < 0) continue
    kept.add(furthest)
    open.push([from, furthest], [furthest, to])
  }
  return path.filter((_, i) => kept.has(i))
}

/** Breaks a line up; the lengths are drawn and skipped in turn. */
function dash(path: Point[], pattern: number[]): Point[][] {
  const out: Point[][] = []
  let [index, left] = [0, pattern[0]]
  let current: Point[] = [path[0]]
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1]
    const b = path[i]
    for (let rest = Math.hypot(b.x - a.x, b.y - a.y); rest > 1e-9; ) {
      const step = Math.min(rest, left)
      const p = { x: a.x + ((b.x - a.x) * step) / rest, y: a.y + ((b.y - a.y) * step) / rest }
      if (index % 2 === 0) current.push(p)
      ;[a, rest, left] = [p, rest - step, left - step]
      if (left < 1e-9) {
        if (index % 2 === 0) out.push(current)
        index = (index + 1) % pattern.length
        left = pattern[index]
        current = [p]
      }
    }
  }
  if (index % 2 === 0 && current.length > 1) out.push(current)
  return out
}

/** Slanted lines wherever the cut goes through material. */
function hatch(cut: Segment[], gap: number): Point[][] {
  const turn = ({ x, y }: Point) => ({ x: (x + y) * Math.SQRT1_2, y: (y - x) * Math.SQRT1_2 })
  const back = (x: number, y: number) => ({ x: (x - y) * Math.SQRT1_2, y: (x + y) * Math.SQRT1_2 })
  const rows = new Map<number, number[]>()
  for (const [p, q] of cut) {
    const [a, b] = [turn(p), turn(q)]
    const [low, high] = a.y < b.y ? [a, b] : [b, a]
    for (let row = Math.ceil(low.y / gap); row * gap < high.y; row++) {
      const x = low.x + ((high.x - low.x) * (row * gap - low.y)) / (high.y - low.y)
      const list = rows.get(row)
      if (list) list.push(x)
      else rows.set(row, [x])
    }
  }
  const lines: Point[][] = []
  for (const [row, xs] of [...rows].sort((a, b) => a[0] - b[0])) {
    xs.sort((a, b) => a - b)
    const parts: Point[][] = []
    for (let i = 1; i < xs.length; i += 2) {
      if (xs[i] - xs[i - 1] > 0.15) parts.push([back(xs[i - 1], row * gap), back(xs[i], row * gap)])
    }
    lines.push(...(row % 2 ? parts.reverse().map((part) => part.reverse()) : parts))
  }
  return lines
}

type Align = 'left' | 'middle' | 'right'

class Sheet {
  readonly paths: Point[][] = []

  line(...points: [number, number][]) {
    this.paths.push(points.map(([x, y]) => ({ x, y })))
  }

  box(x: number, y: number, w: number, h: number) {
    this.line([x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y])
  }

  /** Text with its middle at the given height. Shrinks to fit when a width is given; ⌀ is drawn by hand. */
  text(text: string, x: number, y: number, size: number, align: Align = 'left', room = Infinity, isUpright = false) {
    const letters = text.replaceAll('⌀', 'O')
    const wide = estimateTextWidth(letters, size)
    if (wide > room) size *= room / wide
    const width = Math.min(wide, room)
    const start = align === 'left' ? 0 : align === 'middle' ? -width / 2 : -width
    // A capital sets the top, so words line up whether or not they have tall letters.
    const strokes = textToPaths(`H\n${letters}`, size, 2).filter((path) => path.some((p) => p.y > size * 1.4))
    const place = ({ x: px, y: py }: Point): Point => {
      const [dx, dy] = [px + start, py - size * 2.5]
      return isUpright ? { x: x + dy, y: y - dx } : { x: x + dx, y: y + dy }
    }
    this.paths.push(...strokes.map((path) => path.map(place)))
    ;[...text].forEach((letter, i) => {
      if (letter !== '⌀') return
      const left = estimateTextWidth(letters.slice(0, i), size)
      const middle = left + estimateTextWidth('O', size) / 2
      this.paths.push(
        [{ x: middle - size * 0.42, y: size * 3.12 }, { x: middle + size * 0.42, y: size * 1.88 }].map(place),
      )
    })
  }

  arrow(x: number, y: number, angle: number, size: number) {
    const wing = (side: number): [number, number] => [
      x - Math.cos(angle + side * 0.28) * size,
      y - Math.sin(angle + side * 0.28) * size,
    ]
    this.line(wing(1), [x, y], wing(-1))
  }

  /** A size with arrows, `away` from the two points it measures. */
  dimension(a: Point, b: Point, away: number, label: string, size: number) {
    const isUpright = Math.abs(a.x - b.x) < 1e-6
    const [gap, over] = [size * 0.4 * Math.sign(away), size * 0.6 * Math.sign(away)]
    const arrow = size * 0.9
    if (isUpright) {
      const x = a.x + away
      const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
      this.line([a.x + gap, top], [x + over, top])
      this.line([x + over, bottom], [a.x + gap, bottom])
      const isTight = bottom - top < arrow * 3
      this.line([x, isTight ? top - arrow * 2 : top], [x, isTight ? bottom + arrow * 2 : bottom])
      this.arrow(x, top, isTight ? Math.PI / 2 : -Math.PI / 2, arrow)
      this.arrow(x, bottom, isTight ? -Math.PI / 2 : Math.PI / 2, arrow)
      // Without room between the arrows, the number goes past the end.
      const middle = isTight ? top - arrow * 2.4 - estimateTextWidth(label, size) / 2 : (top + bottom) / 2
      this.text(label, isTight ? x : x - size * 0.95, middle, size, 'middle', Infinity, true)
    } else {
      const y = a.y + away
      const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
      this.line([left, a.y + gap], [left, y + over])
      this.line([right, y + over], [right, a.y + gap])
      const isTight = right - left < arrow * 3
      this.line([isTight ? left - arrow * 2 : left, y], [isTight ? right + arrow * 2 : right, y])
      this.arrow(left, y, isTight ? 0 : Math.PI, arrow)
      this.arrow(right, y, isTight ? Math.PI : 0, arrow)
      const middle = isTight ? right + arrow * 2.4 + estimateTextWidth(label, size) / 2 : (left + right) / 2
      this.text(label, middle, isTight ? y : y - size * 0.95, size, 'middle')
    }
  }
}

type Extent = { left: number; bottom: number; width: number; height: number }

function extentOf({ visible, cut }: View): Extent {
  let [left, bottom, right, top] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of [...visible, ...cut].flat()) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
  }
  return { left, bottom, width: right - left, height: top - bottom }
}

type Views = Record<'front' | 'top' | 'side' | 'corner', View>
/** Working out the views takes longest, and changing a title doesn't change them. */
let last: { source: Mesh; key: string; views: Views } | null = null

function viewsOf(source: Mesh, mesh: Mesh, settings: BlueprintSettings, cutX: number): Views {
  const { turns, tips, edgeAngle, hidden: showHidden, section } = settings
  const key = JSON.stringify([turns, tips, edgeAngle, showHidden, section && cutX])
  if (last?.source === source && last.key === key) return last.views
  const options = { edgeAngle, showHidden }
  const views = {
    front: drawView(mesh, DIRECTIONS.front, options),
    top: drawView(mesh, DIRECTIONS.top, options),
    side: section
      ? drawView(mesh, DIRECTIONS.left, { edgeAngle, showHidden: false, cutAt: -cutX })
      : drawView(mesh, DIRECTIONS.left, options),
    corner: drawView(mesh, DIRECTIONS.corner, { edgeAngle, showHidden: false }),
  }
  last = { source, key, views }
  return views
}

type Hole = { tag: string; r: number; isHole: boolean; count: number; view: string }

/** A drawing sheet of the part: three views, a 3D view, sizes and a table of facts. Paths in mm on the page. */
export function drawSheet(source: Mesh, settings: BlueprintSettings, width: number, height: number): Point[][] {
  const mesh = turnMesh(source, settings.turns, settings.tips)
  const { min, max } = boundsOf(mesh)
  const [sizeX, sizeY, sizeZ] = [0, 1, 2].map((axis) => max[axis] - min[axis])
  const sheet = new Sheet()
  const text = Math.min(settings.textMm, Math.min(width, height) / 40)
  const small = text * 0.8

  // The frame, with letters and numbers along the edge to find places by.
  const edge = text * 2.2
  sheet.box(0, 0, width, height)
  sheet.box(edge, edge, width - edge * 2, height - edge * 2)
  const zones = (length: number) => Math.max(2, Math.round(length / 45) * 2)
  const [columns, rows] = [zones(width), zones(height)]
  for (let i = 0; i < columns; i++) {
    for (const [from, to] of [[0, edge], [height - edge, height]]) {
      if (i > 0) sheet.line([(width * i) / columns, from], [(width * i) / columns, to])
      sheet.text(String(i + 1), (width * (i + 0.5)) / columns, (from + to) / 2, small, 'middle')
    }
  }
  for (let i = 0; i < rows; i++) {
    for (const [from, to] of [[0, edge], [width - edge, width]]) {
      if (i > 0) sheet.line([from, (height * i) / rows], [to, (height * i) / rows])
      sheet.text(String.fromCharCode(65 + i), (from + to) / 2, (height * (i + 0.5)) / rows, small, 'middle')
    }
  }

  const row = text * 2.4
  const blockHeight = row * 5
  const inner = { x: edge, y: edge, w: width - edge * 2, h: height - edge * 2 - blockHeight }

  // Front at the upper left, the view from above below it and the view from the left beside it.
  const gap = settings.dimensions ? text * 5.5 : text * 3
  const below = text * 4.5
  const free = { w: inner.w - gap * 3, h: inner.h - gap * 2 - below * 2 }
  const fits = Math.min(
    free.w / (sizeX + sizeY),
    free.h / (sizeZ + sizeY),
    (free.w * 0.6) / Math.max(sizeX, 1e-9),
    (free.h * 0.6) / Math.max(sizeZ, 1e-9),
  )
  const scale = SCALES.find((s) => s <= fits * 1.0001) ?? fits
  const [w, d, h] = [sizeX * scale, sizeY * scale, sizeZ * scale]
  const [spareX, spareY] = [free.w - w - d, free.h - h - d]
  const frontX = inner.x + gap + spareX * 0.2
  const frontY = inner.y + gap + spareY * 0.2
  const sideX = frontX + w + gap + spareX * 0.4
  const topY = frontY + h + below + gap + spareY * 0.4

  const cutX = min[0] + sizeX * (0.02 + 0.96 * settings.sectionAt) + sizeX * 0.00037
  const views = viewsOf(source, mesh, settings, cutX)

  const drawn = (view: View, place: (p: Point) => Point) => {
    const lines = new Lines()
    const move = (segments: Segment[]) => segments.map(([a, b]): Segment => [place(a), place(b)])
    sheet.paths.push(...lines.add(move(view.visible)))
    for (const path of lines.add(move(view.hidden))) sheet.paths.push(...dash(path, [1.8, 1.1]))
    if (view.cut.length > 0) sheet.paths.push(...hatch(move(view.cut), settings.hatchMm))
  }
  const place = {
    front: ({ x, y }: Point) => ({ x: frontX + (x - min[0]) * scale, y: frontY + (max[2] - y) * scale }),
    top: ({ x, y }: Point) => ({ x: frontX + (x - min[0]) * scale, y: topY + (max[1] - y) * scale }),
    // From the left the back of the part is on the left of the page.
    side: ({ x, y }: Point) => ({ x: sideX + (x + max[1]) * scale, y: frontY + (max[2] - y) * scale }),
  }

  const holes: Hole[] = []
  const mark = (view: View, name: string, at: (p: Point) => Point) => {
    const spots: Point[] = []
    const tags: Point[] = []
    const rounds = view.circles.map((c) => ({ ...at(c), r: c.r * scale }))
    for (const circle of [...view.circles].sort((a: Circle, b: Circle) => b.r - a.r)) {
      const { x, y } = at(circle)
      const r = circle.r * scale
      if (r < 0.6) continue
      if (!spots.some((s) => Math.hypot(s.x - x, s.y - y) < 0.3)) {
        spots.push({ x, y })
        const reach = r + Math.max(1, text * 0.6)
        const long = reach > 6 ? [5, 1, 1, 1] : [reach * 0.8, 0.5, 0.5, 0.5]
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          for (const way of [1, -1]) {
            const end = { x: x + dx * reach * way, y: y + dy * reach * way }
            sheet.paths.push(...dash([{ x, y }, end], long))
          }
        }
      }
      let hole = holes.find(
        (o) => o.view === name && o.isHole === circle.isHole && Math.abs(o.r - circle.r) < Math.max(0.03, o.r * 0.01),
      )
      if (!hole) {
        if (holes.length >= MAX_HOLE_ROWS) continue
        hole = { tag: String.fromCharCode(66 + holes.length), r: circle.r, isHole: circle.isHole, count: 0, view: name }
        holes.push(hole)
        // Of all the ways to point at the rim, the one where the letter has the most room.
        const out = text * 1.7
        const spot = (angle: number) => {
          const reach = r + out + text * 0.8
          return { x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach }
        }
        const room = (angle: number) => {
          const p = spot(angle)
          const rims = rounds.map((o) => Math.abs(Math.hypot(o.x - p.x, o.y - p.y) - o.r))
          const others = tags.map((tag) => Math.hypot(tag.x - p.x, tag.y - p.y) - text)
          return Math.min(...rims, ...others, Math.abs(p.x - x), Math.abs(p.y - y))
        }
        const angles = Array.from({ length: 32 }, (_, i) => ((i + 0.5) / 32) * Math.PI * 2)
        const angle = angles.reduce((best, next) => (room(next) > room(best) + 0.05 ? next : best))
        tags.push(spot(angle))
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        sheet.line([x + cos * (r + out), y + sin * (r + out)], [x + cos * r, y + sin * r])
        sheet.arrow(x + cos * r, y + sin * r, angle + Math.PI, text * 0.6)
        sheet.text(hole.tag, x + cos * (r + out + text * 0.8), y + sin * (r + out + text * 0.8), text, 'middle')
      }
      hole.count++
    }
  }

  drawn(views.front, place.front)
  drawn(views.side, place.side)
  drawn(views.top, place.top)
  if (settings.dimensions) {
    mark(views.front, 'Front', place.front)
    mark(views.top, 'Top', place.top)
    if (!settings.section) mark(views.side, 'Left', place.side)
    const away = text * 2.6
    sheet.dimension({ x: frontX, y: frontY }, { x: frontX + w, y: frontY }, -away, plain(sizeX), text)
    sheet.dimension({ x: frontX, y: frontY }, { x: frontX, y: frontY + h }, -away, plain(sizeZ), text)
    sheet.dimension({ x: frontX, y: topY }, { x: frontX, y: topY + d }, -away, plain(sizeY), text)
  }

  const caption = (label: string, x: number, y: number) => {
    sheet.text(label, x, y, text, 'middle')
    const half = estimateTextWidth(label, text) / 2
    sheet.line([x - half, y + text], [x + half, y + text])
  }
  caption('FRONT', frontX + w / 2, frontY + h + below * 0.68)
  caption('TOP', frontX + w / 2, topY + d + below * 0.68)
  caption(settings.section ? 'SECTION A-A' : 'LEFT', sideX + d / 2, frontY + h + below * 0.68)

  if (settings.section) {
    // Where the cut is, with arrows showing which way we look.
    const x = frontX + (cutX - min[0]) * scale
    const [from, to] = [frontY - text * 0.9, frontY + h + text * 0.9]
    sheet.paths.push(...dash([{ x, y: from }, { x, y: to }], [4, 1, 1, 1]))
    for (const [y, way] of [[from, -1], [to, 1]]) {
      sheet.line([x, y], [x, y + way * text * 0.4], [x + text * 1.6, y + way * text * 0.4])
      sheet.arrow(x + text * 1.6, y + way * text * 0.4, 0, text * 0.7)
      sheet.text('A', x - text * 0.9, y + way * text * 0.4, text, 'middle')
    }
  }

  // The 3D view gets whatever is left in the lower right corner, at its own scale.
  const corner = extentOf(views.corner)
  const cornerX = frontX + w + gap * 0.6
  const cornerY = frontY + h + below + text
  const space = { w: inner.x + inner.w - cornerX - text * 2, h: inner.y + inner.h - cornerY - below }
  const cornerScale = Math.min(space.w / corner.width, space.h / corner.height, scale * 1.5)
  if (cornerScale > 0) {
    const x0 = cornerX + (space.w - corner.width * cornerScale) / 2
    const y0 = cornerY + (space.h - corner.height * cornerScale) / 2
    drawn(views.corner, ({ x, y }) => ({
      x: x0 + (x - corner.left) * cornerScale,
      y: y0 + (corner.bottom + corner.height - y) * cornerScale,
    }))
    caption('3D VIEW', cornerX + space.w / 2, Math.min(y0 + corner.height * cornerScale + below * 0.68, inner.y + inner.h - text * 1.6))
  }

  const facts = { sizeX, sizeY, sizeZ, scale, ...measure(mesh) }
  drawTitleBlock(sheet, settings, facts, holes, { x: edge, y: height - edge - blockHeight, w: width - edge * 2, h: blockHeight }, row, text)
  return sheet.paths
}

type Facts = { sizeX: number; sizeY: number; sizeZ: number; scale: number; volume: number | null; surface: number }

function drawTitleBlock(
  sheet: Sheet,
  { title, drawnBy, date, material, hidden }: BlueprintSettings,
  { sizeX, sizeY, sizeZ, scale, volume, surface }: Facts,
  holes: Hole[],
  area: { x: number; y: number; w: number; h: number },
  row: number,
  text: number,
) {
  const small = text * 0.8
  const pad = text * 0.6
  sheet.line([area.x, area.y], [area.x + area.w, area.y])
  const split = area.x + area.w * 0.42
  sheet.line([split, area.y], [split, area.y + area.h])

  // Left: a table of round holes and posts, or notes when there are none.
  if (holes.length > 0) {
    const shares = [0, 0.13, 0.42, 0.62, 1]
    const xs = shares.map((share) => area.x + (split - area.x) * share)
    const lines = Math.max(4, holes.length) + 1
    const step = area.h / lines
    const size = Math.min(small, step * 0.62)
    const cells = [['', 'SIZE', 'QTY', 'TYPE'], ...holes.map((o) => [o.tag, `⌀ ${plain(o.r * 2, 2)}`, String(o.count), `${o.isHole ? 'hole' : 'post'}, ${o.view.toLowerCase()}`])]
    cells.forEach((line, i) => {
      const y = area.y + step * (i + 0.5)
      line.forEach((cell, k) => cell && sheet.text(cell, xs[k] + pad, y, size, 'left', xs[k + 1] - xs[k] - pad * 1.5))
      if (i < lines - 1) sheet.line([area.x, area.y + step * (i + 1)], [split, area.y + step * (i + 1)])
    })
    for (const x of xs.slice(1, -1)) sheet.line([x, area.y], [x, area.y + area.h])
  } else {
    const notes = ['NOTES', '1. All sizes in mm.', '2. First-angle projection.', hidden ? '3. Hidden edges are dashed.' : '', '']
    notes.forEach((note, i) => {
      if (note) sheet.text(note, area.x + pad, area.y + row * (i + 0.5), small, 'left', split - area.x - pad * 2)
    })
  }

  // Right: what it is, and the facts measured from the shape.
  const right = area.x + area.w
  const half = (split + right) / 2
  const symbol = row * 2
  sheet.text(title || 'Part', split + pad, area.y + row, text * 1.7, 'left', right - split - symbol * 1.7 - pad * 2)
  drawProjectionSymbol(sheet, right - symbol * 1.6, area.y + row, row * 0.62)
  const cm3 = volume === null ? null : volume / 1000
  const facts: [string, string][] = [
    ['SIZE', `${plain(sizeX)} x ${plain(sizeY)} x ${plain(sizeZ)} mm`],
    ['SCALE', scaleName(scale)],
    ['VOLUME', cm3 === null ? 'open mesh' : `${plain(cm3, cm3 < 10 ? 2 : 1)} cm3`],
    ['SURFACE', `${plain(surface / 100)} cm2`],
    [material.toUpperCase(), cm3 === null ? '-' : `${plain(cm3 * (MATERIALS[material] ?? 1))} g solid`],
    [drawnBy ? 'BY' : 'DATE', drawnBy ? `${drawnBy}, ${date}` : date],
  ]
  const label = Math.max(...facts.map(([name]) => estimateTextWidth(name, small * 0.8))) + pad
  facts.forEach(([name, value], i) => {
    const x = i % 2 ? half : split
    const y = area.y + row * (2.5 + Math.floor(i / 2))
    sheet.text(name, x + pad, y, small * 0.8)
    sheet.text(value, x + pad + label, y, small, 'left', half - split - label - pad * 2)
  })
  for (let i = 2; i < 5; i++) sheet.line([split, area.y + row * i], [right, area.y + row * i])
  sheet.line([half, area.y + row * 2], [half, area.y + area.h])
}

/** The cone that tells first-angle and third-angle drawings apart. */
function drawProjectionSymbol(sheet: Sheet, x: number, y: number, r: number) {
  const [half, length] = [r / 2, r * 1.8]
  sheet.line([x, y - half], [x + length, y - r], [x + length, y + r], [x, y + half], [x, y - half])
  const middle = x + length + r * 1.5
  for (const radius of [half, r]) {
    sheet.paths.push(
      Array.from({ length: 33 }, (_, i) => ({
        x: middle + Math.cos((i / 32) * Math.PI * 2) * radius,
        y: y + Math.sin((i / 32) * Math.PI * 2) * radius,
      })),
    )
  }
}

