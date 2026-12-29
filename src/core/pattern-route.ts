import { line } from './draw-shapes'
import { lettering } from './lettering'
import { Cover } from './pattern-cranes'
import { clipToPage } from './pattern-tools'
import { parseRoute } from './route-file'
import type { Point } from './scene-model'

const clock = (seconds: number) => {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.round(seconds % 60)]
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`
}

/** A run, ride or hike as a wall that rises and falls with the hills, seen from the side. */
export function routePoster(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const paths: Point[][] = []
  const route = parseRoute(texts.route)
  if (!route) return paths
  const { points, km, climb, seconds, date } = route
  const unit = Math.min(width, height * 0.72) / 100

  // From the top: title, the route, the height profile, and the numbers.
  const titleRoom = texts.title ? unit * 17 : 0
  const numbersRoom = unit * 15
  const profileRoom = v.profile ? unit * 17 : 0
  const area = { y: titleRoom + unit * 4, h: height - titleRoom - numbersRoom - profileRoom - unit * 9 }

  const turn = (v.turn * Math.PI) / 180
  const squash = Math.sin((v.above * Math.PI) / 180)
  const [lowest, highest] = [Math.min(...points.map((p) => p.z)), Math.max(...points.map((p) => p.z))]
  const flat = points.map((p) => ({
    x: p.x * Math.cos(turn) - p.y * Math.sin(turn),
    y: -(p.x * Math.sin(turn) + p.y * Math.cos(turn)) * squash,
    rise: highest > lowest ? (p.z - lowest) / (highest - lowest) : 0,
    along: p.along,
  }))
  const [x0, x1] = [Math.min(...flat.map((p) => p.x)), Math.max(...flat.map((p) => p.x))]
  const [y0, y1] = [Math.min(...flat.map((p) => p.y)), Math.max(...flat.map((p) => p.y))]
  const [wall, foot] = [area.h * (v.height / 100), unit * 2.5]
  const scale = Math.min((width - unit * 6) / Math.max(1, x1 - x0), Math.max(1, area.h - wall - foot) / Math.max(1, y1 - y0))
  const left = (width - (x1 - x0) * scale) / 2
  const top = area.y + wall + foot + Math.max(0, area.h - wall - foot - (y1 - y0) * scale) / 2
  const base = flat.map((p) => ({ x: left + (p.x - x0) * scale, y: top + (p.y - y0) * scale, h: foot + p.rise * wall, along: p.along }))

  // Even steps along the wall, so its lines are evenly spaced.
  const steps: typeof base = [base[0]]
  const gap = v.spacing
  for (let i = 1, spare = 0; i < base.length; i++) {
    const [a, b] = [base[i - 1], base[i]]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let at = gap - spare
    for (; at <= length; at += gap) {
      const t = at / length
      steps.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, along: a.along + (b.along - a.along) * t })
    }
    spare = length - (at - gap)
  }
  steps.push(base[base.length - 1])

  const cover = new Cover(width, height)
  const draw = (path: Point[]) => {
    // Crumbs are left where two pieces of wall meet.
    const parts = cover.visible(path).filter((part) => part.length > 3 || Math.hypot(part[0].x - part[part.length - 1].x, part[0].y - part[part.length - 1].y) > 0.25)
    paths.push(...parts)
  }
  const roof = (p: (typeof steps)[number]) => ({ x: p.x, y: p.y - p.h })

  // Flags stand in front of everything: start, finish and every so many kilometres.
  const flag = (p: (typeof steps)[number], text: string, tall: number) => {
    const [x, y] = [p.x, p.y - p.h]
    const size = unit * 2.4
    const strokes = lettering(text, { x: 0, y: 0, size })
    const wide = Math.max(...strokes.flat().map((q) => q.x), 1) + size * 1.1
    const [w, h] = [wide, size * 1.75]
    const side = x + w > width ? -1 : 1
    const label = [
      { x, y: y - tall },
      { x: x + w * side, y: y - tall },
      { x: x + w * side, y: y - tall + h },
      { x, y: y - tall + h },
      { x, y: y - tall },
    ]
    for (const stroke of strokes) draw(stroke.map((q) => ({ x: (side > 0 ? x : x - w) + size * 0.55 + q.x, y: y - tall + h * 0.5 + size * 0.5 + q.y })))
    draw(label)
    cover.addShape(label)
    draw([{ x, y: y - tall + h }, { x, y }])
  }
  const isLoop = Math.hypot(base[0].x - base[base.length - 1].x, base[0].y - base[base.length - 1].y) < unit * 4
  const every = v.markers > 0 ? v.markers : Infinity
  const flags: { step: (typeof steps)[number]; text: string; tall: number }[] = []
  flags.push({ step: steps[0], text: isLoop ? 'START / FINISH' : 'START', tall: unit * 11 })
  if (!isLoop) flags.push({ step: steps[steps.length - 1], text: 'FINISH', tall: unit * 11 })
  for (let k = every; k < km - every * 0.3; k += every) {
    const step = steps.find((p) => p.along >= k * 1000)
    if (step) flags.push({ step, text: String(k), tall: unit * 7 })
  }
  flags.sort((a, b) => b.step.y - a.step.y).forEach(({ step, text, tall }) => flag(step, text, tall))

  // The wall, nearest pieces first so they hide what's behind.
  // Where it runs towards us its lines would crowd together, so some are left out.
  let moved = gap
  const pieces = steps.slice(1).map((b, i) => {
    moved += Math.abs(b.x - steps[i].x)
    const hasLine = moved >= gap * 0.6
    if (hasLine) moved = 0
    return { a: steps[i], b, near: Math.max(steps[i].y, b.y), hasLine }
  })
  pieces.sort((p, q) => q.near - p.near)
  for (const { a, b, hasLine } of pieces) {
    draw([roof(a), roof(b)])
    draw([a, b])
    // In the middle of the piece, because its edges are shared with the next one.
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, h: (a.h + b.h) / 2, along: 0 }
    if (hasLine) draw([roof(middle), { x: middle.x, y: middle.y }])
    cover.addShape([roof(a), roof(b), { x: b.x, y: b.y }, { x: a.x, y: a.y }, roof(a)])
  }

  // The heights along the way.
  if (v.profile) {
    const bottom = height - numbersRoom - unit * 3
    const [from, to] = [unit * 10, width - unit * 4]
    const tall = profileRoom - unit * 5
    const total = points[points.length - 1].along || 1
    const at = (p: (typeof points)[number]) => ({
      x: from + (p.along / total) * (to - from),
      y: bottom - ((p.z - lowest) / Math.max(1, highest - lowest)) * tall,
    })
    paths.push(points.map(at), line(from, bottom + unit, to, bottom + unit))
    const levelAt = (x: number) => {
      const i = Math.max(1, points.findIndex((p) => at(p).x >= x))
      const [a, b] = [at(points[i - 1]), at(points[i])]
      return a.y + ((b.y - a.y) * (x - a.x)) / Math.max(1e-6, b.x - a.x)
    }
    for (let x = from + 0.9; x < to; x += 0.9) paths.push(line(x, levelAt(x), x, bottom + unit))
    const size = unit * 1.7
    paths.push(...lettering(`${Math.round(highest)} m`, { x: from - unit * 1.5, y: bottom - tall + size, size, align: 'right' }))
    paths.push(...lettering(`${Math.round(lowest)} m`, { x: from - unit * 1.5, y: bottom + unit, size, align: 'right' }))
  }

  if (texts.title) paths.push(...lettering(texts.title, { x: width / 2, y: unit * 9, size: unit * 8, align: 'middle', maxWidth: width * 0.94, font: 'script' }))
  const under = [texts.subtitle, date.split('-').reverse().join('.')].filter(Boolean).join('   ')
  paths.push(...lettering(under.toUpperCase(), { x: width / 2, y: unit * 15.5, size: unit * 2.3, align: 'middle', maxWidth: width * 0.9, spacing: 0.25 }))

  const pace = v.pace === 0 ? { text: `${clock(seconds / km)}`, name: 'PER KM' } : { text: (km / (seconds / 3600)).toFixed(1), name: 'KM/H' }
  const numbers = [
    { text: km.toFixed(km < 100 ? 1 : 0), name: 'KILOMETRES' },
    { text: String(Math.round(climb)), name: 'METRES UP' },
    ...(seconds > 0 ? [{ text: clock(seconds), name: 'TIME' }, pace] : []),
  ]
  numbers.forEach(({ text, name }, i) => {
    const x = (width * (i + 0.5)) / numbers.length
    paths.push(...lettering(text, { x, y: height - unit * 5, size: unit * 5.4, align: 'middle', maxWidth: (width / numbers.length) * 0.85 }))
    paths.push(...lettering(name, { x, y: height - unit * 0.8, size: unit * 1.8, align: 'middle', spacing: 0.25, maxWidth: (width / numbers.length) * 0.85 }))
    if (i > 0) paths.push(line((width * i) / numbers.length, height - unit * 10.5, (width * i) / numbers.length, height - unit * 0.8))
  })
  return clipToPage(paths, width, height)
}
