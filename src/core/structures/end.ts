import { createNoise, createRandom } from '../pattern-tools'
import type { GameFiles, Template } from './game-files'
import { placeTemplate } from './jigsaw'
import { block, Model, turnPosition } from './model'

type Offset = [number, number, number]
type Piece = { template: Template; x: number; y: number; z: number; turns: number; branch: number }
/** Adds a part of the city to the list; false when it doesn't fit. */
type Part = (list: Piece[], depth: number, parent: Piece, offset: Offset) => boolean

/** Where bridges leave a tower, and how far they're turned. */
const TOWER_SIDES: [number, Offset][] = [
  [0, [1, -1, 0]],
  [1, [6, -1, 1]],
  [3, [0, -1, 5]],
  [2, [5, -1, 6]],
]
const FAT_TOWER_SIDES: [number, Offset][] = [
  [0, [4, -1, 0]],
  [1, [12, -1, 4]],
  [3, [0, -1, 8]],
  [2, [8, -1, 12]],
]

function boundsOf({ template, x, y, z, turns }: Piece) {
  const [dx, dz] = turnPosition(template.size[0] - 1, template.size[2] - 1, turns)
  return [
    [x + Math.min(0, dx), x + Math.max(0, dx)],
    [y, y + template.size[1] - 1],
    [z + Math.min(0, dz), z + Math.max(0, dz)],
  ]
}
function collide(p: Piece, q: Piece) {
  const [a, b] = [boundsOf(p), boundsOf(q)]
  return a.every(([low, high], i) => low <= b[i][1] && high >= b[i][0])
}

/** Towers, bridges and houses, joined by the same kind of steps as in the game. */
export async function buildEndCity(files: GameFiles, random: () => number, size: number): Promise<Model> {
  const prefix = 'end_city/'
  const names = files.names.filter((n) => n.startsWith(prefix))
  const templates = new Map(
    await Promise.all(names.map(async (n) => [n.slice(prefix.length), await files.template(n)] as const)),
  )
  const roll = (n: number) => Math.floor(random() * n)
  const pieces: Piece[] = []
  let shipPlaced = false
  let branches = 0

  const next = (list: Piece[], parent: Piece, offset: Offset, name: string, turn = 0): Piece => {
    const [dx, dz] = turnPosition(offset[0], offset[2], parent.turns)
    const template = templates.get(name)
    if (!template) throw new Error(`Structure ${name} is missing`)
    const piece = {
      template,
      x: parent.x + dx,
      y: parent.y + offset[1],
      z: parent.z + dz,
      turns: (parent.turns + turn) % 4,
      branch: 0,
    }
    list.push(piece)
    return piece
  }

  /** Adds a whole branch, or nothing when it would run into something. */
  const attach = (list: Piece[], part: Part, depth: number, parent: Piece, offset: Offset = [0, 0, 0]) => {
    if (depth > size) return false
    const branch: Piece[] = []
    if (!part(branch, depth, parent, offset)) return false
    // A branch may overlap the part it grows from, but no other branch.
    if (branch.some((p) => list.some((q) => q.branch !== parent.branch && collide(p, q)))) return false
    branches++
    for (const p of branch) p.branch = branches
    list.push(...branch)
    return true
  }
  const bridges = (list: Piece[], depth: number, from: Piece, sides: [number, Offset][]) => {
    for (const [turn, offset] of sides) {
      if (random() < 0.5) continue
      const start: Piece[] = []
      const end = next(start, from, offset, 'bridge_end', turn)
      if (attach(list, bridge, depth + 1, end)) list.push(end)
    }
  }

  const house: Part = (list, depth, parent, offset) => {
    let p = next(list, parent, offset, 'base_floor')
    const floors = roll(3)
    if (floors === 0) {
      next(list, p, [-1, 4, -1], 'base_roof')
      return true
    }
    p = next(list, p, [-1, 0, -1], 'second_floor_2')
    if (floors === 1) p = next(list, p, [-1, 8, -1], 'second_roof')
    else {
      p = next(list, p, [-1, 4, -1], 'third_floor_2')
      p = next(list, p, [-1, 8, -1], 'third_roof')
    }
    attach(list, tower, depth + 1, p)
    return true
  }
  const tower: Part = (list, depth, parent) => {
    let p = next(list, parent, [3 + roll(2), -3, 3 + roll(2)], 'tower_base')
    p = next(list, p, [0, 7, 0], 'tower_piece')
    let from: Piece | null = roll(3) === 0 ? p : null
    const height = 1 + roll(3)
    for (let i = 0; i < height; i++) {
      p = next(list, p, [0, 4, 0], 'tower_piece')
      if (i < height - 1 && random() < 0.5) from = p
    }
    if (from) bridges(list, depth, from, TOWER_SIDES)
    if (from || !attach(list, fatTower, depth + 1, p)) next(list, p, [-1, 4, -1], 'tower_top')
    return true
  }
  const fatTower: Part = (list, depth, parent) => {
    let p = next(list, parent, [-3, 4, -3], 'fat_tower_base')
    p = next(list, p, [0, 4, 0], 'fat_tower_middle')
    for (let i = 0; i < 2 && roll(3) !== 0; i++) {
      p = next(list, p, [0, 8, 0], 'fat_tower_middle')
      bridges(list, depth, p, FAT_TOWER_SIDES)
    }
    next(list, p, [-2, 8, -2], 'fat_tower_top')
    return true
  }
  const bridge: Part = (list, depth, parent) => {
    const length = 1 + roll(4)
    let p = next(list, parent, [0, 0, -4], 'bridge_piece')
    let rise = 0
    for (let i = 0; i < length; i++) {
      if (random() < 0.5) {
        p = next(list, p, [0, rise, -4], 'bridge_piece')
        rise = 0
      } else {
        const steep = random() < 0.5
        p = next(list, p, [0, rise, steep ? -4 : -8], steep ? 'bridge_steep_stairs' : 'bridge_gentle_stairs')
        rise = 4
      }
    }
    if (!shipPlaced && roll(Math.max(1, 6 - depth)) === 0) {
      next(list, p, [-8 + roll(8), rise, -40 + roll(6)], 'ship')
      shipPlaced = true
    } else if (!attach(list, house, depth + 1, p, [-3, rise + 1, -11])) return false
    next(list, p, [4, rise, 0], 'bridge_end', 2)
    return true
  }

  const start: Piece = { template: await files.template(`${prefix}base_floor`), x: 0, y: 0, z: 0, turns: 0, branch: 0 }
  pieces.push(start)
  let p = next(pieces, start, [-1, 0, -1], 'second_floor_1')
  p = next(pieces, p, [-1, 4, -1], 'third_floor_1')
  p = next(pieces, p, [-1, 8, -1], 'third_roof')
  attach(pieces, tower, 1, p)

  const model = new Model()
  // Without the empty blocks, so pieces never cut holes in each other.
  for (const { template, x, y, z, turns } of pieces) placeTemplate(model, template, x, y, z, turns, false)
  return model
}

/** Iron bars around (x, z): walls of five blocks wide and three high, and a flat roof of bars. */
function addCage(model: Model, x: number, y: number, z: number) {
  const [half, top] = [2, y + 3]
  const steps = [-2, -1, 0, 1, 2]
  const walls: [string, (along: number, height: number) => [number, number, number]][] = [
    ['north', (a, h) => [x + a, h, z - half]],
    ['south', (a, h) => [x + a, h, z + half]],
    ['west', (a, h) => [x - half, h, z + a]],
    ['east', (a, h) => [x + half, h, z + a]],
  ]
  for (const [facing, at] of walls) {
    for (const a of steps) model.wires.push({ points: [at(a, y), at(a, top)], facing })
    model.wires.push({ points: [at(-half, y), at(half, y)], facing })
  }
  for (const a of steps.slice(1, -1)) {
    model.wires.push({ points: [[x + a, top, z - half], [x + a, top, z + half]] })
    model.wires.push({ points: [[x - half, top, z + a], [x + half, top, z + a]] })
  }
  model.wires.push({ points: [[x - half, top, z + half], [x - half, top, z - half], [x + half, top, z - half]] })
  model.wires.push({ points: [[x - half, top, z + half], [x + half, top, z + half], [x + half, top, z - half]] })
}

/** The dragon's island: a floating disc of end stone with ten obsidian pillars around the portal. */
export function buildEndIsland(seed: number, towerSeed = seed): Model {
  const model = new Model()
  const noise = createNoise(seed)
  const radius = 54
  const stone = block('end_stone')
  const surface = (x: number, z: number) => Math.round(noise(x / 16, z / 16) * 2.2)
  for (let x = -radius - 10; x <= radius + 10; x++) {
    for (let z = -radius - 10; z <= radius + 10; z++) {
      const edge = Math.hypot(x, z) / (radius + noise(x / 14 + 50, z / 14) * 9)
      if (edge > 1) continue
      const top = surface(x, z)
      const depth = Math.max(1, Math.round((1 - edge ** 2) * 16 + noise(x / 7, z / 7 + 90) * 3) + 1)
      for (let y = top - depth; y <= top; y++) model.set(x, y, z, stone)
    }
  }
  const [obsidian, bedrock] = [block('obsidian'), block('bedrock')]
  const chance = createRandom(towerSeed)
  // Every pillar has its own thickness and height, dealt out around the circle at random.
  const order = Array.from({ length: 10 }, (_, i) => ({ i, sort: chance() })).sort((a, b) => a.sort - b.sort)
  order.forEach(({ i }, place) => {
    const angle = (place / 10) * Math.PI * 2
    const [cx, cz] = [Math.round(42 * Math.cos(angle)), Math.round(42 * Math.sin(angle))]
    const thick = 2 + Math.floor(i / 3)
    const top = 14 + i * 3
    for (let dx = -thick; dx <= thick; dx++) {
      for (let dz = -thick; dz <= thick; dz++) {
        if (dx * dx + dz * dz > thick * thick + 1) continue
        for (let y = -4; y <= top; y++) model.set(cx + dx, y, cz + dz, obsidian)
      }
    }
    model.set(cx, top + 1, cz, bedrock)
    model.set(cx, top + 2, cz, block('glass'))
    // The same two pillars as in the game have their crystal caged in.
    if (i !== 1 && i !== 2) return
    addCage(model, cx + 0.5, top + 1, cz + 0.5)
  })
  const base = Math.max(0, surface(0, 0)) + 1
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const distance = Math.hypot(dx, dz)
      if (distance > 3.5) continue
      model.set(dx, base, dz, bedrock)
      if (distance > 2.5) model.set(dx, base + 1, dz, bedrock)
    }
  }
  for (let y = 1; y <= 4; y++) model.set(0, base + y, 0, bedrock)
  return model
}
