import { cobbleTile, type Path } from './cobble'
import type { BlockState } from './model'

/** Blocks are drawn as 4 × 4 × 4 smaller cubes, enough for stairs, slabs, fences and doors. */
export const R = 4
export const [TOP, RIGHT, LEFT] = [0, 1, 2]
/** Axes as drawn: x to the lower right, y to the lower left, z up. */
type Box = [x1: number, x2: number, y1: number, y2: number, z1: number, z2: number]

const FULL: Box = [0, 4, 0, 4, 0, 4]
/** Small or flat things that would only be specks on paper. */
const SKIPPED =
  /(_carpet|pressure_plate|rail|redstone_wire|_button|lever|ladder|vine|_banner|tripwire|^torch|wall_torch|poppy|dandelion|tulip|cornflower|orchid|allium|bluet|daisy|rose_bush|peony|lilac|sunflower|_grass$|^grass$|fern|_sapling|bush|wheat|carrots|potatoes|beetroots|melon_stem|pumpkin_stem|sugar_cane|_mushroom$|_roots|sprouts|^snow$|nether_portal|item_frame|fire$|cobweb|repeater|comparator|barrier|^light$|structure_block|lily_pad|_wall_sign|candle|propagule|leaf_litter|wildflowers|petals|^potted_|flower_pot|glow_lichen|sculk_vein|turtle_egg|end_portal$)/

const plate = (direction: string): Box =>
  direction === 'north'
    ? [0, 4, 0, 1, 0, 4]
    : direction === 'south'
      ? [0, 4, 3, 4, 0, 4]
      : direction === 'west'
        ? [0, 1, 0, 4, 0, 4]
        : [3, 4, 0, 4, 0, 4]
const OPPOSITE: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east' }
const CLOCKWISE: Record<string, string> = { north: 'east', east: 'south', south: 'west', west: 'north' }

function stairBoxes({ facing = 'north', half = 'bottom', shape = 'straight' }: Record<string, string>): Box[] {
  const [low, high] = half === 'top' ? [2, 0] : [0, 2]
  const step = (a: string, b?: string): Box => {
    const box: Box = [0, 4, 0, 4, high, high + 2]
    for (const side of [a, b]) {
      if (side === 'north') box[3] = 2
      if (side === 'south') box[2] = 2
      if (side === 'west') box[1] = 2
      if (side === 'east') box[0] = 2
    }
    return box
  }
  const boxes: Box[] = [[0, 4, 0, 4, low, low + 2]]
  const right = CLOCKWISE[facing]
  const side = shape.endsWith('left') ? OPPOSITE[right] : right
  if (shape.startsWith('outer')) boxes.push(step(facing, side))
  else {
    boxes.push(step(facing))
    if (shape.startsWith('inner')) boxes.push(step(OPPOSITE[facing], side))
  }
  return boxes
}

function boxesOf({ id, props }: BlockState): Box[] {
  if (SKIPPED.test(id)) return []
  if (id.endsWith('_stairs')) return stairBoxes(props)
  if (id.endsWith('_slab')) {
    return props.type === 'double' ? [FULL] : [props.type === 'top' ? [0, 4, 0, 4, 2, 4] : [0, 4, 0, 4, 0, 2]]
  }
  if (/(_fence|_wall|_pane|iron_bars|copper_bars)$/.test(id)) {
    const isFence = id.endsWith('_fence')
    const [bottom, top] = isFence ? [2, 3] : [0, id.endsWith('_wall') ? 3 : 4]
    const has = (side: string) => !['false', 'none', undefined].includes(props[side])
    const arms: Box[] = []
    if (has('north')) arms.push([1, 3, 0, 2, bottom, top])
    if (has('south')) arms.push([1, 3, 2, 4, bottom, top])
    if (has('west')) arms.push([0, 2, 1, 3, bottom, top])
    if (has('east')) arms.push([2, 4, 1, 3, bottom, top])
    const needsPost = isFence || props.up === 'true' || arms.length === 0
    return needsPost ? [[1, 3, 1, 3, 0, 4], ...arms] : arms
  }
  if (id.endsWith('_fence_gate')) {
    return /north|south/.test(props.facing) ? [[0, 4, 1, 3, 1, 4]] : [[1, 3, 0, 4, 1, 4]]
  }
  if (id.endsWith('_trapdoor')) {
    if (props.open === 'true') return [plate(OPPOSITE[props.facing] ?? 'north')]
    return [props.half === 'top' ? [0, 4, 0, 4, 3, 4] : [0, 4, 0, 4, 0, 1]]
  }
  if (id.endsWith('_door')) {
    const closed = OPPOSITE[props.facing] ?? 'south'
    if (props.open !== 'true') return [plate(closed)]
    return [plate(props.hinge === 'left' ? CLOCKWISE[closed] : OPPOSITE[CLOCKWISE[closed]])]
  }
  if (id.endsWith('_bed')) return [[0, 4, 0, 4, 0, 2]]
  if (/chest$|^end_portal_frame$|^dragon_/.test(id)) return [[0, 4, 0, 4, 0, 3]]
  if (/^(soul_)?lantern$|_head$|_skull$|^bell$|^brewing_stand$/.test(id)) {
    return [props.hanging === 'true' ? [1, 3, 1, 3, 2, 4] : [1, 3, 1, 3, 0, 2]]
  }
  if (/chain$|end_rod|lightning_rod|^bamboo$|_sign$/.test(id)) {
    if (props.axis === 'x' || /east|west/.test(props.facing ?? '')) return [[0, 4, 1, 3, 1, 3]]
    if (props.axis === 'z' || /north|south/.test(props.facing ?? '')) return [[1, 3, 0, 4, 1, 3]]
    return [[1, 3, 1, 3, 0, 4]]
  }
  if (/^stonecutter$|lectern|grindstone|anvil|enchanting_table|campfire/.test(id)) return [[0, 4, 0, 4, 0, 2]]
  return [FULL]
}

export type Shape = {
  full: boolean
  /** Visible little faces: position in the block and which way they look. */
  quads: [x: number, y: number, z: number, face: number][]
}

const shapes = new WeakMap<BlockState, Shape>()

export function shapeOf(state: BlockState): Shape {
  const known = shapes.get(state)
  if (known) return known
  const filled = new Uint8Array(R * R * R)
  for (const [x1, x2, y1, y2, z1, z2] of boxesOf(state)) {
    for (let z = z1; z < z2; z++) {
      for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) filled[x + R * (y + R * z)] = 1
    }
  }
  const at = (x: number, y: number, z: number) => x < R && y < R && z < R && filled[x + R * (y + R * z)] === 1
  const quads: Shape['quads'] = []
  for (let z = 0; z < R; z++) {
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < R; x++) {
        if (!at(x, y, z)) continue
        if (!at(x, y, z + 1)) quads.push([x, y, z, TOP])
        if (!at(x + 1, y, z)) quads.push([x, y, z, RIGHT])
        if (!at(x, y + 1, z)) quads.push([x, y, z, LEFT])
      }
    }
  }
  const shape = { full: filled.every((f) => f === 1), quads }
  shapes.set(state, shape)
  return shape
}

/** Blocks of one material melt together, so a cobblestone stair joins a cobblestone wall. */
export const materialOf = (id: string) =>
  id
    .replace(/^(infested_|waxed_|mossy_|cracked_|suspicious_)/, '')
    .replace(/_(stairs|slab|wall|fence|fence_gate)$/, '')
    .replace(/bricks$/, 'brick')
    .replace(/^(gilded_|polished_|chiseled_polished_)?blackstone(_brick)?$/, 'blackstone')
    .replace(/^(grass_block|podzol|dirt|coarse_dirt)$/, 'soil')

/** Obsidian and cobblestone are shaded as part of their texture. */
export const hasOwnShading = (id: string) => /obsidian|cobble/.test(id)

type TextureOptions = {
  random: () => number
  /** 0 to 1: how much is drawn. */
  amount: number
  /** How big a block gets on paper: small blocks get fewer lines. */
  blockMm: number
  /** Distance between shading lines, or 0 for none. */
  shadeGapMm: number
  /** Which block of the wall this is, along and up, for patterns bigger than a block. */
  along: number
  height: number
}

/** Nearly black, with a few glints left white. */
function obsidian(id: string, face: number, { random, amount, blockMm, along, height }: TextureOptions): Path[] {
  const isSmall = blockMm < 1.7
  const glints = Array.from({ length: isSmall ? 0 : id.startsWith('crying') ? 6 : 4 }, () => ({
    x: random(),
    y: random(),
    length: 0.1 + random() * 0.16,
  }))
  // Slanted streaks on a grid of 16 × 16, like the pixels of the game.
  const isGlint = (x: number, y: number) => {
    const [px, py] = [(Math.floor(x * 16) + 0.5) / 16, (Math.floor(y * 16) + 0.5) / 16]
    return glints.some((g) => {
      const [dx, dy] = [px - g.x, py - g.y]
      return Math.abs(dx - dy) < g.length && Math.abs(dx + dy) < 0.09
    })
  }
  const paths: Path[] = []
  const hatch = (gapMm: number, start: number, at: (line: number, t: number) => [number, number]) => {
    const gap = gapMm / blockMm / Math.max(0.3, amount + 0.2)
    // Counted from the wall's corner, so lines run on from block to block.
    for (let n = Math.ceil(start / gap - 1e-9); n * gap < start + 1 - 1e-9; n++) {
      const line = n * gap - start
      let current: Path = []
      for (let k = 0; k <= 16; k++) {
        if (k < 16 && !isGlint(...at(line, (k + 0.5) / 16))) {
          if (current.length === 0) current = [at(line, k / 16)]
          continue
        }
        if (current.length > 0) paths.push([...current, at(line, k / 16)])
        current = []
      }
    }
  }
  if (isSmall) {
    if (face !== TOP) hatch(face === RIGHT ? 0.5 : 0.8, height, (y, t) => [t, y])
    return paths
  }
  hatch(face === TOP ? 0.7 : 0.5, height, (y, t) => [t, y])
  if (face === RIGHT) hatch(0.7, along, (x, t) => [x, t])
  return paths
}

/** Marks on one block face, from 0 to 1. The first number runs along the face, the second up it. */
export function texture({ id, props }: BlockState, face: number, options: TextureOptions): Path[] {
  const { random, amount, blockMm, along, height } = options
  if (/obsidian/.test(id)) return obsidian(id, face, options)
  // Below this only outlines and shading stay readable.
  if (blockMm < 1.7) return []
  // Close-set marks turn into a grey blot when blocks are small.
  if (blockMm < 2.8 && /brick|cobble|blackstone|basalt|purpur|gold_block|magma|chain|bars/.test(id)) return []

  const paths: Path[] = []
  const side = face !== TOP
  const isLarge = blockMm > 4.5
  const across = (y: number, from = 0, to = 1) => paths.push([[from, y], [to, y]])
  const up = (x: number, from = 0, to = 1) => paths.push([[x, from], [x, to]])
  const box = (x: number, y: number, w: number, h: number) =>
    paths.push([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]])
  const some = (n: number, draw: () => void) => {
    for (let i = 0; i < n; i++) if (random() < amount) draw()
  }
  const dash = (length: number) => {
    const [x, y] = [0.05 + random() * (0.9 - length), 0.1 + random() * 0.8]
    paths.push([[x, y], [x + length, y]])
  }
  /** A small stepped mark, like a few darker pixels in a row. */
  const steps = () => {
    const [x, y, d] = [0.05 + random() * 0.6, 0.1 + random() * 0.7, random() < 0.5 ? 0.07 : -0.07]
    paths.push([[x, y], [x + 0.13, y], [x + 0.13, y + d], [x + 0.28, y + d]])
  }
  const moss = () => {
    const [x, y] = [0.1 + random() * 0.7, 0.1 + random() * 0.7]
    paths.push([[x, y + 0.09], [x + 0.04, y], [x + 0.08, y + 0.1], [x + 0.12, y], [x + 0.16, y + 0.08]])
  }
  const isWooden = /oak|spruce|birch|acacia|jungle|crimson|warped|mangrove|cherry/.test(id)

  if (id.endsWith('_door')) {
    if (blockMm > 2.2) {
      box(0.15, 0.12, 0.7, 0.32)
      box(0.15, 0.56, 0.7, 0.32)
    }
  } else if (isWooden && /planks|_(stairs|slab|fence|fence_gate|trapdoor)$/.test(id)) {
    const boards = blockMm > 3 ? 4 : 2
    for (let i = 0; i < boards; i++) {
      across(i / boards)
      if (blockMm < 3.5 || id.endsWith('fence')) continue
      // The boards end in a different place in every row.
      if (random() < amount) up([0.12, 0.62, 0.37, 0.87][(i + along) % 4], i / boards, (i + 1) / boards)
      if (isLarge && random() < amount * 0.6) {
        const x = random() * 0.6
        across((i + 0.35 + random() * 0.3) / boards, x, x + 0.15 + random() * 0.2)
      }
    }
  } else if (/chiseled.*brick|chiseled_polished/.test(id)) {
    box(0.1, 0.1, 0.8, 0.8)
    box(0.3, 0.3, 0.4, 0.4)
  } else if (/brick(s|_|$)/.test(id)) {
    if (random() < amount + 0.2) {
      across(0)
      across(0.5)
      up(0.25, 0, 0.5)
      up(0.75, 0.5, 1)
    }
    if (id.startsWith('cracked') && blockMm > 3.5) {
      const x = 0.3 + random() * 0.3
      paths.push([[x, 0.95], [x + 0.08, 0.72], [x - 0.06, 0.6], [x + 0.1, 0.35], [x + 0.02, 0.15]])
    }
    if (id.startsWith('mossy')) some(3, moss)
  } else if (/purpur_block/.test(id)) {
    box(0, 0, 0.5, 0.5)
    box(0.5, 0.5, 0.5, 0.5)
  } else if (/hay_block/.test(id)) {
    if (props.axis === 'y' && !side) for (const d of [0.12, 0.3]) box(d, d, 1 - d * 2, 1 - d * 2)
    else {
      for (const x of [0.15, 0.38, 0.62, 0.85]) up(x, random() * 0.15, 0.85 + random() * 0.15)
      across(0.25)
      across(0.75)
    }
  } else if (/_log$|_wood$|_stem$|_hyphae$|pillar|basalt|bone_block/.test(id)) {
    const axis = props.axis ?? 'y'
    const isEnd = axis === 'y' ? !side : axis === 'x' ? face === RIGHT : face === LEFT
    // On top, the first direction runs along x; on the sides, along the wall.
    const isUpright = axis === 'y' || (!side && axis === 'z')
    if (isEnd) {
      box(0.14, 0.14, 0.72, 0.72)
      if (blockMm > 3) box(0.34, 0.34, 0.32, 0.32)
    } else {
      const lines = blockMm > 3 ? 5 : 2
      for (let i = 1; i < lines; i++) {
        // Bark is torn: every line has a gap somewhere.
        const gap = isWooden && blockMm > 3 && !id.startsWith('stripped') ? 0.1 + random() * 0.7 : 1
        const draw = isUpright ? up : across
        draw(i / lines, 0, gap)
        if (gap < 1) draw(i / lines, gap + 0.14, 1)
      }
    }
  } else if (/cobble/.test(id)) {
    const { span, blocks } = cobbleTile(blockMm, face === RIGHT && options.shadeGapMm > 0 ? 0.65 : 0)
    const { outlines, shading } = blocks[(along % span) + (height % span) * span]
    for (const stone of outlines) if (random() < amount + 0.2) paths.push(stone)
    paths.push(...shading)
    if (id.startsWith('mossy') && isLarge) some(4, moss)
  } else if (/blackstone|deepslate/.test(id)) {
    some(isLarge ? 5 : 3, steps)
    if (id.startsWith('gilded')) some(2, () => box(0.15 + random() * 0.6, 0.15 + random() * 0.6, 0.12, 0.12))
  } else if (/cut_.*sandstone|smooth_sandstone|chiseled/.test(id)) {
    if (side) across(0.65)
    if (side && id.startsWith('chiseled')) box(0.25, 0.15, 0.5, 0.35)
  } else if (/sandstone/.test(id)) {
    if (side) {
      across(0.8)
      some(2, () => {
        const x = random() * 0.5
        across(0.2 + random() * 0.45, x, x + 0.25 + random() * 0.25)
      })
    } else some(1, () => dash(0.08))
  } else if (/leaves/.test(id)) {
    some(isLarge ? 7 : 3, () => {
      const [x, y] = [0.08 + random() * 0.66, 0.08 + random() * 0.66]
      if (random() < 0.5) paths.push([[x, y], [x + 0.18, y], [x + 0.18, y + 0.16]])
      else paths.push([[x, y + 0.16], [x, y], [x + 0.1, y], [x + 0.1, y - 0.07]])
    })
  } else if (/^(grass_block|podzol)$/.test(id)) {
    if (side) {
      paths.push([[0, 0.7], [0.25, 0.7], [0.25, 0.55], [0.5, 0.55], [0.5, 0.75], [0.75, 0.75], [0.75, 0.6], [1, 0.6], [1, 0.7]])
      if (isLarge) some(2, () => dashBelow(paths, random))
    } else {
      some(isLarge ? 3 : 1, () => {
        const [x, y] = [0.1 + random() * 0.75, 0.1 + random() * 0.7]
        if (random() < 0.5) paths.push([[x, y], [x + 0.06, y + 0.1]], [[x + 0.06, y + 0.1], [x + 0.12, y]])
      })
    }
  } else if (/farmland/.test(id)) {
    if (!side) for (const y of [0, 1 / 3, 2 / 3]) across(y)
  } else if (/netherrack|nylium/.test(id)) {
    some(isLarge ? 5 : 2, steps)
  } else if (/dirt|gravel|soul_/.test(id)) {
    some(isLarge ? 3 : 1, () => (random() < 0.4 ? box(0.1 + random() * 0.7, 0.1 + random() * 0.7, 0.08, 0.08) : dash(0.18)))
  } else if (/^end_stone$/.test(id)) {
    some(isLarge ? 3 : 1, () => box(0.1 + random() * 0.7, 0.1 + random() * 0.7, 0.12, 0.07))
  } else if (/^(red_)?sand$/.test(id)) {
    some(isLarge ? 4 : 1, () => dash(0.05))
  } else if (/^stone$|^smooth_stone|andesite|diorite|granite/.test(id)) {
    some(isLarge ? 4 : 2, () => dash(0.15 + random() * 0.2))
  } else if (/^cactus$/.test(id)) {
    if (side) for (const x of [0.2, 0.4, 0.6, 0.8]) up(x)
    else box(0.25, 0.25, 0.5, 0.5)
  } else if (/^bedrock$/.test(id)) {
    some(6, steps)
  } else if (/^(water|lava)$/.test(id)) {
    if (!side) {
      some(1, () => {
        const y = 0.2 + random() * 0.6
        paths.push([[0.1, y], [0.3, y - 0.1], [0.5, y], [0.7, y - 0.1], [0.9, y]])
      })
    }
  } else if (/glass/.test(id)) {
    paths.push([[0.2, 0.45], [0.55, 0.8]], [[0.45, 0.4], [0.65, 0.6]])
  } else if (/gold_block/.test(id)) {
    box(0.2, 0.2, 0.6, 0.6)
  } else if (/chest$/.test(id)) {
    if (side) {
      across(0.45)
      // The lock is only on the front.
      if (props.facing === (face === RIGHT ? 'east' : 'south')) box(0.42, 0.34, 0.16, 0.2)
    }
  } else if (/bookshelf/.test(id)) {
    if (side) {
      for (const y of [0.08, 0.5, 0.92]) across(y)
      for (const x of [0.15, 0.3, 0.42, 0.6, 0.75, 0.88]) up(x, x > 0.5 ? 0.5 : 0.08, x > 0.5 ? 0.92 : 0.5)
    }
  } else if (/barrel|furnace|smoker|crafting|loom|cartography|smithing|lodestone|magma|composter/.test(id)) {
    box(0.15, 0.15, 0.7, 0.7)
    if (/furnace|smoker/.test(id) && side) box(0.3, 0.2, 0.4, 0.25)
  }
  return paths
}

/** A speck of dirt under the grass on the side of a block. */
function dashBelow(paths: Path[], random: () => number) {
  const [x, y] = [0.05 + random() * 0.7, 0.08 + random() * 0.35]
  paths.push([[x, y], [x + 0.18, y]])
}
