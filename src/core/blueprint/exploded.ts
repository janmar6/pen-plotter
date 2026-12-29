import { arc, box, line } from '../draw-shapes'
import { lettering } from '../lettering'
import { clipToPage } from '../pattern-tools'
import type { Point } from '../scene-model'
import { lookFrom } from './engraving'
import { dot, type Mesh, turnMesh, type Vec } from './mesh'
import type { BlueprintSettings } from './settings'
import { Lines } from './sheet'
import { drawView } from './view'

export type Part = { name: string; faces: number[]; min: Vec; max: Vec; volume: number }

/** The separate parts of a model: those its file names, or else everything that hangs together. */
export function splitParts({ points, faces, pieces, names }: Mesh): Part[] {
  const count = faces.length / 3
  let owner: ArrayLike<number>
  const isNamed = pieces !== undefined && pieces.some((piece) => piece !== pieces[0])
  if (isNamed) owner = pieces
  else {
    const parent = Int32Array.from(points, (_, i) => i)
    const root = (i: number) => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]]
      return i
    }
    for (let i = 0; i < faces.length; i += 3) for (const k of [1, 2]) parent[root(faces[i])] = root(faces[i + k])
    owner = Array.from({ length: count }, (_, f) => root(faces[f * 3]))
  }
  const parts = new Map<number, Part>()
  for (let f = 0; f < count; f++) {
    let part = parts.get(owner[f])
    if (!part) {
      part = { name: (isNamed && names?.[owner[f]]) || '', faces: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], volume: 0 }
      parts.set(owner[f], part)
    }
    const corners = [0, 1, 2].map((k) => points[faces[f * 3 + k]])
    part.faces.push(faces[f * 3], faces[f * 3 + 1], faces[f * 3 + 2])
    for (const p of corners) {
      for (let axis = 0; axis < 3; axis++) {
        part.min[axis] = Math.min(part.min[axis], p[axis])
        part.max[axis] = Math.max(part.max[axis], p[axis])
      }
    }
    const [[a, b, c], [d, e, g], [h, i, j]] = corners.map((p) => [p[0] - points[0][0], p[1] - points[0][1], p[2] - points[0][2]])
    part.volume += (a * (e * j - g * i) - b * (d * j - g * h) + c * (d * i - e * h)) / 6
  }
  return [...parts.values()]
}

/** The same parts at the same height, such as a ring of screws. They move together and share a number. */
export type Level = { parts: Part[]; min: number; max: number; shift: number }

const middle = (part: Part, axis: number) => (part.min[axis] + part.max[axis]) / 2

/** Pulls the parts apart along the upright axis. 1 is just far enough for all of them to be clear. */
export function pullApart({ points }: Mesh, parts: Part[], spread: number): Level[] {
  const height = Math.max(...parts.map((p) => p.max[2])) - Math.min(...parts.map((p) => p.min[2]))
  const size = Math.max(height, ...parts.flatMap((p) => [p.max[0] - p.min[0], p.max[1] - p.min[1]]))
  const levels: (Level & { order: number })[] = []
  for (const part of parts) {
    const isSame = ({ parts: [other], min }: Level) =>
      other.faces.length === part.faces.length &&
      other.name === part.name &&
      Math.abs(Math.abs(other.volume) - Math.abs(part.volume)) <= Math.abs(part.volume) * 0.01 + size ** 3 * 1e-9 &&
      Math.abs(min - part.min[2]) < size * 0.005 &&
      Math.abs(other.max[2] - part.max[2]) < size * 0.005
    const level = levels.find(isSame)
    if (level) {
      level.parts.push(part)
      continue
    }
    // Something that goes through its neighbours, like a screw, comes out on the side of its head.
    let order = middle(part, 2)
    const goesThrough = parts.some((o) => o !== part && o.min[2] >= part.min[2] - size * 1e-4 && o.max[2] <= part.max[2] + size * 1e-4 && o.max[0] > part.min[0] && o.min[0] < part.max[0] && o.max[1] > part.min[1] && o.min[1] < part.max[1])
    if (goesThrough) {
      const [x, y, tall] = [middle(part, 0), middle(part, 1), part.max[2] - part.min[2]]
      let [low, high] = [0, 0]
      for (const id of part.faces) {
        const p = points[id]
        const far = Math.hypot(p[0] - x, p[1] - y)
        if (p[2] < part.min[2] + tall * 0.3) low = Math.max(low, far)
        if (p[2] > part.max[2] - tall * 0.3) high = Math.max(high, far)
      }
      if (high > low * 1.1) order = part.max[2]
      else if (low > high * 1.1) order = part.min[2]
    }
    levels.push({ parts: [part], min: part.min[2], max: part.max[2], shift: 0, order })
  }
  levels.sort((a, b) => a.order - b.order || a.min - b.min || Math.abs(b.parts[0].volume) - Math.abs(a.parts[0].volume))
  let [top, shift] = [-Infinity, 0]
  const gap = size * 0.12
  for (const level of levels) {
    if (top > -Infinity) shift = Math.max(shift, top + gap - level.min)
    top = Math.max(top, level.max + shift)
    level.shift = shift * spread
  }
  return levels
}

/** An assembly taken apart, with centre lines, numbers and a list of the parts. */
export function drawExploded(source: Mesh, settings: BlueprintSettings, width: number, height: number): Point[][] {
  const mesh = turnMesh(source, settings.turns, settings.tips)
  const parts = splitParts(mesh)
  if (parts.length < 2) throw new Error('This file has only one part. An exploded view needs a model with several, such as an assembly saved as 3MF.')
  if (parts.length > 400) throw new Error('This model has too many loose parts for an exploded view.')
  const levels = pullApart(mesh, parts, settings.spread)
  const view = lookFrom(settings.around, settings.above)
  const flat = (p: Vec): Point => ({ x: dot(p, view.right), y: dot(p, view.up) })

  const points: Vec[] = []
  const faces: number[] = []
  for (const { parts: same, shift } of levels) {
    for (const part of same) {
      const own = new Map<number, number>()
      for (const id of part.faces) {
        let to = own.get(id)
        if (to === undefined) {
          const [x, y, z] = mesh.points[id]
          to = points.push([x, y, z + shift]) - 1
          own.set(id, to)
        }
        faces.push(to)
      }
    }
  }

  // Centre lines run through everything on the same axis. As lines in space, the parts hide them by themselves.
  const [low, high] = [levels[0].min + levels[0].shift, Math.max(...levels.map((l) => l.max + l.shift))]
  const size = Math.max(high - low, ...parts.map((p) => p.max[0] - p.min[0]))
  const axes: { x: number; y: number; from: number; to: number }[] = []
  if (settings.spread > 0.05) {
    for (const level of levels) {
      for (const part of level.parts) {
        const [x, y] = [middle(part, 0), middle(part, 1)]
        if (axes.some((a) => Math.hypot(a.x - x, a.y - y) < size * 0.01) || axes.length >= 40) continue
        const through = levels.filter((l) => l.parts.some((p) => p.min[0] <= x && p.max[0] >= x && p.min[1] <= y && p.max[1] >= y))
        if (through.length < 2) continue
        const over = size * 0.03
        axes.push({ x, y, from: through[0].min + through[0].shift - over, to: Math.max(...through.map((l) => l.max + l.shift)) + over })
      }
    }
  }

  // Leave room for the numbers on the right and the list below.
  const text = settings.textMm
  const rowHeight = text * 1.9
  const title = settings.title.trim()
  const showList = settings.partsList
  const rows = showList ? levels.length + 1 : 0
  const columns = rows * rowHeight > height * 0.3 ? 2 : 1
  const listRows = columns === 2 ? Math.ceil(levels.length / 2) + 1 : rows
  const listHeight = showList ? listRows * rowHeight : 0
  const titleHeight = title ? text * 3.6 : 0
  const radius = text * 1.25
  const side = radius * 2 + text * 4
  const room = { w: width - side - text, h: height - listHeight - titleHeight - text * 2.5 }
  if (room.w < 10 || room.h < 10) throw new Error('The page is too small for this many parts.')
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity]
  const include = ({ x, y }: Point) => {
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
  }
  points.forEach((p) => include(flat(p)))
  for (const { x, y, from, to } of axes) for (const z of [from, to]) include(flat([x, y, z]))
  const scale = Math.min(room.w / (right - left), room.h / (top - bottom))
  const [shiftX, shiftY] = [text + (room.w - (right - left) * scale) / 2, titleHeight + text + (room.h - (top - bottom) * scale) / 2]
  const toPage = ({ x, y }: Point): Point => ({ x: shiftX + (x - left) * scale, y: shiftY + (top - y) * scale })

  // Long dash, short dash, in mm on paper.
  const upright = scale * Math.hypot(view.up[2], view.right[2])
  for (const { x, y, from, to } of axes) {
    const pattern = [5, 1.2, 1.2, 1.2].map((mm) => mm / upright)
    for (let z = from, k = 0; z < to; z += pattern[k % 4], k++) {
      if (k % 2 === 1) continue
      const first = points.push([x, y, z], [x, y, Math.min(to, z + pattern[k % 4])], [x + size * 1e-9, y, z]) - 3
      faces.push(first, first + 1, first + 2)
    }
  }
  const { visible } = drawView({ points, faces: Uint32Array.from(faces) }, view, { edgeAngle: settings.edgeAngle, showHidden: false })
  const paths = new Lines().add(visible.map(([a, b]) => [toPage(a), toPage(b)]))

  // Numbers in a column, each beside its part as far as there's room.
  const marks = levels.map((level, i) => {
    let spot: Point = { x: -Infinity, y: 0 }
    for (const part of level.parts) {
      for (const id of part.faces) {
        const [x, y, z] = mesh.points[id]
        const p = toPage(flat([x, y, z + level.shift]))
        if (p.x > spot.x) spot = p
      }
    }
    return { spot, y: spot.y, number: i + 1 }
  })
  marks.sort((a, b) => a.spot.y - b.spot.y)
  const [first, last] = [titleHeight + radius + text * 0.5, height - listHeight - text - radius]
  const apart = Math.min(radius * 2 + text * 0.5, (last - first) / Math.max(1, marks.length - 1))
  marks.forEach((mark, i) => (mark.y = Math.max(mark.y, i === 0 ? first : marks[i - 1].y + apart)))
  for (let i = marks.length - 1; i >= 0; i--) marks[i].y = Math.min(marks[i].y, i === marks.length - 1 ? last : marks[i + 1].y - apart)
  const r = Math.min(radius, apart * 0.46 || radius)
  const x = width - r - 0.2
  for (const { spot, y, number } of marks) {
    const elbow = x - r - text * 1.4
    paths.push([{ x: x - r, y }, { x: elbow, y }, spot], arc(spot.x, spot.y, 0.35), arc(x, y, r))
    const digits = r * 0.95
    paths.push(...lettering(String(number), { x, y: y + digits / 2, size: digits, align: 'middle', maxWidth: r * 1.4 }))
  }

  if (title) paths.push(...lettering(title, { x: text, y: text * 2.2, size: text * 1.8, maxWidth: width - text * 2 }))
  if (showList) {
    const listTop = height - listHeight
    const wide = width / columns
    const round = (n: number) => String(Number(n.toFixed(n < 10 ? 1 : 0)))
    for (let c = 0; c < columns; c++) {
      const own = levels.slice(c * (listRows - 1), (c + 1) * (listRows - 1))
      if (own.length === 0) continue
      const at = c * wide
      const stops = [0, text * 3.4, text * 7.2, wide * 0.6]
      const write = (row: number, cells: string[]) =>
        cells.forEach((cell, i) => {
          const limit = (stops[i + 1] ?? wide) - stops[i] - text
          paths.push(...lettering(cell, { x: at + stops[i] + text * 0.5, y: listTop + row * rowHeight + rowHeight * 0.74, size: text, maxWidth: limit }))
        })
      write(0, ['No.', 'Qty', 'Part', 'Size (mm)'])
      own.forEach((level, i) => {
        const [part] = level.parts
        const sizes = [0, 1, 2].map((axis) => round(part.max[axis] - part.min[axis]))
        write(i + 1, [String(c * (listRows - 1) + i + 1), String(level.parts.length), part.name || `Part ${c * (listRows - 1) + i + 1}`, sizes.join(' x ')])
      })
      const end = (own.length + 1) * rowHeight
      paths.push(box(at, listTop, wide, end))
      for (let i = 1; i <= own.length; i++) paths.push(line(at, listTop + i * rowHeight, at + wide, listTop + i * rowHeight))
      for (const stop of stops.slice(1)) paths.push(line(at + stop, listTop, at + stop, listTop + end))
    }
  }
  return clipToPage(paths, width, height)
}
