import type { GameFiles, Jigsaw, PoolElement, Template, WearRule } from './game-files'
import { createRandom } from '../pattern-tools'
import { block, isAir, Model, turnOrientation, turnPosition, turnState } from './model'

type Box = { min: [number, number, number]; max: [number, number, number] }
type Piece = {
  templates: Template[]
  wear?: PoolElement['wear']
  feature?: string
  x: number
  y: number
  z: number
  turns: number
  box: Box
  depth: number
  /** The room it was placed in: the open world, or the inside of a bigger piece. */
  space: Space
  /** Its own inside, for furniture and for whole buildings in an empty hall. */
  inside: Space
  part: string
}
type Space = { within: Box | null; taken: Box[] }

const STEPS: Record<string, [number, number, number]> = {
  north: [0, 0, -1],
  south: [0, 0, 1],
  east: [1, 0, 0],
  west: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
}
const OPPOSITE: Record<string, string> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
  up: 'down',
  down: 'up',
}

const touches = (a: Box, b: Box) => [0, 1, 2].every((i) => a.min[i] <= b.max[i] && a.max[i] >= b.min[i])
const holds = (outer: Box, inner: Box) =>
  [0, 1, 2].every((i) => inner.min[i] >= outer.min[i] && inner.max[i] <= outer.max[i])

const isTooFar = (box: Box, reach: number) =>
  Math.max(-box.min[0], -box.min[2], box.max[0], box.max[2]) > reach

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function boxOf(size: [number, number, number], turns: number, x: number, y: number, z: number): Box {
  const [dx, dz] = turnPosition(size[0] - 1, size[2] - 1, turns)
  return {
    min: [x + Math.min(0, dx), y, z + Math.min(0, dz)],
    max: [x + Math.max(0, dx), y + size[1] - 1, z + Math.max(0, dz)],
  }
}

/**
 * Builds a village or bastion the way the game does: every piece has connectors that
 * name a pool of pieces to choose from, and a piece only stays if nothing is in its way.
 */
export async function assemble(
  files: GameFiles,
  startPool: string,
  {
    seedOf,
    partOf,
    maxDepth,
    airCarves,
    start,
    reach = 80,
  }: {
    maxDepth: number
    airCarves: boolean
    start?: string
    reach?: number
    /** Each part has its own seed, so one can change while the others stay. */
    seedOf: (part: string) => number
    /** Which part the pieces of a pool belong to, given the part they're attached to. */
    partOf: (pool: string, parent: string) => string
  },
): Promise<Model> {
  const load = async (element: PoolElement) => Promise.all(element.templates.map((name) => files.template(name)))
  const pool = await files.pool(startPool)
  const choices = (pool?.choices ?? []).filter((c) => (start ? c.templates.includes(start) : c.templates.length > 0))
  if (choices.length === 0) throw new Error(`Nothing to start from in ${startPool}`)
  const partStart = partOf(startPool, '')
  const random = createRandom(seedOf(partStart))
  const chosen = choices[Math.floor(random() * choices.length)]
  const first = await load(chosen)
  // Never turned at random: that's what the viewing angle is for.
  const firstTurns = 0
  const world: Space = { within: null, taken: [] }
  const firstBox = boxOf(first[0].size, firstTurns, 0, 0, 0)
  world.taken.push(firstBox)
  /** Chance for one spot: the same as long as the seed of its part is. */
  const chanceAt = (part: string, x: number, y: number, z: number) =>
    createRandom(seedOf(part) ^ Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ Math.imul(z + 1, 83492791))
  const pieces: Piece[] = [
    {
      templates: first,
      wear: chosen.wear,
      x: 0,
      y: 0,
      z: 0,
      turns: firstTurns,
      box: firstBox,
      depth: 0,
      space: world,
      inside: { within: firstBox, taken: [] },
      part: partStart,
    },
  ]

  /** Streets are flat, but the houses along them stand inside their piece, so it needs their height. */
  const makeRoom = async (box: Box, template: Template) => {
    if (airCarves || template.size[1] > 16) return
    for (const jigsaw of template.jigsaws) {
      const [front] = jigsaw.orientation.split('_')
      const [x, y, z] = [jigsaw.x + STEPS[front][0], jigsaw.y + STEPS[front][1], jigsaw.z + STEPS[front][2]]
      const isInside = [x, y, z].every((v, i) => v >= 0 && v < template.size[i])
      const target = isInside ? await files.pool(jigsaw.pool) : null
      if (!target) continue
      const fallback = await files.pool(target.fallback)
      for (const element of [...target.choices, ...(fallback?.choices ?? [])]) {
        for (const { size } of await load(element)) box.max[1] = Math.max(box.max[1], box.min[1] + size[1] + 1)
      }
    }
  }

  const connect = async (piece: Piece, jigsaw: Jigsaw) => {
    const orientation = turnOrientation(jigsaw.orientation, piece.turns)
    const [front, top] = orientation.split('_')
    const step = STEPS[front]
    const [jx, jz] = turnPosition(jigsaw.x, jigsaw.z, piece.turns)
    const meet = [piece.x + jx + step[0], piece.y + jigsaw.y + step[1], piece.z + jz + step[2]]
    const target = await files.pool(jigsaw.pool)
    if (!target) return
    const part = partOf(jigsaw.pool, piece.part)
    const random = chanceAt(part, meet[0], meet[1], meet[2])
    const fallback = await files.pool(target.fallback)
    const candidates = [
      ...(piece.depth < maxDepth ? shuffled(target.choices, random) : []),
      ...shuffled(fallback?.choices ?? [], random),
    ]
    const isInner = [0, 1, 2].every((i) => meet[i] >= piece.box.min[i] && meet[i] <= piece.box.max[i])
    const tried = new Set<PoolElement>()
    for (const element of candidates) {
      if (tried.has(element)) continue
      tried.add(element)
      if (element.feature) {
        pieces.push({
          templates: [],
          feature: element.feature,
          x: meet[0],
          y: meet[1],
          z: meet[2],
          turns: 0,
          box: { min: [meet[0], meet[1], meet[2]], max: [meet[0], meet[1], meet[2]] },
          depth: piece.depth + 1,
          space: piece.space,
          inside: { within: null, taken: [] },
          part,
        })
        return
      }
      // An empty choice means: leave this connector open.
      if (element.templates.length === 0) return
      const templates = await load(element)
      for (const turns of shuffled([0, 1, 2, 3], random)) {
        for (const other of shuffled(templates[0].jigsaws, random)) {
          const [otherFront, otherTop] = turnOrientation(other.orientation, turns).split('_')
          if (otherFront !== OPPOSITE[front] || other.name !== jigsaw.target) continue
          if (!jigsaw.rollable && otherTop !== top) continue
          const [ox, oz] = turnPosition(other.x, other.z, turns)
          const [x, y, z] = [meet[0] - ox, meet[1] - other.y, meet[2] - oz]
          const box = boxOf(templates[0].size, turns, x, y, z)
          // Whatever grows out of a piece shares the space that piece is in.
          const space = isInner ? piece.inside : piece.space
          if (space.within ? !holds(space.within, box) : isTooFar(box, reach)) continue
          if (space.taken.some((b) => touches(b, box))) continue
          space.taken.push(box)
          await makeRoom(box, templates[0])
          pieces.push({
            templates,
            wear: element.wear,
            x,
            y,
            z,
            turns,
            box,
            depth: piece.depth + 1,
            space,
            inside: { within: box, taken: [] },
            part,
          })
          return
        }
      }
    }
  }
  for (let i = 0; i < pieces.length && pieces.length < 600; i++) {
    const piece = pieces[i]
    for (const template of piece.templates.slice(0, 1)) {
      const order = shuffled(template.jigsaws, chanceAt(partStart, piece.x, piece.y, piece.z))
      for (const jigsaw of order) await connect(piece, jigsaw)
    }
  }

  const model = new Model()
  for (const piece of pieces) {
    if (piece.feature) placeFeature(model, piece, chanceAt(piece.part, piece.x, piece.y, piece.z))
    const chance = chanceAt(piece.part, piece.x, piece.y, piece.z)
    for (const [i, template] of piece.templates.entries()) {
      // Only ruins are weathered; on village streets it would just be specks.
      const wear = airCarves ? (piece.wear?.[i] ?? []) : []
      const rules = typeof wear === 'string' ? ((await files.wear?.(wear)) ?? []) : wear
      placeTemplate(model, weathered(template, rules, chance), piece.x, piece.y, piece.z, piece.turns, airCarves)
    }
  }
  return model
}

function weathered(template: Template, rules: WearRule[], random: () => number): Template {
  if (rules.length === 0) return template
  const blocks = template.blocks.map((b) => {
    // The first rule that strikes is the one that counts.
    const rule = rules.find(({ from, chance }) => from === b.state.id && random() < chance)
    return rule ? { ...b, state: rule.to } : b
  })
  return { ...template, blocks }
}

export function placeTemplate(
  model: Model,
  template: Template,
  x: number,
  y: number,
  z: number,
  turns: number,
  airCarves = true,
) {
  for (const b of template.blocks) {
    if (!airCarves && isAir(b.state)) continue
    const [bx, bz] = turnPosition(b.x, b.z, turns)
    model.set(x + bx, y + b.y, z + bz, turnState(b.state, turns))
  }
}

/** Trees and hay piles are grown by the game's code rather than stored, so these are simple versions. */
function placeFeature(model: Model, { feature = '', x, y, z }: Piece, random: () => number) {
  const wood = /oak|spruce|acacia/.exec(feature)?.[0]
  if (wood) {
    const trunk = wood === 'spruce' ? 7 : 4 + Math.floor(random() * 2)
    const layers = wood === 'spruce' ? [2, 1, 2, 1, 1] : wood === 'acacia' ? [3, 2] : [2, 2, 1, 1]
    layers.forEach((reach, layer) => {
      const height = y + trunk - (layers.length - 2) + layer
      for (let dx = -reach; dx <= reach; dx++) {
        for (let dz = -reach; dz <= reach; dz++) {
          const corner = Math.abs(dx) === reach && Math.abs(dz) === reach
          if (corner && (layer === layers.length - 1 || random() < 0.7)) continue
          if (!model.get(x + dx, height, z + dz)) model.set(x + dx, height, z + dz, block(`${wood}_leaves`))
        }
      }
    })
    for (let i = 0; i < trunk; i++) model.set(x, y + i, z, block(`${wood}_log`, { axis: 'y' }))
  } else if (/pile/.test(feature)) {
    const kind = /pile_(\w+)/.exec(feature)?.[1] ?? 'hay'
    const id = { hay: 'hay_block', melon: 'melon', snow: 'snow_block', ice: 'blue_ice', pumpkin: 'pumpkin' }[kind]
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]]) {
      if (id && !model.get(x + dx, y + dy, z + dz)) model.set(x + dx, y + dy, z + dz, block(id, { axis: 'y' }))
    }
  }
}
