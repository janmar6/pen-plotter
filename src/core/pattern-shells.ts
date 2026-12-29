import { drawEngraving } from './blueprint/engraving'
import type { Mesh, Vec } from './blueprint/mesh'
import { type BlueprintSettings, defaultBlueprint } from './blueprint/settings'
import { box } from './draw-shapes'
import { lettering } from './lettering'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

/**
 * Nearly every shell is one opening that grows as it turns round an axis. These numbers make
 * the difference between a nautilus and a tower.
 */
type Shell = {
  latin: string
  name: string
  /** Real length in mm, from and to. */
  size: [number, number]
  turns: number
  /** How many times larger it gets with every turn. */
  growth: number
  /** How far the middle of the opening is from the axis, and how far it drops, against its own size. */
  away: number
  drop: number
  /** The opening: height against width, and how pointed it is. */
  tall: number
  /** Ribs per turn and how high they are; cords run along the shell. */
  ribs?: [number, number]
  cords?: [number, number]
  /** Spikes on the shoulder. */
  spikes?: [number, number]
  /** How far the opening is drawn out into a spout at the bottom. */
  canal?: number
  isFlat?: boolean
  /** Creases sharper than this many degrees are drawn as lines. */
  creases?: number
}

const SHELLS: Shell[] = [
  { latin: 'Turritella terebra', name: 'Tower shell', size: [90, 150], turns: 11, growth: 1.25, away: 0.85, drop: 7.2, tall: 1.05, cords: [6, 0.05] },
  { latin: 'Nautilus pompilius', name: 'Chambered nautilus', size: [140, 200], turns: 3, growth: 3.1, away: 0.92, drop: 0, tall: 1.05, isFlat: true },
  { latin: 'Epitonium scalare', name: 'Precious wentletrap', size: [40, 65], turns: 7, growth: 1.5, away: 1.1, drop: 4.4, tall: 1.05, ribs: [10, 0.2] },
  { latin: 'Naticarius hebraeus', name: 'Moon snail', size: [30, 50], turns: 5, growth: 2.2, away: 0.8, drop: 1.75, tall: 1.2 },
  { latin: 'Dactylioceras commune', name: 'Ammonite', size: [60, 95], turns: 6, growth: 1.6, away: 4.1, drop: 0, tall: 1.05, ribs: [30, 0.1], isFlat: true, creases: 30 },
  { latin: 'Buccinum undatum', name: 'Common whelk', size: [70, 110], turns: 7, growth: 1.75, away: 0.72, drop: 3.9, tall: 1.45, canal: 0.45, ribs: [12, 0.06], cords: [9, 0.02] },
  { latin: 'Bolinus brandaris', name: 'Dye murex', size: [60, 90], turns: 6, growth: 1.9, away: 0.75, drop: 2.5, tall: 1.15, canal: 1.7, spikes: [7, 0.7] },
  { latin: 'Architectonica perspectiva', name: 'Sundial shell', size: [35, 60], turns: 7, growth: 1.42, away: 2.3, drop: 1.7, tall: 0.75, cords: [4, 0.08], creases: 24 },
  { latin: 'Cerithium vulgatum', name: 'Horn shell', size: [35, 60], turns: 9, growth: 1.36, away: 0.8, drop: 5.6, tall: 1.2, canal: 0.3, spikes: [9, 0.25] },
]

function buildShell(shell: Shell): Mesh {
  const { growth, away, drop, tall, ribs, cords, spikes, canal = 0, isFlat } = shell
  // The first turns are too small to draw.
  const turns = Math.min(shell.turns, Math.log(26) / Math.log(growth))
  const around = cords ? 40 : spikes ? 36 : 28
  const perTurn = ribs ? Math.max(60, ribs[0] * 6) : spikes ? 126 : 48
  const steps = Math.round(turns * perTurn)
  const points: Vec[] = []
  for (let i = 0; i <= steps; i++) {
    const turn = i / perTurn + (shell.turns - turns)
    const size = growth ** (turn - shell.turns)
    // Nearly all shells wind to the right.
    const a = (isFlat ? turn + 0.1 : -turn) * Math.PI * 2
    // The lip of a ribbed shell is one last rib.
    const rib = ribs ? 1 + ribs[1] * Math.max(0, Math.cos(turn * ribs[0] * Math.PI * 2)) ** (ribs[0] > 20 ? 1 : 5) : 1
    for (let k = 0; k < around; k++) {
      const b = (k / around) * Math.PI * 2
      let r = rib
      if (cords) r += cords[1] * Math.cos(b * cords[0] * 2)
      if (spikes) r += spikes[1] * Math.max(0, Math.cos(turn * spikes[0] * Math.PI * 2)) ** 24 * Math.max(0, Math.cos(b - 0.6)) ** 24
      const spout = canal * Math.max(0, -Math.sin(b)) ** 8
      // The spout runs straight down beside the axis.
      const out = away + Math.cos(b) * r * (1 - Math.min(0.75, spout)) - Math.min(0.5, spout * 0.4)
      const up = Math.sin(b) * tall * r * (1 + spout)
      const flat: Vec = [Math.cos(a) * out * size, Math.sin(a) * out * size, (up - drop) * size]
      // Flat spirals are shown from the side they coil on.
      points.push(isFlat ? [flat[0], flat[2], flat[1]] : flat)
    }
  }
  const faces: number[] = []
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < around; k++) {
      const [p, q] = [i * around + k, i * around + ((k + 1) % around)]
      const [r, s] = [p + around, q + around]
      faces.push(p, q, s, p, s, r)
    }
  }
  return { points, faces: Uint32Array.from(faces) }
}

/** The shells drawn last, so new words or one more shell don't draw them all again. */
const drawn = new Map<string, Point[][]>()

function engrave(shell: Shell, settings: BlueprintSettings, width: number, height: number): Point[][] {
  const key = JSON.stringify([shell, settings, width, height])
  const paths = drawn.get(key) ?? drawEngraving(buildShell(shell), settings, width, height)
  drawn.delete(key)
  drawn.set(key, paths)
  for (const old of drawn.keys()) {
    if (drawn.size <= 24) break
    drawn.delete(old)
  }
  return paths
}

/** A plate out of an old book of shells, engraved from shapes that grow by the real rule. */
export function shellPlate(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const random = createRandom(seed)
  const paths: Point[][] = []
  const unit = Math.min(width, height) / 100
  const edge = 5 * unit
  const head = texts.title ? 13 * unit : 0
  const count = Math.min(SHELLS.length, Math.max(1, Math.round(v.shells)))
  const chosen = [...SHELLS]
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[chosen[i], chosen[j]] = [chosen[j], chosen[i]]
  }
  const room = { w: width - edge * 2, h: height - edge * 2 - head }
  let columns = 1
  let best = 0
  for (let c = 1; c <= count; c++) {
    const side = Math.min(room.w / c, room.h / Math.ceil(count / c))
    if (side > best + 1e-6) [best, columns] = [side, c]
  }
  const rows = Math.ceil(count / columns)
  const [w, h] = [room.w / columns, room.h / rows]
  const label = Math.min(9 * unit, h * 0.2)
  const picture = { w: w * 0.86, h: h - label - 2.5 * unit }

  // One size of lettering for all of them.
  const widest = Math.max(
    ...chosen.slice(0, count).flatMap(({ latin, name }) =>
      [[`9. ${latin}`, 1], [`${name}, 199 mm`, 0.8]].map(([text, size]) => Math.max(...lettering(String(text), { x: 0, y: 0, size: Number(size) }).flat().map((p) => p.x))),
    ),
  )
  const small = Math.min(2.7 * unit, label * 0.32, (w * 0.92) / widest)

  chosen.slice(0, count).forEach((shell, i) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, count - row * columns)
    const [x, y] = [edge + ((i % columns) + (columns - inRow) / 2) * w, edge + head + row * h]
    const vary = (value: number, by: number) => value * (1 + (random() * 2 - 1) * by)
    const own = { ...shell, growth: 1 + vary(shell.growth - 1, 0.07), drop: vary(shell.drop, 0.06), tall: vary(shell.tall, 0.05) }
    const settings = {
      ...defaultBlueprint(''),
      style: 'engraving' as const,
      around: own.isFlat ? 180 + vary(18, 0.4) : vary(12, 0.8),
      above: own.isFlat ? 8 : own.latin.startsWith('Architectonica') ? 52 : vary(14, 0.3),
      light: -50,
      lineMm: v.line,
      darkness: v.darkness / 100,
      shadow: false,
      // Mostly only outlines: the creases of ribs and cords show in the shading.
      edgeAngle: own.creases ?? 75,
    }
    const drawing = engrave(own, settings, picture.w, picture.h)
    const [dx, dy] = [x + (w - picture.w) / 2, y + 1.5 * unit]
    paths.push(...drawing.map((path) => path.map((p) => ({ x: p.x + dx, y: p.y + dy }))))
    const [cx, base] = [x + w / 2, y + h - label]
    paths.push(...lettering(`${i + 1}. ${own.latin}`, { x: cx, y: base + small * 1.4, size: small, align: 'middle', maxWidth: w * 0.94 }))
    const length = Math.round(own.size[0] + random() * (own.size[1] - own.size[0]))
    paths.push(...lettering(`${own.name}, ${length} mm`, { x: cx, y: base + small * 2.9, size: small * 0.8, align: 'middle', maxWidth: w * 0.94 }))
  })

  if (head) {
    paths.push(...lettering(texts.title.toUpperCase(), { x: width / 2, y: edge + 7 * unit, size: 5 * unit, align: 'middle', maxWidth: room.w * 0.8, spacing: 0.35 }))
    if (texts.plate) paths.push(...lettering(texts.plate, { x: width / 2, y: edge + 11.4 * unit, size: 2.2 * unit, align: 'middle', maxWidth: room.w * 0.8 }))
  }
  paths.push(box(0, 0, width, height), box(1.2 * unit, 1.2 * unit, width - 2.4 * unit, height - 2.4 * unit))
  return clipToPage(paths, width, height)
}
