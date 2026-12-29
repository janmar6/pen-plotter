import type { Vec } from './blueprint/mesh'
import { Lines } from './blueprint/sheet'
import { Solids } from './blueprint/solids'
import { DIRECTIONS, drawView } from './blueprint/view'
import { lettering } from './lettering'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

/** A room is this wide and deep, in metres, with walls this high. */
const [SIDE, HIGH] = [4, 2.6]

type Furnish = (room: Room) => void

/** Furniture is placed along a wall: how far along it from the left, how far out from it, and how high. */
class Room {
  readonly solids = new Solids()
  constructor(readonly random: () => number, /** Metres between shading lines; 0 for none. */ readonly shade: number) {
    const s = this.solids
    s.box(-0.12, -0.12, -0.16, SIDE + 0.24, SIDE + 0.24, 0.16)
    s.box(-0.12, SIDE, 0, SIDE + 0.24, 0.12, HIGH)
    s.box(SIDE, -0.12, 0, 0.12, SIDE + 0.12, HIGH)
    // Skirting boards.
    s.line([0, SIDE, 0.12], [SIDE, SIDE, 0.12])
    s.line([SIDE, 0, 0.12], [SIDE, SIDE, 0.12])
  }

  left() {
    this.solids.place = ([u, v, z]) => [u, SIDE - v, z]
    return this
  }
  right() {
    this.solids.place = ([u, v, z]) => [SIDE - v, SIDE - u, z]
    return this
  }

  /** A box, with lines on the side away from the light. */
  box(u: number, v: number, z: number, w: number, d: number, h: number, isShaded = true) {
    const { solids, shade } = this
    solids.box(u, v, z, w, d, h)
    if (!isShaded || shade <= 0) return
    const [a, b] = [solids.place([u, v, z]), solids.place([u + w, v + d, z + h])]
    const [x, y0, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]
    const { place } = solids
    solids.place = (p) => p
    for (let y = y0 + shade; y < y1 - shade * 0.4; y += shade) solids.line([x, y, z], [x, y, z + h])
    solids.place = place
  }

  /** Boards on the floor, or tiles. */
  floor(isTiled: boolean) {
    const { solids, random } = this
    solids.place = (p) => p
    const step = isTiled ? 0.5 : 0.32
    for (let x = step; x < SIDE; x += step) solids.line([x, 0, 0], [x, SIDE, 0])
    if (isTiled) for (let y = step; y < SIDE; y += step) solids.line([0, y, 0], [SIDE, y, 0])
    else for (let x = 0; x < SIDE; x += step) for (let y = random() * 1.8; y < SIDE; y += 1.8) solids.line([x, y, 0], [Math.min(SIDE, x + step), y, 0])
  }

  /** Lines on the wall, from one height to another. */
  tiles(low: number, high: number, from = 0, to = SIDE, step = 0.2) {
    for (let z = low; z <= high + 1e-6; z += step) this.solids.line([from, 0, z], [to, 0, z])
    for (let u = from; u <= to + 1e-6; u += step) this.solids.line([u, 0, low], [u, 0, high])
  }

  window(u: number, z: number, w: number, h: number) {
    const s = this.solids
    s.box(u - 0.06, 0, z - 0.08, w + 0.12, 0.12, 0.06)
    const frame = (inset: number) => {
      const c: Vec[] = [[u + inset, 0.01, z + inset], [u + w - inset, 0.01, z + inset], [u + w - inset, 0.01, z + h - inset], [u + inset, 0.01, z + h - inset]]
      c.forEach((p, i) => s.line(p, c[(i + 1) % 4]))
    }
    frame(0)
    frame(0.07)
    s.line([u + w / 2, 0.01, z + 0.07], [u + w / 2, 0.01, z + h - 0.07])
    s.line([u + 0.07, 0.01, z + h * 0.6], [u + w - 0.07, 0.01, z + h * 0.6])
    // Curtains.
    s.box(u - 0.3, 0.05, z + h + 0.08, w + 0.6, 0.03, 0.03)
    for (const from of [u - 0.26, u + w + 0.02]) {
      s.box(from, 0.03, z - 0.25, 0.24, 0.06, h + 0.33)
      for (const k of [0.06, 0.12, 0.18]) s.line([from + k, 0.09, z - 0.25], [from + k, 0.09, z + h + 0.08])
    }
  }

  picture(u: number, z: number, w: number, h: number) {
    const s = this.solids
    s.box(u, 0, z, w, 0.04, h)
    const at = (a: number, b: number): Vec => [u + a * w, 0.04, z + b * h]
    const frame = [at(0.12, 0.12), at(0.88, 0.12), at(0.88, 0.88), at(0.12, 0.88)]
    frame.forEach((p, i) => s.line(p, frame[(i + 1) % 4]))
    // Hills and a sun.
    const top = 0.4 + this.random() * 0.3
    s.line(at(0.12, 0.25), at(0.4, top))
    s.line(at(0.4, top), at(0.62, 0.3))
    s.line(at(0.52, 0.42), at(0.7, 0.55))
    s.line(at(0.7, 0.55), at(0.88, 0.3))
  }

  clock(u: number, z: number) {
    const s = this.solids
    const rim = (r: number) => Array.from({ length: 20 }, (_, i): Vec => [u + Math.sin((i / 20) * Math.PI * 2) * r, 0.02, z + Math.cos((i / 20) * Math.PI * 2) * r])
    for (const r of [0.2, 0.17]) rim(r).forEach((p, i, all) => s.line(p, all[(i + 1) % 20]))
    s.line([u, 0.02, z], [u, 0.02, z + 0.13])
    s.line([u, 0.02, z], [u + 0.08, 0.02, z + 0.04])
  }

  plant(u: number, v: number, z: number, size: number) {
    const { solids: s, random } = this
    s.turn(u, v, [[0, z], [size * 0.16, z], [size * 0.22, z + size * 0.32], [size * 0.25, z + size * 0.32], [size * 0.25, z + size * 0.4], [0, z + size * 0.4]], 20)
    const count = 9
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + random() * 0.4
      const [far, tall, wide] = [size * (0.28 + random() * 0.22), size * (0.75 + random() * 0.5), size * 0.09]
      const [dx, dy] = [Math.cos(a), Math.sin(a)]
      const at = (t: number, k: number, up: number): Vec => [u + dx * far * t - dy * wide * k, v + dy * far * t + dx * wide * k, z + size * 0.4 + tall * up]
      s.sheet(at(0.05, 0, 0), at(0.55, 1, 0.55), at(1, 0, 0.8), at(0.55, -1, 0.55))
      s.line(at(0.05, 0, 0.005), at(1, 0, 0.805))
    }
  }

  lamp(u: number, v: number, z: number, tall: number) {
    const w = tall * 0.13 + 0.07
    this.solids.turn(u, v, [[0, z], [w * 0.7, z], [w * 0.7, z + 0.03], [0.018, z + 0.03], [0.018, z + tall - w * 1.5], [w, z + tall - w * 1.5], [w * 0.6, z + tall], [0, z + tall]], 20)
  }

  /** Books standing side by side; the last one leans. */
  books(u: number, v: number, z: number, wide: number, high: number) {
    for (let at = u; ; ) {
      const thick = 0.035 + this.random() * 0.04
      if (at + thick > u + wide) break
      this.solids.box(at, v, z, thick, 0.2, high * (0.68 + this.random() * 0.3))
      at += thick
      if (this.random() < 0.08) at += 0.08
    }
  }

  shelves(u: number, wide: number, high: number, count: number) {
    const [deep, t] = [0.32, 0.04]
    this.box(u, 0, 0, t, deep, high)
    this.box(u + wide - t, 0, 0, t, deep, high)
    this.solids.box(u, 0, 0, wide, 0.02, high)
    const gap = (high - t) / count
    for (let i = 0; i <= count; i++) {
      this.solids.box(u + t, 0.02, i * gap, wide - t * 2, deep - 0.02, t)
      if (i === count) break
      const isPlant = this.random() < 0.2
      this.books(u + t + 0.02, 0.05, i * gap + t, (wide - t * 2) * (isPlant ? 0.5 : 0.65 + this.random() * 0.3), gap - t)
      if (isPlant) this.plant(u + wide - 0.24, 0.17, i * gap + t, gap * 0.5)
    }
    this.plant(u + wide / 2, 0.16, high, 0.3)
  }

  table(u: number, v: number, w: number, d: number, high: number) {
    for (const [a, b] of [[0.04, 0.04], [w - 0.1, 0.04], [0.04, d - 0.1], [w - 0.1, d - 0.1]]) this.solids.box(u + a, v + b, 0, 0.06, 0.06, high - 0.05)
    this.box(u, v, high - 0.05, w, d, 0.05)
  }

  /** A chair with its back on the side given: away from the wall or towards it. */
  chair(u: number, v: number, isBackOut: boolean) {
    this.table(u, v, 0.42, 0.42, 0.46)
    const back = isBackOut ? v + 0.38 : v
    for (const k of [0, 0.37]) this.solids.box(u + k, back, 0.46, 0.05, 0.04, 0.45)
    for (const z of [0.6, 0.76]) this.solids.box(u + 0.05, back, z, 0.32, 0.03, 0.1)
  }

  rug(u: number, v: number, w: number, d: number) {
    const s = this.solids
    s.box(u, v, 0, w, d, 0.015)
    for (const k of [0.1, 0.16]) {
      const c: Vec[] = [[u + k, v + k, 0.016], [u + w - k, v + k, 0.016], [u + w - k, v + d - k, 0.016], [u + k, v + d - k, 0.016]]
      c.forEach((p, i) => s.line(p, c[(i + 1) % 4]))
    }
    for (let a = u + 0.03; a < u + w; a += 0.08) for (const [from, to] of [[v, v - 0.07], [v + d, v + d + 0.07]]) s.line([a, from, 0.002], [a, to, 0.002])
  }

  roundRug(u: number, v: number, r: number) {
    this.solids.cylinder(u, v, 0, r, 0.015, r, 40)
    for (const k of [0.85, 0.55, 0.25]) this.solids.cylinder(u, v, 0.015, r * k, 0.003, r * k, 32)
  }

  cat(u: number, v: number, z: number) {
    const s = this.solids
    s.ball(u, v, z + 0.11, 0.12, [1.5, 0.95, 0.95])
    s.ball(u - 0.17, v + 0.05, z + 0.24, 0.085)
    for (const d of [-0.045, 0.045]) s.turn(u - 0.17 + d, v + 0.05, [[0, z + 0.29], [0.032, z + 0.29], [0, z + 0.37]], 8)
    s.ball(u + 0.19, v + 0.09, z + 0.035, 0.035, [1.2, 3, 1])
  }
}

const kitchen: Furnish = (room) => {
  const s = room.solids
  room.floor(true)
  room.left()
  room.tiles(0.95, 1.35, 0.7, 3.4)
  room.box(0.05, 0, 0, 0.65, 0.62, 1.9)
  s.line([0.05, 0.62, 1.2], [0.7, 0.62, 1.2])
  for (const z of [0.85, 1.3]) s.box(0.12, 0.62, z, 0.03, 0.03, 0.25)
  room.box(0.7, 0, 0, 2.7, 0.58, 0.88)
  room.box(0.7, 0, 0.88, 2.7, 0.62, 0.05)
  for (let i = 0; i < 4; i++) {
    const u = 0.76 + i * 0.66
    for (const [z, h] of [[0.1, 0.52], [0.66, 0.18]]) s.box(u, 0.58, z, 0.6, 0.015, h)
    s.box(u + 0.22, 0.595, 0.73, 0.16, 0.02, 0.025)
    s.box(u + 0.5, 0.595, 0.4, 0.025, 0.02, 0.16)
  }
  room.window(1.45, 1.4, 0.85, 0.8)
  room.box(2.7, 0, 1.55, 1.2, 0.34, 0.75)
  s.line([3.3, 0.34, 1.55], [3.3, 0.34, 2.3])
  // Sink, tap, and a pan on the hob.
  const basin: Vec[] = [[1.5, 0.14, 0.932], [2.1, 0.14, 0.932], [2.1, 0.5, 0.932], [1.5, 0.5, 0.932]]
  basin.forEach((p, i) => s.line(p, basin[(i + 1) % 4]))
  s.cylinder(1.8, 0.09, 0.93, 0.02, 0.24, 0.02, 10)
  s.box(1.785, 0.09, 1.15, 0.03, 0.18, 0.03)
  for (const [u, v] of [[2.6, 0.18], [2.6, 0.45], [2.92, 0.18], [2.92, 0.45]]) s.cylinder(u, v, 0.93, 0.1, 0.006, 0.1, 20)
  s.turn(2.92, 0.4, [[0, 0.94], [0.12, 0.94], [0.12, 1.08], [0.13, 1.08], [0.02, 1.11], [0.02, 1.14], [0, 1.14]], 20)
  room.right()
  room.clock(0.75, 2.05)
  for (const z of [1.35, 1.75]) {
    s.box(1.35, 0, z, 1.5, 0.24, 0.035)
    for (let i = 0; i < 6; i++) {
      const [r, h] = [0.055 + room.random() * 0.03, 0.12 + room.random() * 0.12]
      s.turn(1.5 + i * 0.24, 0.12, [[0, z + 0.035], [r, z + 0.035], [r, z + 0.035 + h], [r * 0.6, z + 0.05 + h], [r * 0.6, z + 0.08 + h], [0, z + 0.08 + h]], 16)
    }
  }
  room.table(1.15, 1.35, 1.5, 0.95, 0.76)
  room.chair(1.35, 0.8, false)
  room.chair(2.05, 0.8, false)
  room.chair(1.35, 2.45, true)
  room.chair(2.05, 2.45, true)
  s.turn(1.9, 1.8, [[0, 0.76], [0.07, 0.76], [0.2, 0.86], [0.18, 0.86], [0, 0.8]], 24)
  for (const [u, v] of [[1.86, 1.76], [1.96, 1.84], [1.9, 1.88]]) s.ball(u, v, 0.89, 0.055, [1, 1, 1], 16)
}

const living: Furnish = (room) => {
  const s = room.solids
  room.floor(false)
  room.rug(1, 1.25, 2.1, 1.5)
  room.left()
  room.picture(0.95, 1.45, 0.6, 0.75)
  room.picture(1.7, 1.55, 0.8, 0.55)
  // The sofa, with cushions.
  room.box(0.75, 0.08, 0.1, 2.1, 0.85, 0.3)
  room.box(0.75, 0.08, 0.4, 2.1, 0.24, 0.42)
  for (const u of [0.55, 2.85]) room.box(u, 0.08, 0.1, 0.2, 0.9, 0.5)
  for (const u of [0.77, 1.81]) room.box(u, 0.33, 0.4, 1.02, 0.63, 0.13)
  s.ball(1.05, 0.46, 0.7, 0.2, [1, 0.45, 0.9])
  s.ball(2.5, 0.46, 0.7, 0.2, [1, 0.45, 0.9])
  room.lamp(3.4, 0.4, 0, 1.6)
  room.right()
  room.box(1.0, 0.05, 0.08, 1.7, 0.42, 0.4)
  for (const u of [1.0, 1.57, 2.14]) s.line([u + 0.02, 0.47, 0.1], [u + 0.02, 0.47, 0.46])
  s.box(1.5, 0.18, 0.48, 0.7, 0.2, 0.03)
  s.box(1.82, 0.24, 0.5, 0.06, 0.05, 0.08)
  room.box(1.15, 0.24, 0.57, 1.4, 0.05, 0.8)
  const screen: Vec[] = [[1.19, 0.292, 0.61], [2.51, 0.292, 0.61], [2.51, 0.292, 1.33], [1.19, 0.292, 1.33]]
  screen.forEach((p, i) => s.line(p, screen[(i + 1) % 4]))
  s.line([2.2, 0.292, 1.33], [2.51, 0.292, 1.0])
  s.line([2.0, 0.292, 1.33], [2.51, 0.292, 0.8])
  room.shelves(2.95, 0.85, 1.9, 5)
  s.place = (p) => p
  room.table(1.35, 1.75, 1.1, 0.6, 0.38)
  room.books(1.5, 1.95, 0.38, 0.2, 0.22)
  s.turn(2.1, 2.05, [[0, 0.38], [0.04, 0.38], [0.05, 0.48], [0, 0.48]], 14)
  room.plant(0.45, 0.5, 0, 0.75)
}

const bedroom: Furnish = (room) => {
  const s = room.solids
  room.floor(false)
  room.left()
  room.rug(0.65, 1.2, 2.5, 1.7)
  room.picture(1.45, 1.55, 0.85, 0.6)
  // The bed: frame, mattress, blanket folded back, pillows.
  room.box(1.05, 0.02, 0, 1.7, 0.08, 1.15)
  room.box(1.1, 0.1, 0.1, 1.6, 2.05, 0.22)
  room.box(1.12, 0.1, 0.32, 1.56, 2.02, 0.2)
  room.box(1.09, 0.85, 0.34, 1.62, 1.3, 0.22)
  room.box(1.09, 0.72, 0.36, 1.62, 0.26, 0.24)
  for (const v of [1.25, 1.55, 1.85]) s.line([1.09, v, 0.561], [2.71, v, 0.561])
  for (const u of [1.49, 1.9, 2.3]) s.line([u, 0.98, 0.561], [u, 2.15, 0.561])
  for (const u of [1.5, 2.3]) s.ball(u, 0.4, 0.58, 0.32, [1, 0.62, 0.3])
  for (const u of [0.48, 2.86]) {
    room.box(u, 0.05, 0, 0.46, 0.4, 0.48)
    s.line([u, 0.45, 0.24], [u + 0.46, 0.45, 0.24])
    s.ball(u + 0.23, 0.46, 0.36, 0.02, [1, 1, 1], 8)
    room.lamp(u + 0.23, 0.22, 0.48, 0.46)
  }
  room.right()
  room.box(0.9, 0, 0, 1.35, 0.58, 2.1)
  s.line([1.575, 0.58, 0.05], [1.575, 0.58, 2.05])
  for (const u of [1.5, 1.62]) s.box(u, 0.58, 0.95, 0.025, 0.03, 0.25)
  room.window(2.7, 1.0, 0.85, 1.1)
  room.box(2.45, 0.05, 0, 1.2, 0.42, 0.42)
  room.plant(3.4, 0.27, 0.42, 0.32)
  room.books(2.6, 0.15, 0.42, 0.35, 0.24)
}

const bathroom: Furnish = (room) => {
  const s = room.solids
  room.floor(true)
  room.left()
  room.tiles(0.12, 1.32, 0, SIDE, 0.24)
  // The bath, with water in it.
  room.box(0.15, 0.06, 0, 1.95, 0.85, 0.56)
  const tub = (inset: number, z: number) => {
    const n = 32
    const at = (i: number): Vec => {
      const a = (i / n) * Math.PI * 2
      const round = (c: number) => Math.sign(c) * Math.abs(c) ** 0.45
      return [1.125 + round(Math.cos(a)) * (0.975 - inset), 0.485 + round(Math.sin(a)) * (0.425 - inset), z]
    }
    for (let i = 0; i < n; i++) s.line(at(i), at(i + 1))
  }
  tub(0.07, 0.562)
  tub(0.13, 0.562)
  for (const [u, v, r] of [[0.7, 0.4, 0.1], [0.88, 0.52, 0.08], [0.6, 0.58, 0.07], [0.8, 0.62, 0.06], [1.0, 0.38, 0.06]]) s.ball(u, v, 0.57, r, [1, 1, 0.9], 16)
  s.cylinder(1.9, 0.12, 0.56, 0.02, 0.2, 0.02, 10)
  s.box(1.72, 0.105, 0.74, 0.2, 0.03, 0.03)
  // The basin under a round mirror.
  room.box(2.55, 0.02, 0, 0.95, 0.48, 0.78)
  s.line([3.025, 0.5, 0.05], [3.025, 0.5, 0.74])
  s.turn(3.02, 0.27, [[0, 0.78], [0.12, 0.78], [0.23, 0.92], [0.21, 0.92], [0.1, 0.83], [0, 0.83]], 28)
  s.cylinder(3.02, 0.07, 0.78, 0.015, 0.28, 0.015, 8)
  for (const r of [0.34, 0.3]) {
    const rim = Array.from({ length: 28 }, (_, i): Vec => [3.02 + Math.cos((i / 28) * Math.PI * 2) * r, 0.02, 1.75 + Math.sin((i / 28) * Math.PI * 2) * r])
    rim.forEach((p, i) => s.line(p, rim[(i + 1) % 28]))
  }
  s.line([2.86, 0.02, 1.7], [3.05, 0.02, 1.93])
  s.line([2.95, 0.02, 1.62], [3.18, 0.02, 1.9])
  room.right()
  room.tiles(0.12, 1.32, 0, SIDE, 0.24)
  // The toilet.
  room.box(1.32, 0.03, 0.42, 0.46, 0.2, 0.42)
  s.box(1.29, 0.02, 0.84, 0.52, 0.23, 0.04)
  const { place } = s
  s.place = ([u, v, z]) => place([1.55 + u, 0.52 + v * 1.3, z])
  s.turn(0, 0, [[0, 0], [0.13, 0], [0.12, 0.2], [0.21, 0.4], [0.22, 0.44], [0, 0.44]], 24)
  s.place = place
  // A rail with a towel, and a stool with more of them.
  s.box(2.4, 0.06, 1.25, 0.9, 0.025, 0.025)
  s.box(2.55, 0.04, 0.72, 0.5, 0.07, 0.56)
  for (const z of [0.78, 0.82]) s.line([2.55, 0.11, z], [3.05, 0.11, z])
  room.table(2.55, 0.25, 0.5, 0.4, 0.42)
  for (const z of [0.42, 0.51, 0.6]) room.box(2.6, 0.29, z, 0.4, 0.32, 0.085)
  room.window(0.45, 1.5, 0.7, 0.65)
  s.place = (p) => p
  room.roundRug(1.6, 2.1, 0.62)
  room.plant(0.45, 0.6, 0, 0.6)
}

const study: Furnish = (room) => {
  const s = room.solids
  room.floor(false)
  room.left()
  room.window(1.15, 1.25, 1.1, 0.95)
  room.table(0.45, 0.06, 2.3, 0.78, 0.74)
  // A screen and keyboard, and a pen plotter with a drawing on it.
  s.box(0.95, 0.25, 0.74, 0.3, 0.2, 0.015)
  s.box(1.07, 0.3, 0.75, 0.06, 0.04, 0.12)
  room.box(0.7, 0.28, 0.86, 0.8, 0.04, 0.46)
  for (const [z] of [[1.22], [1.15], [1.08], [1.01], [0.94]]) s.line([0.76, 0.321, z], [0.9 + room.random() * 0.45, 0.321, z])
  s.box(0.85, 0.52, 0.74, 0.46, 0.16, 0.02)
  for (const v of [0.56, 0.6, 0.64]) s.line([0.87, v, 0.761], [1.29, v, 0.761])
  room.box(1.85, 0.14, 0.74, 0.75, 0.62, 0.06)
  s.box(1.93, 0.2, 0.8, 0.59, 0.5, 0.005)
  for (let i = 0; i < 4; i++) {
    const r = 0.05 + i * 0.045
    for (let k = 0; k < 18; k++) {
      const at = (n: number): Vec => [2.22 + Math.cos((n / 18) * Math.PI * 2) * r, 0.46 + Math.sin((n / 18) * Math.PI * 2) * r, 0.806]
      s.line(at(k), at(k + 1))
    }
  }
  for (const u of [1.85, 2.54]) room.box(u, 0.3, 0.8, 0.06, 0.07, 0.3)
  room.box(1.85, 0.3, 1.1, 0.75, 0.07, 0.07)
  s.box(2.12, 0.37, 1.02, 0.12, 0.06, 0.18)
  s.cylinder(2.18, 0.45, 0.84, 0.018, 0.34, 0.018, 8)
  s.turn(2.18, 0.45, [[0, 0.8], [0.018, 0.84], [0, 0.84]], 8)
  // An office chair on a foot with five legs.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3
    s.box(1.3 + Math.cos(a) * 0.22 - 0.03, 1.25 + Math.sin(a) * 0.22 - 0.03, 0, 0.06, 0.06, 0.07)
    s.sheet([1.3, 1.25, 0.12], [1.3 + Math.cos(a - 0.12) * 0.25, 1.25 + Math.sin(a - 0.12) * 0.25, 0.08], [1.3 + Math.cos(a + 0.12) * 0.25, 1.25 + Math.sin(a + 0.12) * 0.25, 0.08])
  }
  s.cylinder(1.3, 1.25, 0.08, 0.03, 0.34, 0.03, 10)
  s.cylinder(1.3, 1.25, 0.42, 0.26, 0.08, 0.26, 24)
  room.box(1.08, 1.47, 0.62, 0.44, 0.06, 0.42)
  room.lamp(3.3, 0.45, 0, 1.5)
  room.right()
  room.shelves(0.75, 1.15, 2.1, 6)
  room.shelves(1.9, 1.15, 2.1, 6)
  room.picture(3.25, 1.3, 0.5, 0.65)
  room.plant(3.5, 0.45, 0, 0.7)
  s.place = (p) => p
  room.roundRug(1.5, 1.3, 0.75)
}

const music: Furnish = (room) => {
  const s = room.solids
  room.floor(false)
  room.left()
  // An upright piano and its stool.
  room.box(0.7, 0.05, 0, 1.5, 0.35, 1.2)
  room.box(0.67, 0.04, 1.2, 1.56, 0.4, 0.04)
  room.box(0.7, 0.4, 0.62, 1.5, 0.28, 0.1)
  for (const u of [0.72, 2.1]) s.box(u, 0.58, 0, 0.08, 0.08, 0.62)
  for (let i = 1; i < 26; i++) {
    const u = 0.74 + (i * 1.42) / 26
    s.line([u, 0.46, 0.721], [u, 0.68, 0.721])
    if (![0, 3].includes(i % 7)) s.box(u - 0.014, 0.44, 0.72, 0.028, 0.13, 0.014)
  }
  s.box(1.15, 0.4, 0.86, 0.6, 0.03, 0.26)
  for (const z of [0.93, 0.97, 1.01, 1.05]) s.line([1.19, 0.431, z], [1.71, 0.431, z])
  room.table(1.15, 0.98, 0.62, 0.36, 0.48)
  room.picture(0.75, 1.55, 0.5, 0.65)
  room.picture(1.4, 1.6, 0.75, 0.55)
  room.lamp(2.6, 0.35, 0, 1.6)
  room.right()
  // Records below, a turntable on top, speakers beside it.
  room.box(1.0, 0.02, 0, 1.5, 0.42, 0.7, false)
  for (const u of [1.03, 1.52, 2.01]) for (let k = 0.03; k < 0.44; k += 0.028) s.line([u + k, 0.441, 0.05], [u + k, 0.441, 0.4 + room.random() * 0.05])
  room.box(1.45, 0.05, 0.7, 0.55, 0.38, 0.09)
  for (const r of [0.16, 0.12, 0.05]) s.cylinder(1.68, 0.24, 0.79, r, 0.012 + (0.16 - r) * 0.02, r, 28)
  s.box(1.9, 0.1, 0.8, 0.025, 0.24, 0.02)
  for (const u of [0.62, 2.6]) {
    room.box(u, 0.04, 0, 0.3, 0.32, 1.0)
    for (const [z, r] of [[0.3, 0.11], [0.58, 0.11], [0.82, 0.055]]) {
      for (let i = 0; i < 18; i++) {
        const at = (n: number): Vec => [u + 0.15 + Math.cos((n / 18) * Math.PI * 2) * r, 0.361, z + Math.sin((n / 18) * Math.PI * 2) * r]
        s.line(at(i), at(i + 1))
      }
    }
  }
  room.shelves(3.0, 0.8, 1.5, 4)
  // A drum kit on a round rug.
  s.place = (p) => p
  room.roundRug(1.9, 1.35, 0.95)
  const drum = (x: number, y: number, z: number, r: number, h: number) => {
    s.cylinder(x, y, z, r, h, r, 28)
    for (const k of [0.04, h - 0.04]) for (let i = 0; i < 28; i++) {
      const at = (n: number): Vec => [x + Math.cos((n / 28) * Math.PI * 2) * r, y + Math.sin((n / 28) * Math.PI * 2) * r, z + k]
      s.line(at(i), at(i + 1))
    }
  }
  drum(1.55, 1.75, 0.2, 0.26, 0.4)
  drum(2.3, 1.7, 0.35, 0.2, 0.22)
  drum(1.5, 1.05, 0.35, 0.18, 0.18)
  for (const [x, y, z] of [[1.15, 1.45, 1.0], [2.55, 1.2, 0.95]]) {
    s.cylinder(x, y, 0.02, 0.015, z, 0.015, 8)
    s.turn(x, y, [[0, z], [0.24, z], [0.05, z + 0.04], [0, z + 0.05]], 28)
  }
  s.cylinder(2.05, 1.05, 0, 0.03, 0.42, 0.03, 8)
  s.cylinder(2.05, 1.05, 0.42, 0.17, 0.07, 0.17, 20)
}

const ROOMS: { words: RegExp; furnish: Furnish }[] = [
  { words: /kitchen|cook|dining/i, furnish: kitchen },
  { words: /living|lounge|sitting|tv/i, furnish: living },
  { words: /bed|sleep|guest/i, furnish: bedroom },
  { words: /bath|shower|toilet/i, furnish: bathroom },
  { words: /study|office|work|studio|library|desk/i, furnish: study },
  { words: /music|piano|drum|band/i, furnish: music },
]

/** Little rooms with the front walls taken away, each on its own block. */
export function cutawayRooms(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const random = createRandom(seed)
  const paths: Point[][] = []
  const names = texts.rooms.split('\n').map((name) => name.trim()).filter(Boolean).slice(0, 12)
  if (names.length === 0) names.push('Kitchen')
  const title = texts.title ? Math.min(width, height) * 0.11 : 0
  // The block as it's seen, in metres.
  const wide = (SIDE + 0.24) * Math.SQRT2
  const tall = ((SIDE + 0.24) * 2) / Math.sqrt(6) + (HIGH + 0.16) * Math.sqrt(2 / 3)
  const label = v.labels ? 0.75 : 0.2
  let best = { scale: 0, columns: 1 }
  for (let columns = 1; columns <= names.length; columns++) {
    const rows = Math.ceil(names.length / columns)
    const scale = Math.min(width / (columns * (wide + 0.35) - 0.35), (height - title) / (rows * (tall + label)))
    if (scale > best.scale) best = { scale, columns }
  }
  const { scale, columns } = best
  const rows = Math.ceil(names.length / columns)
  const [cellW, cellH] = [(width + 0.35 * scale) / columns, Math.min((height - title) / rows, (tall + label) * scale * 1.15)]
  const top = title + (height - title - cellH * rows) / 2
  const withCat = v.cat ? Math.floor(random() * names.length) : -1
  names.forEach((name, i) => {
    const kind = ROOMS.find(({ words }) => words.test(name)) ?? ROOMS[i % ROOMS.length]
    const room = new Room(createRandom(seed * 31 + i), v.shade > 0 ? v.shade / scale : 0)
    kind.furnish(room)
    if (i === withCat) {
      room.solids.place = (p) => p
      room.cat(0.95 + room.random() * 0.8, 0.3 + room.random() * 0.25, 0)
    }
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, names.length - row * columns)
    const cx = ((i % columns) + 0.5 + (columns - inRow) / 2) * cellW - 0.175 * scale
    const cy = top + row * cellH
    const { visible } = drawView(room.solids.mesh(), DIRECTIONS.corner, { edgeAngle: 30, showHidden: false })
    const low = -(0.24 * 2) / 2 / Math.sqrt(6) - 0.16 * Math.sqrt(2 / 3)
    const space = (cellH - (tall + label) * scale) / 2
    const place = (p: Point) => ({ x: cx + p.x * scale, y: cy + space + (tall + low - p.y) * scale })
    paths.push(...new Lines().add(visible.map(([a, b]) => [place(a), place(b)])))
    if (v.labels) paths.push(...lettering(name, { x: cx, y: cy + space + (tall + 0.55) * scale, size: Math.min(4.5, scale * 0.3), align: 'middle', maxWidth: cellW * 0.9 }))
  })
  if (title) paths.push(...lettering(texts.title, { x: width / 2, y: title * 0.62, size: title * 0.52, align: 'middle', maxWidth: width * 0.9, font: 'script' }))
  return clipToPage(paths, width, height)
}
