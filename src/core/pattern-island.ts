import { arc, box, levelLines, line, smooth } from './draw-shapes'
import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { clipToPage, createNoise, createRandom, layeredNoise } from './pattern-tools'
import type { Point } from './scene-model'

const STARTS = 'Al Ar Bel Bryn Cal Dor El Fen Gal Har Ith Kel Lor Mir Nor Os Rav Sel Thal Tor Ul Val Wyn Yr'.split(' ')
const ENDS = 'dale ford gard haven helm holm mere mouth stead wick ton fell watch barrow'.split(' ')
const LANDS = 'ador anor avia ennor eria essa idia onia oth uin'.split(' ')

/** The cheapest way over a grid; null when there is none. */
function route(columns: number, rows: number, start: number, isEnd: (i: number) => boolean, cost: (from: number, to: number) => number): number[] | null {
  const best = new Float64Array(columns * rows).fill(Infinity)
  const from = new Int32Array(columns * rows).fill(-1)
  best[start] = 0
  // Costs are small numbers, so spots wait in buckets instead of a sorted list.
  const buckets: number[][] = [[start]]
  for (let level = 0; level < buckets.length; level++) {
    for (const at of buckets[level] ?? []) {
      if (Math.floor(best[at] * 4) < level) continue
      if (isEnd(at)) {
        const path = [at]
        while (from[path[0]] >= 0) path.unshift(from[path[0]])
        return path
      }
      const [x, y] = [at % columns, Math.floor(at / columns)]
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy]
          if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue
          const to = ny * columns + nx
          const total = best[at] + Math.max(0.25, cost(at, to)) * Math.hypot(dx, dy)
          if (!(total < best[to])) continue
          best[to] = total
          from[to] = at
          const key = Math.max(level + 1, Math.floor(total * 4))
          ;(buckets[key] ??= []).push(to)
        }
      }
    }
  }
  return null
}

/** An island that never was, drawn like the map at the front of a novel. */
export function islandMap(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const random = createRandom(seed)
  const between = (a: number, b: number) => a + (b - a) * random()
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]
  const [shape, rough, woods] = [createNoise(seed), createNoise(seed + 71), createNoise(seed + 139)]
  const paths: Point[][] = []
  const unit = Math.min(width, height) / 100
  const cell = Math.max(0.7, Math.min(width, height) / 150)
  const [columns, rows] = [Math.floor(width / cell) + 1, Math.floor(height / cell) + 1]
  const at = (i: number): Point => ({ x: (i % columns) * cell, y: Math.floor(i / columns) * cell })
  const index = (p: Point) =>
    Math.max(0, Math.min(rows - 1, Math.round(p.y / cell))) * columns + Math.max(0, Math.min(columns - 1, Math.round(p.x / cell)))

  // The land: high in the middle, broken up by noise, and never touching the frame or the title.
  const frame = unit * 4
  const titleRoom = unit * 15
  const middle = { x: width / 2, y: (height + titleRoom) / 2 }
  const reach = { x: width / 2 - frame * 2, y: (height - titleRoom) / 2 - frame * 2 }
  const land = new Float32Array(columns * rows)
  for (let i = 0; i < land.length; i++) {
    const p = at(i)
    const away = Math.hypot((p.x - middle.x) / reach.x, (p.y - middle.y) / reach.y)
    const n = layeredNoise(shape, p.x / (unit * 34), p.y / (unit * 34), 5, 0.52)
    land[i] = 0.42 + v.size / 250 - away ** 2.2 * 0.95 + n * (0.5 + v.rough / 130) - (away > 1 ? (away - 1) * 4 : 0)
  }
  const isLand = (p: Point) => p.x > 0 && p.y > 0 && p.x < width && p.y < height && land[index(p)] > 0

  // How far every spot is from the coast, going out in rings.
  const distance = new Float32Array(columns * rows).fill(Infinity)
  let front: number[] = []
  land.forEach((h, i) => {
    if (h > 0) {
      distance[i] = 0
      front.push(i)
    }
  })
  if (front.length === 0) return paths
  while (front.length > 0) {
    const next: number[] = []
    for (const i of front) {
      const [x, y] = [i % columns, Math.floor(i / columns)]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const [nx, ny] = [x + dx, y + dy]
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue
        const j = ny * columns + nx
        const far = distance[i] + Math.hypot(dx, dy) * cell
        if (far >= distance[j] - 1e-6) continue
        distance[j] = far
        next.push(j)
      }
    }
    front = next
  }

  const cover = new Cover(width, height)
  const draw = (path: Point[]) => paths.push(...cover.visible(path))
  const solid = (path: Point[]) => {
    draw(path)
    cover.addShape(path)
  }
  const mountainAt = (p: Point) => land[index(p)] + layeredNoise(rough, p.x / (unit * 24), p.y / (unit * 24), 3, 0.5) * 0.55

  // Towns stand well apart, on land, with the name beside them.
  type Town = Point & { name: string; isCapital: boolean }
  const towns: Town[] = []
  const given = texts.places.split('\n').map((s) => s.trim()).filter(Boolean)
  const wanted = given.length || Math.round(v.towns)
  const boxes: { x: number; y: number; w: number; h: number }[] = []
  for (let tries = 0; tries < 4000 && towns.length < wanted; tries++) {
    const p = { x: between(frame * 2, width - frame * 2), y: between(titleRoom + frame, height - frame * 2) }
    const h = land[index(p)]
    if (h < 0.06 || mountainAt(p) > 0.62) continue
    const near = unit * 17 * (tries < 2000 ? 1 : 0.6)
    if (towns.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < near)) continue
    const isCapital = towns.length === 0
    const name = given[towns.length] ?? pick(STARTS) + pick(ENDS)
    if (!given.length && towns.some((t) => t.name === name)) continue
    const size = unit * (isCapital ? 3 : 2.2)
    const strokes = lettering(name, { x: 0, y: 0, size })
    const w = Math.max(...strokes.flat().map((q) => q.x))
    const off = unit * (isCapital ? 4.4 : 2.6)
    const spots = [[off, size / 2], [-off - w, size / 2], [-w / 2, off + size]]
    const spot = spots.find(([dx, dy]) => {
      const b = { x: p.x + dx - 1, y: p.y + dy - size - 1, w: w + 2, h: size + 2.4 }
      if (b.x < frame * 1.5 || b.x + b.w > width - frame * 1.5) return false
      if (towns.some((t) => t.x > b.x - unit * 3 && t.x < b.x + b.w + unit * 3 && t.y > b.y - unit * 3 && t.y < b.y + b.h + unit * 3)) return false
      return !boxes.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)
    })
    if (!spot) continue
    const b = { x: p.x + spot[0] - 1, y: p.y + spot[1] - size - 1, w: w + 2, h: size + 2.4 }
    boxes.push(b)
    paths.push(...strokes.map((stroke) => stroke.map((q) => ({ x: q.x + p.x + spot[0], y: q.y + p.y + spot[1] }))))
    cover.addShape(box(b.x, b.y, b.w, b.h))
    towns.push({ ...p, name, isCapital })
  }
  for (const t of towns) {
    const u = unit * (t.isCapital ? 1.35 : 0.9)
    if (t.isCapital) {
      // A castle: two towers and a gate between them.
      const wall = (x: number, w: number, h: number) => {
        const teeth = [0, 0.2, 0.2, 0.4, 0.4, 0.6, 0.6, 0.8, 0.8, 1]
        const top = teeth.map((k, i) => ({ x: t.x + x * u + k * w * u, y: t.y + u - h * u - ([0, 1, 4, 5, 8, 9].includes(i) ? 0.35 * u : 0) }))
        solid([{ x: t.x + x * u, y: t.y + u }, ...top, { x: t.x + (x + w) * u, y: t.y + u }, { x: t.x + x * u, y: t.y + u }])
      }
      draw([...arc(t.x, t.y + u * 0.4, u * 0.42, Math.PI, Math.PI * 2), { x: t.x + u * 0.42, y: t.y + u }])
      draw([{ x: t.x - u * 0.42, y: t.y + u * 0.4 }, { x: t.x - u * 0.42, y: t.y + u }])
      wall(-2, 1.1, 3)
      wall(0.9, 1.1, 3)
      wall(-0.9, 1.8, 1.9)
      draw([{ x: t.x - 1.45 * u, y: t.y - 2.3 * u }, { x: t.x - 1.45 * u, y: t.y - 4 * u }, { x: t.x - 0.4 * u, y: t.y - 3.6 * u }, { x: t.x - 1.45 * u, y: t.y - 3.2 * u }])
    } else {
      for (const [dx, dy, k] of [[-0.7, 0.4, 1], [0.8, 0.5, 0.85], [0.1, -0.5, 0.9]]) {
        const [x, y] = [t.x + dx * u, t.y + dy * u]
        solid([[-0.7, 0], [0.7, 0], [0.7, -0.8], [0, -1.5], [-0.7, -0.8], [-0.7, 0]].map(([a, b]) => ({ x: x + a * u * k, y: y + b * u * k })))
        draw([{ x: x - 0.7 * u * k, y: y - 0.8 * u * k }, { x: x + 0.7 * u * k, y: y - 0.8 * u * k }])
      }
    }
  }

  // Rivers run from the hills to the nearest easy stretch of coast.
  const wet: Point[][] = []
  const streams = new Set<number>()
  for (let r = 0, tries = 0; r < v.rivers && tries < 400; tries++) {
    const p = { x: between(0, width), y: between(titleRoom, height) }
    if (land[index(p)] < 0.3 || mountainAt(p) < 0.5) continue
    if ([...streams].some((i) => Math.hypot(at(i).x - p.x, at(i).y - p.y) < unit * 12)) continue
    const path = route(columns, rows, index(p), (i) => land[i] <= 0 || streams.has(i), (a, b) => 0.7 + Math.max(0, land[b] - land[a]) * 60 + Math.abs(rough(at(b).x / 5, at(b).y / 5)) * 2.5 + (towns.some((t) => Math.hypot(t.x - at(b).x, t.y - at(b).y) < unit * 4) ? 20 : 0))
    if (!path || path.length < 14) continue
    path.forEach((i) => streams.add(i))
    wet.push(smooth(path.filter((_, i) => i % 3 === 0 || i === path.length - 1).map(at)))
    r++
  }
  // Roads join each town to the nearest one already joined, over the easiest ground.
  const roads: Point[][] = []
  towns.slice(1).forEach((town, i) => {
    const others = towns.slice(0, i + 1)
    const near = others.reduce((a, b) => (Math.hypot(a.x - town.x, a.y - town.y) < Math.hypot(b.x - town.x, b.y - town.y) ? a : b))
    const goal = index(near)
    const path = route(columns, rows, index(town), (k) => k === goal, (_, b) => (land[b] <= 0.02 ? 60 : 1 + Math.max(0, mountainAt(at(b)) - 0.45) * 14 + (streams.has(b) ? 3 : 0)))
    if (path && path.every((k) => land[k] > 0)) roads.push(smooth(path.filter((_, k) => k % 4 === 0 || k === path.length - 1).map(at)))
  })
  const isNear = (p: Point, lines: Point[][], room: number) => lines.some((l) => l.some((q) => Math.abs(q.x - p.x) < room && Math.abs(q.y - p.y) < room))

  // Mountains and trees, from the front to the back.
  const things: (Point & { size: number; kind: 'peak' | 'hill' | 'tree' })[] = []
  const place = (count: number, gap: number, make: (p: Point) => { size: number; kind: 'peak' | 'hill' | 'tree' } | null) => {
    for (let i = 0; i < count; i++) {
      const p = { x: between(frame, width - frame), y: between(titleRoom, height - frame) }
      const made = make(p)
      if (!made) continue
      const room = gap * made.size
      // Bases stand on land and off the roads and rivers.
      if (![-0.8, 0, 0.8].every((k) => isLand({ x: p.x + k * made.size, y: p.y + 0.4 }) && isLand({ x: p.x + k * made.size, y: p.y - made.size * 0.7 }))) continue
      if (things.some((o) => Math.abs(o.x - p.x) < room && Math.abs(o.y - p.y) < room * 0.62)) continue
      if (isNear(p, wet, made.size * 0.6) || isNear(p, roads, made.size * 0.6)) continue
      if (towns.some((t) => Math.abs(t.x - p.x) < unit * 3.4 + made.size * 0.6 && p.y > t.y - unit * 3.5 && p.y < t.y + unit * 2 + made.size * 1.4)) continue
      if (boxes.some((b) => p.x > b.x - made.size * 0.7 && p.x < b.x + b.w + made.size * 0.7 && p.y > b.y && p.y < b.y + b.h + made.size)) continue
      things.push({ ...p, ...made })
    }
  }
  const high = 0.74 - v.mountains / 190
  place(5000, 0.95, (p) => {
    const m = mountainAt(p)
    return m > high ? { size: unit * (2 + Math.min(1, (m - high) * 3) * 3.2), kind: 'peak' } : null
  })
  place(700, 1.6, (p) => {
    const m = mountainAt(p)
    return m > high - 0.14 && m <= high ? { size: unit * 1.7, kind: 'hill' } : null
  })
  place(9000, 1.25, (p) => (mountainAt(p) < high - 0.06 && woods(p.x / (unit * 15), p.y / (unit * 15)) > 0.42 - v.woods / 130 ? { size: unit * 0.95, kind: 'tree' } : null))
  things.sort((a, b) => b.y - a.y)
  for (const { x, y, size, kind } of things) {
    if (kind === 'tree') {
      const pine = woods(x / 40 + 9, y / 40) > 0
      draw(line(x, y, x, y - size * 0.5))
      solid(
        pine
          ? [{ x: x - size * 0.55, y: y - size * 0.4 }, { x, y: y - size * 2.1 }, { x: x + size * 0.55, y: y - size * 0.4 }, { x: x - size * 0.55, y: y - size * 0.4 }]
          : arc(x, y - size * 1.05, size * 0.62),
      )
      continue
    }
    if (kind === 'hill') {
      const bump = arc(x, y, size, Math.PI, Math.PI * 2).map((p) => ({ x: p.x, y: y + (p.y - y) * 0.62 }))
      draw(bump)
      cover.addShape([...bump, bump[0]])
      continue
    }
    const tall = size * between(1.25, 1.6)
    const lean = between(-0.18, 0.18) * size
    const slope = (side: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const t = i / 5
        const jag = i === 0 || i === 5 ? 0 : between(-0.07, 0.07) * size
        return { x: x + lean * (1 - t) + side * size * t ** 0.9 + jag, y: y - tall * (1 - t) + jag }
      })
    const [leftSide, rightSide] = [slope(-1), slope(1)]
    // The ridge wanders down from the top; everything right of it is in shade.
    const ridge = Array.from({ length: 6 }, (_, i) => ({ x: x + lean + (i % 2 ? 0.14 : -0.06) * size * (i > 0 ? 1 : 0) + i * 0.03 * size, y: y - tall + (tall * 0.78 * i) / 5 }))
    draw([...[...leftSide].reverse(), ...rightSide.slice(1)])
    draw(ridge)
    const on = (path: Point[], h: number) => {
      const i = Math.max(1, path.findIndex((p) => p.y >= h))
      const [a, b] = [path[i - 1], path[i]]
      return a.x + ((b.x - a.x) * (h - a.y)) / (b.y - a.y || 1)
    }
    for (let h = y - tall + 0.9; h < y - tall * 0.24; h += 0.75) {
      const [a, b] = [on(ridge, h), on(rightSide, h)]
      // Slanted down along the slope.
      if (b - a > 0.35) draw([{ x: a, y: h }, { x: a + (b - a) * 0.86, y: h + (b - a) * 0.42 }])
    }
    cover.addShape([...[...leftSide].reverse(), ...rightSide.slice(1), leftSide[5]])
  }

  for (const river of wet) {
    draw(river)
    // Wider towards the sea.
    const lower = river.slice(Math.floor(river.length * 0.45))
    draw(lower.map((p, i) => ({ x: p.x + 0.55 * Math.min(1, i / 20), y: p.y + 0.25 * Math.min(1, i / 20) })))
  }
  for (const road of roads) {
    let part: Point[] = []
    let gone = 0
    road.forEach((p, i) => {
      if (i > 0) gone += Math.hypot(p.x - road[i - 1].x, p.y - road[i - 1].y)
      if (gone % 2.2 < 1.3) part.push(p)
      else {
        if (part.length > 1) draw(part)
        part = []
      }
    })
    if (part.length > 1) draw(part)
  }

  // The sea: what floats on it, then lines that follow the coast and fade out.
  const compass = { r: unit * 8 }
  const corners = [
    { x: frame * 1.6 + compass.r * 1.3, y: height - frame * 1.6 - compass.r * 1.3 },
    { x: width - frame * 1.6 - compass.r * 1.3, y: height - frame * 1.6 - compass.r * 1.3 },
    { x: width - frame * 1.6 - compass.r * 1.3, y: titleRoom + compass.r * 1.8 },
    { x: frame * 1.6 + compass.r * 1.3, y: titleRoom + compass.r * 1.8 },
  ].sort((a, b) => distance[index(b)] - distance[index(a)])
  {
    const c = corners[0]
    const r = Math.min(compass.r, Math.max(unit * 4, distance[index(c)] * 0.8))
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2
      const [far, near] = [i % 2 ? r * 0.6 : r, r * 0.17]
      const tip = { x: c.x + Math.cos(a) * far, y: c.y + Math.sin(a) * far }
      const sides = [-1, 1].map((k) => ({ x: c.x + Math.cos(a + (k * Math.PI) / 8) * near * 1.35, y: c.y + Math.sin(a + (k * Math.PI) / 8) * near * 1.35 }))
      paths.push([c, tip, sides[0], c, sides[1], tip])
      for (let k = 1; k < 6; k++) paths.push([{ x: c.x + ((tip.x - c.x) * k) / 6, y: c.y + ((tip.y - c.y) * k) / 6 }, { x: sides[1].x + ((tip.x - sides[1].x) * k) / 6, y: sides[1].y + ((tip.y - sides[1].y) * k) / 6 }])
    }
    paths.push(...lettering('N', { x: c.x, y: c.y - r - unit * 0.8, size: unit * 2.4, align: 'middle' }))
    cover.addShape(arc(c.x, c.y, r * 1.12))
    // A ship in the next emptiest corner.
    const s = corners[1]
    const k = Math.min(unit * 1.25, distance[index(s)] * 0.2)
    if (k > unit * 0.6) {
      const at2 = (x: number, y: number) => ({ x: s.x + x * k, y: s.y + y * k })
      const hull = [at2(-4, 0), at2(-3, 2), at2(2.6, 2), at2(4.2, -0.6), at2(2.6, 0.1), at2(-4, 0)]
      solid(hull)
      for (const [x, y, w, h] of [[-2, -0.4, 2.2, 3.4], [0.6, -0.4, 2.8, 4.6]]) {
        draw([at2(x, 0), at2(x, y - h - 1)])
        const sail = [at2(x - w / 2, y), ...[0.2, 0.5, 0.8].map((t) => at2(x - w / 2 + Math.sin(t * Math.PI) * 0.6, y - h * t)), at2(x - w / 2, y - h), at2(x + w / 2, y - h), ...[0.8, 0.5, 0.2].map((t) => at2(x + w / 2 + Math.sin(t * Math.PI) * 0.6, y - h * t)), at2(x + w / 2, y), at2(x - w / 2, y)]
        solid(sail)
        draw([at2(x, y - h - 1), at2(x + 1.4, y - h - 0.7), at2(x, y - h - 0.4)])
      }
      for (const [y, a, b] of [[2.8, -5, 5], [3.6, -3, 3.6]]) {
        draw(Array.from({ length: 21 }, (_, i) => at2(a + ((b - a) * i) / 20, y + Math.sin(i * 1.1) * 0.22)))
      }
    }
  }
  for (const coast of levelLines(land, columns, cell, 0)) draw(coast)
  const rings = Math.round(v.sea)
  for (let i = 1; i <= rings; i++) {
    for (const ring of levelLines(distance, columns, cell, unit * (0.55 * i + 0.16 * i * i))) {
      // Broken up more the further out they are.
      let part: Point[] = []
      let left = between(4, 20)
      let isDrawn = true
      for (const p of ring) {
        const previous = part[part.length - 1] ?? p
        if (isDrawn) part.push(p)
        left -= isDrawn ? Math.hypot(p.x - previous.x, p.y - previous.y) : cell * 0.8
        if (left > 0) continue
        if (isDrawn && part.length > 3) draw(part)
        part = []
        isDrawn = !isDrawn || i === 1
        left = isDrawn ? between(8, 26) / i ** 0.6 : between(1, 3) * i ** 0.8
      }
      if (part.length > 3) draw(part)
    }
  }

  // Title and frame.
  const title = texts.title || pick(STARTS) + pick(LANDS)
  const top = lettering(title, { x: width / 2, y: frame + unit * 7.5, size: unit * 7, align: 'middle', maxWidth: width * 0.8, font: 'script' })
  paths.push(...top)
  if (texts.note) paths.push(...lettering(texts.note.toUpperCase(), { x: width / 2, y: frame + unit * 12, size: unit * 1.8, align: 'middle', maxWidth: width * 0.7, spacing: 0.3 }))
  paths.push(box(0, 0, width, height), box(frame * 0.35, frame * 0.35, width - frame * 0.7, height - frame * 0.7), box(frame * 0.7, frame * 0.7, width - frame * 1.4, height - frame * 1.4))
  // Every other stretch of the frame is filled, like degrees on a real map.
  const [low, deep] = [frame * 0.35, frame * 0.35]
  for (const isUpright of [false, true]) {
    const long = (isUpright ? height : width) - low * 2
    const count = Math.max(4, Math.round(long / (unit * 10)))
    for (let i = 0; i < count; i += 2) {
      const [a, b] = [low + (long * i) / count, low + (long * (i + 1)) / count]
      for (let d = 0.45; d < deep; d += 0.45) {
        for (const off of [low + d, (isUpright ? width : height) - low - d]) paths.push(isUpright ? line(off, a, off, b) : line(a, off, b, off))
      }
    }
  }
  return clipToPage(paths, width, height)
}
