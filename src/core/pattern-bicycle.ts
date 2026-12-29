import { arc, box, line, measureLine, smooth } from './draw-shapes'
import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { gearOutline } from './pattern-gears'
import { clipToPage } from './pattern-tools'
import type { Point } from './scene-model'

const RADIAN = Math.PI / 180
export const BIKE_KINDS = ['Drop bars', 'Flat bars']
export const WHEELS: { label: string; rim: number; tyre: number }[] = [
  { label: '700 x 28C', rim: 622, tyre: 28 },
  { label: '700 x 40C', rim: 622, tyre: 40 },
  { label: '29 x 2.3', rim: 622, tyre: 58 },
  { label: '27.5 x 2.4', rim: 584, tyre: 61 },
]

/** Works out the rest of a frame from the numbers a maker lists; millimetres from the crank axle, y up. */
export function frameGeometry(v: Record<string, number>) {
  const [head, seat] = [v.head * RADIAN, v.seat * RADIAN]
  const wheel = WHEELS[Math.round(v.wheel)] ?? WHEELS[0]
  const radius = wheel.rim / 2 + wheel.tyre
  const top = { x: v.reach, y: v.stack }
  const down = { x: Math.cos(head), y: -Math.sin(head) }
  const forward = { x: Math.sin(head), y: Math.cos(head) }
  const bottom = { x: top.x + down.x * v.headTube, y: top.y + down.y * v.headTube }
  // Along the steering axis until the axle is at the height of the wheels.
  const reach = (top.y + forward.y * v.offset - v.drop) / Math.sin(head)
  const front = { x: top.x + down.x * reach + forward.x * v.offset, y: v.drop }
  const rear = { x: -Math.sqrt(Math.max(0, v.chainstay ** 2 - v.drop ** 2)), y: v.drop }
  const seatTop = { x: -Math.cos(seat) * v.seatTube, y: Math.sin(seat) * v.seatTube }
  return {
    top,
    bottom,
    front,
    rear,
    seatTop,
    radius,
    wheel,
    forward,
    down,
    wheelbase: front.x - rear.x,
    trail: (radius * Math.cos(head) - v.offset) / Math.sin(head),
    /** The level top tube a sloping one stands for. */
    topTube: v.reach + v.stack / Math.tan(seat),
  }
}

/** A bicycle from its geometry table, with the sizes on the drawing. */
export function bicycleDrawing(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const g = frameGeometry(v)
  const paths: Point[][] = []
  const isWide = width > height
  const size = Math.max(1.5, Math.min(width, height) * 0.0165)
  const table = isWide ? size * 11.5 : size * 25
  paths.push(box(0, 0, width, height))
  const [x0, x1] = [g.rear.x - g.radius, g.front.x + g.radius]
  const ground = v.drop - g.radius
  const seat = v.seat * RADIAN
  const saddle = { x: -Math.cos(seat) * v.saddle, y: Math.sin(seat) * v.saddle }
  const highest = Math.max(saddle.y, v.stack) + 110
  const room = { w: width - size * 12, h: height - table - size * 13 }
  const scale = Math.min(room.w / (x1 - x0), room.h / (highest - ground))
  const left = (width - (x1 - x0) * scale) / 2 + size
  const top = size * 5 + Math.max(0, height - table - size * 13 - (highest - ground) * scale) * 0.5
  const at = (x: number, y: number): Point => ({ x: left + (x - x0) * scale, y: top + (highest - y) * scale })
  const place = (p: Point) => at(p.x, p.y)

  const cover = new Cover(width, height)
  const draw = (path: Point[]) => paths.push(...cover.visible(path))
  const solid = (path: Point[]) => {
    draw(path)
    cover.addShape(path)
  }
  const ring = (p: Point, r: number, from?: number, to?: number) => {
    const c = place(p)
    return arc(c.x, c.y, r * scale, from, to)
  }
  /** A tube of a given thickness, which may be curved and get thinner. */
  const tube = (points: Point[], from: number, to = from) => {
    const sides = [1, -1].map((side) =>
      points.map((p, i) => {
        const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
        const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const half = ((from + ((to - from) * i) / (points.length - 1)) / 2) * side
        return at(p.x - ((b.y - a.y) / length) * half, p.y + ((b.x - a.x) / length) * half)
      }),
    )
    const outline = [...sides[0], ...sides[1].reverse()]
    solid([...outline, outline[0]])
  }
  const along = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

  // Nearest to us first: crank, pedals and chain, then the frame, then the wheels.
  const crank = -28 * RADIAN
  const pedal = { x: Math.cos(crank) * 172, y: Math.sin(crank) * 172 }
  solid(ring({ x: 0, y: 0 }, 13))
  tube([{ x: 0, y: 0 }, pedal], 30, 20)
  const foot = place(pedal)
  solid(box(foot.x - 45 * scale, foot.y - 9 * scale, 90 * scale, 18 * scale))
  const teeth = 46
  const chainR = (teeth * 12.7) / (Math.PI * 2)
  const hub = place({ x: 0, y: 0 })
  const ringShape = gearOutline({ x: hub.x, y: hub.y, teeth, turn: 0 }, ((chainR * 2) / teeth) * scale)
  draw(ringShape)
  draw(ring({ x: 0, y: 0 }, chainR * 0.82))
  for (let i = 0; i < 5; i++) {
    const a = crank + (i * Math.PI * 2) / 5
    tube([{ x: 0, y: 0 }, { x: Math.cos(a) * chainR * 0.84, y: Math.sin(a) * chainR * 0.84 }], 24, 14)
  }
  cover.addShape(ringShape)
  const cog = 34
  const cassette = place(g.rear)
  // The chain, with its tension wheels.
  draw([at(0, chainR), at(g.rear.x, g.rear.y + cog)])
  const idler = { x: g.rear.x + 22, y: g.rear.y - 78 }
  const cage = { x: g.rear.x + 40, y: g.rear.y - 140 }
  draw([at(0, -chainR), at(cage.x, cage.y - 22)])
  solid(ring(idler, 20))
  solid(ring(cage, 22))
  tube([idler, cage], 16)
  for (const r of [cog, cog + 8, cog + 16]) draw(gearOutline({ ...cassette, teeth: 20, turn: r }, ((r * 2) / 20) * scale))
  solid(ring(g.rear, 11))

  // Bars and stem.
  const spacer = 25
  const crown = { x: g.top.x - g.down.x * spacer, y: g.top.y - g.down.y * spacer }
  const stem = 95
  const clamp = { x: crown.x + stem * Math.cos(6 * RADIAN), y: crown.y + 20 }
  if (Math.round(v.bars) === 0) {
    const drop = smooth([
      clamp,
      { x: clamp.x + 62, y: clamp.y + 4 },
      { x: clamp.x + 96, y: clamp.y - 18 },
      { x: clamp.x + 92, y: clamp.y - 80 },
      { x: clamp.x + 48, y: clamp.y - 126 },
      { x: clamp.x - 34, y: clamp.y - 132 },
    ])
    const hood = smooth([
      { x: clamp.x + 70, y: clamp.y + 8 },
      { x: clamp.x + 118, y: clamp.y + 10 },
      { x: clamp.x + 140, y: clamp.y + 46 },
      { x: clamp.x + 122, y: clamp.y + 42 },
      { x: clamp.x + 112, y: clamp.y - 24 },
      { x: clamp.x + 88, y: clamp.y - 26 },
      { x: clamp.x + 70, y: clamp.y + 8 },
    ])
    solid(hood.map(place))
    tube(smooth([{ x: clamp.x + 122, y: clamp.y + 6 }, { x: clamp.x + 128, y: clamp.y - 50 }, { x: clamp.x + 104, y: clamp.y - 110 }]), 9)
    tube(drop, 30)
  } else {
    tube([{ x: clamp.x - 45, y: clamp.y - 6 }, { x: clamp.x + 14, y: clamp.y + 4 }], 30)
    tube(smooth([{ x: clamp.x + 10, y: clamp.y }, { x: clamp.x + 48, y: clamp.y - 18 }, { x: clamp.x + 74, y: clamp.y - 62 }]), 10)
  }
  tube([crown, clamp], 34, 32)
  tube([crown, g.top], 38)

  // Saddle and post.
  const s = saddle
  solid(
    smooth([
      { x: s.x - 135, y: s.y + 52 },
      { x: s.x - 60, y: s.y + 44 },
      { x: s.x + 60, y: s.y + 42 },
      { x: s.x + 145, y: s.y + 36 },
      { x: s.x + 150, y: s.y + 24 },
      { x: s.x + 40, y: s.y + 24 },
      { x: s.x - 40, y: s.y + 12 },
      { x: s.x - 130, y: s.y + 20 },
      { x: s.x - 135, y: s.y + 52 },
    ]).map(place),
  )
  tube([{ x: s.x - 70, y: s.y + 14 }, { x: s.x + 80, y: s.y + 20 }], 7)
  const seatEnd = g.seatTop
  tube([seatEnd, s], 27)
  tube([along(seatEnd, { x: 0, y: 0 }, -0.01), along(seatEnd, { x: 0, y: 0 }, 0.04)], 42)

  // The frame. Its middle lines are what the sizes are measured along.
  tube([g.top, g.bottom], 46)
  const [upper, lower] = [along(g.top, g.bottom, Math.min(0.4, 24 / v.headTube)), along(g.top, g.bottom, Math.max(0.6, 1 - 30 / v.headTube))]
  const joint = along(seatEnd, { x: 0, y: 0 }, 0.09)
  solid(ring({ x: 0, y: 0 }, 27))
  tube([{ x: 0, y: 0 }, seatEnd], 33)
  tube([joint, upper], 30, 34)
  tube([{ x: 0, y: 0 }, lower], 44, 42)
  tube([joint, g.rear], 17, 14)
  tube([{ x: 0, y: 0 }, g.rear], 24, 16)
  const axisEnd = { x: g.bottom.x + g.down.x * 60, y: g.bottom.y + g.down.y * 60 }
  tube([g.bottom, axisEnd], 48, 44)
  tube(smooth([axisEnd, along(axisEnd, g.front, 0.55), g.front]), 34, 17)
  solid(ring(g.front, 11))

  const text = (words: string, x: number, y: number, k = size, align: 'left' | 'middle' | 'right' = 'middle', maxWidth?: number) =>
    paths.push(...lettering(words, { x, y, size: k, align, maxWidth }))
  if (v.sizes) {
    // Angles, between the tube and level. They're drawn before the wheels, which make room for them.
    const plate = (words: string, p: Point) => {
      const wide = Math.max(...lettering(words, { x: 0, y: 0, size }).flat().map((q) => q.x))
      text(words, p.x, p.y + size / 2)
      cover.addShape(box(p.x - wide / 2 - size * 0.5, p.y - size, wide + size, size * 2))
    }
    const meet = { x: g.top.x + (g.down.x * (v.stack - ground)) / -g.down.y, y: ground }
    const angles = [
      { corner: meet, angle: v.head, r: 235 },
      { corner: { x: 0, y: 0 }, angle: v.seat, r: 215 },
    ]
    for (const { corner, angle, r } of angles) {
      const c = place(corner)
      const middle = Math.PI + (angle / 2) * RADIAN
      plate(angle.toFixed(1), { x: c.x + Math.cos(middle) * r * scale, y: c.y + Math.sin(middle) * r * scale })
      draw(arc(c.x, c.y, r * scale, Math.PI, Math.PI + angle * RADIAN))
    }
    for (let t = 0; t < 1; t += 0.05) draw([place(along(meet, g.bottom, t)), place(along(meet, g.bottom, Math.min(1, t + 0.03)))])
  }

  // Wheels, behind everything.
  const { rim, tyre } = g.wheel
  for (const [centre, spokes] of [[g.front, 24], [g.rear, 28]] as const) {
    draw(ring(centre, g.radius))
    draw(ring(centre, rim / 2 + 4))
    draw(ring(centre, rim / 2 - 14))
    if (tyre > 36) {
      for (let i = 0; i < 110; i++) {
        const a = (i / 110) * Math.PI * 2
        draw([0.86, 1].map((k) => at(centre.x + Math.cos(a) * (rim / 2 + tyre * k), centre.y + Math.sin(a) * (rim / 2 + tyre * k))))
      }
    }
    draw(ring(centre, 24))
    // Laced: pairs leave the hub at a slant, one leaning each way.
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2
      const lean = (i % 2 ? 1 : -1) * 1.15
      draw([at(centre.x + Math.cos(a + lean) * 24, centre.y + Math.sin(a + lean) * 24), at(centre.x + Math.cos(a) * (rim / 2 - 14), centre.y + Math.sin(a) * (rim / 2 - 14))])
    }
  }
  paths.push([at(x0 - 20, ground), at(x1 + 20, ground)])

  // Sizes.
  if (v.sizes) {
    const low = at(0, ground).y
    const [rearX, crankX, frontX] = [at(g.rear.x, 0).x, at(0, 0).x, at(g.front.x, 0).x]
    for (const x of [rearX, frontX]) paths.push(line(x, low + size * 0.8, x, low + size * 4))
    paths.push(...measureLine({ x: rearX, y: low + size * 3 }, { x: frontX, y: low + size * 3 }, `WHEELBASE ${Math.round(g.wheelbase)}`, size))
    const high = at(0, highest).y - size * 1.5
    const [topAt, topX] = [place(g.top), at(v.reach, 0).x]
    // Reach and stack are measured straight across and straight up from the crank.
    const side = Math.min(width - size * 3, at(x1, 0).x + size * 2.5)
    draw(line(crankX, high - size, crankX, at(0, 60).y))
    paths.push(line(topX, high - size, topX, topAt.y - 45 * scale))
    paths.push(...measureLine({ x: crankX, y: high }, { x: topX, y: high }, `REACH ${v.reach}`, size))
    paths.push(line(topAt.x + 60 * scale, topAt.y, side + size, topAt.y), line(at(g.front.x + g.radius, 0).x + size, at(0, 0).y, side + size, at(0, 0).y))
    paths.push(...measureLine({ x: side, y: at(0, 0).y }, { x: side, y: topAt.y }, `STACK ${v.stack}`, size))
  }

  // The table every bike shop hangs up.
  const y = height - table
  const rows: [string, string][] = [
    ['STACK', `${v.stack}`],
    ['REACH', `${v.reach}`],
    ['SEAT TUBE', `${v.seatTube}`],
    ['TOP TUBE, LEVEL', g.topTube.toFixed(0)],
    ['HEAD TUBE', `${v.headTube}`],
    ['HEAD ANGLE', v.head.toFixed(1)],
    ['SEAT ANGLE', v.seat.toFixed(1)],
    ['CHAINSTAY', `${v.chainstay}`],
    ['CRANK DROP', `${v.drop}`],
    ['FORK OFFSET', `${v.offset}`],
    ['TRAIL', g.trail.toFixed(0)],
    ['WHEELBASE', g.wheelbase.toFixed(0)],
  ]
  const title = { w: isWide ? width * 0.3 : width, h: isWide ? table : size * 10 }
  const list = { x: 0, y, w: isWide ? width - title.w : width, h: table - (isWide ? 0 : title.h) }
  paths.push(line(0, y, width, y))
  const columns = isWide ? 3 : 2
  const each = rows.length / columns
  const step = list.h / each
  rows.forEach(([name, value], i) => {
    const [column, row] = [Math.floor(i / each), i % each]
    const [x, w] = [list.x + (list.w * column) / columns, list.w / columns]
    const base = list.y + (row + 0.5) * step + size / 2
    text(name, x + size * 1.5, base, size, 'left', w * 0.65)
    text(value, x + w - size * 1.5, base, size, 'right')
    if (row > 0) paths.push(line(x, list.y + row * step, x + w, list.y + row * step))
    if (column > 0 && row === 0) paths.push(line(x, list.y, x, list.y + list.h))
  })
  const [tx, ty] = isWide ? [list.w, y] : [0, height - title.h]
  paths.push(isWide ? line(tx, ty, tx, height) : line(0, ty, width, ty))
  text(texts.title.toUpperCase(), tx + title.w / 2, ty + title.h * 0.45, size * 2, 'middle', title.w * 0.9)
  text(`${texts.owner.toUpperCase()}   ${g.wheel.label}   SCALE 1:${(1 / scale).toFixed(0)}   MM`, tx + title.w / 2, ty + title.h * 0.8, size, 'middle', title.w * 0.9)
  return clipToPage(paths, width, height)
}
