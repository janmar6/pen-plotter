import { describe, expect, it } from 'vitest'
import { buildBlueprint, parseBlueprint } from '../structures/blueprint'
import { looksSame } from '../structures/build'
import { buildEndIsland } from '../structures/end'
import { type GameFiles, indexArchive, type Jigsaw, type Template } from '../structures/game-files'
import { assemble } from '../structures/jigsaw'
import { defaultStructure, STRUCTURE_KINDS, variantsOf } from '../structures/kinds'
import { block, Model } from '../structures/model'
import { renderModel, type RenderOptions } from '../structures/render'
import { buildSkyblock } from '../structures/skyblock'
import { shapeOf } from '../structures/shapes'

const plain: RenderOptions = { width: 100, height: 100, view: 0, texture: 0, shade: 0, grid: false, seed: 1 }
const modelOf = (...cells: [number, number, number, string][]) => {
  const model = new Model()
  for (const [x, y, z, id] of cells) model.set(x, y, z, block(id))
  return model
}
const inkOf = (paths: { x: number; y: number }[][]) =>
  paths.reduce(
    (sum, path) => sum + path.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - path[i].x, p.y - path[i].y), 0),
    0,
  )

describe('structure drawing', () => {
  it('draws a single cube as nine edges that fill the area', () => {
    const paths = renderModel(modelOf([0, 0, 0, 'stone']), plain)
    // Six rim edges and three inner ones, each as long as half the height.
    expect(inkOf(paths)).toBeCloseTo(9 * 50, 3)
    const points = paths.flat()
    expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0)
    expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(100)
    expect(Math.max(...points.map((p) => p.x))).toBeLessThanOrEqual(100)
  })

  it('leaves out blocks hidden behind others', () => {
    const front = modelOf([2, 2, 2, 'stone'])
    const both = modelOf([2, 2, 2, 'stone'], [0, 0, 0, 'dirt'])
    expect(inkOf(renderModel(both, plain))).toBeCloseTo(inkOf(renderModel(front, plain)), 3)
  })

  it('joins blocks of one material, unless every block is outlined', () => {
    const wall = modelOf([0, 0, 0, 'stone'], [1, 0, 0, 'stone'])
    expect(inkOf(renderModel(wall, { ...plain, grid: true }))).toBeGreaterThan(inkOf(renderModel(wall, plain)))
  })

  it('stays inside the area with texture and shading, from every side', () => {
    const model = modelOf([0, 0, 0, 'stone_bricks'], [1, 0, 0, 'oak_planks'], [0, 0, 1, 'obsidian'], [0, 1, 0, 'oak_log'])
    for (const view of [0, 1, 2, 3]) {
      for (const p of renderModel(model, { ...plain, view, texture: 1, shade: 5 }).flat()) {
        expect(p.x).toBeGreaterThan(-0.001)
        expect(p.x).toBeLessThan(100.001)
        expect(p.y).toBeGreaterThan(-0.001)
        expect(p.y).toBeLessThan(100.001)
      }
    }
  })

  it('shows wires in front of blocks, not behind them', () => {
    const cube = modelOf([0, 0, 0, 'glowstone'])
    const bare = inkOf(renderModel(cube, plain))
    const line = (height: number): [number, number, number][] => [[0.2, height, 0.3], [0.5, height, 0.3]]
    cube.wires.push({ points: line(-0.2) })
    expect(inkOf(renderModel(cube, plain))).toBeCloseTo(bare, 3)
    cube.wires.push({ points: line(1.2) })
    expect(inkOf(renderModel(cube, plain))).toBeGreaterThan(bare + 10)
  })

  it('knows partial shapes', () => {
    expect(shapeOf(block('stone')).full).toBe(true)
    expect(shapeOf(block('stone_slab', { type: 'bottom' })).full).toBe(false)
    expect(shapeOf(block('poppy')).quads).toHaveLength(0)
  })
})

describe('structure sources', () => {
  it('reads files from a piece of an archive', () => {
    const [name, body] = [new TextEncoder().encode('a.txt'), new TextEncoder().encode('hello')]
    const bytes = new Uint8Array(30 + name.length + body.length + 16)
    const view = new DataView(bytes.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(6, 8, true)
    view.setUint16(26, name.length, true)
    bytes.set(name, 30)
    bytes.set(body, 35)
    view.setUint32(40, 0x08074b50, true)
    view.setUint32(48, body.length, true)
    expect(new TextDecoder().decode(indexArchive(bytes.buffer).get('a.txt'))).toBe('hello')
  })

  it('builds a temple from a blueprint, without its cellar', () => {
    const text = '{{layered blueprint|name=x|A=Cut Sandstone|B=Sandstone Stairs-rot90|----Layer -1|\nA\n|----Layer 0|\n B\n A\n}}'
    const model = buildBlueprint(parseBlueprint(text), () => 0)
    expect(model.count).toBe(2)
    expect(model.get(1, 0, 1)?.id).toBe('cut_sandstone')
    // The stairs climb towards the wall.
    expect(model.get(1, 0, 0)?.props.facing).toBe('south')
  })

  it('fits houses above flat streets', async () => {
    const cube = (size: [number, number, number], id: string, jigsaws: Jigsaw[]): Template => ({
      size,
      blocks: [{ x: 0, y: 0, z: 0, state: block(id) }],
      jigsaws,
    })
    const door = { name: 'door', target: 'door', rollable: false }
    const templates: Record<string, Template> = {
      street: cube([8, 2, 8], 'dirt_path', [{ ...door, x: 1, y: 1, z: 3, pool: 'houses', orientation: 'east_up' }]),
      house: cube([3, 6, 3], 'oak_planks', [{ ...door, x: 0, y: 0, z: 1, pool: 'none', orientation: 'west_up' }]),
    }
    const files: GameFiles = {
      names: [],
      template: async (name) => templates[name],
      pool: async (name) =>
        name === 'none' || name === 'empty'
          ? null
          : { choices: [{ templates: [name === 'houses' ? 'house' : 'street'] }], fallback: 'empty' },
    }
    // The start piece keeps its own size, so the house belongs to the street after it.
    templates.start = cube([1, 2, 1], 'stone', [
      { ...door, x: 0, y: 1, z: 0, name: 'street', target: 'street', pool: 'streets', orientation: 'east_up' },
    ])
    templates.street.jigsaws.push({
      ...door, x: 0, y: 1, z: 0, name: 'street', target: 'street', pool: 'none', orientation: 'west_up',
    })
    const pool = files.pool
    files.pool = async (name) => (name === 'begin' ? { choices: [{ templates: ['start'] }], fallback: 'empty' } : pool(name))
    const model = await assemble(files, 'begin', { maxDepth: 3, airCarves: false, seedOf: () => 1, partOf: () => 'all' })
    const ids: string[] = []
    model.forEach((_x, _y, _z, state) => ids.push(state.id))
    expect(ids).toContain('oak_planks')
  })

  it('changes only the End island towers with a new tower seed, two of them caged', () => {
    const roofs = (model: Model) => model.wires.filter((w) => w.points.length === 3).length
    expect(roofs(buildEndIsland(3))).toBe(2 * 2)
    expect(roofs(buildEndIsland(3, 8))).toBe(2 * 2)
    const [first, second] = [buildEndIsland(3), buildEndIsland(3, 8)]
    expect(looksSame(first, second, 'endIsland')).toBe(false)
    expect(second.get(0, 0, 20)?.id).toBe(first.get(0, 0, 20)?.id)
  })

  it('builds inside a big empty hall, and wears it down', async () => {
    const link = { name: 'link', target: 'link', rollable: false, pool: 'none' }
    const one = (id: string, jigsaws: Jigsaw[]): Template => ({
      size: [2, 2, 2],
      blocks: [{ x: 0, y: 0, z: 0, state: block(id) }],
      jigsaws,
    })
    const templates: Record<string, Template> = {
      hall: { ...one('air', [{ ...link, x: 3, y: 0, z: 3, pool: 'rooms', orientation: 'east_up' }]), size: [12, 5, 12] },
      room: one('stone', [
        { ...link, x: 0, y: 0, z: 0, orientation: 'west_up' },
        { ...link, x: 1, y: 0, z: 0, pool: 'annexes', orientation: 'east_up' },
      ]),
      annex: one('dirt', [{ ...link, x: 0, y: 0, z: 0, orientation: 'west_up' }]),
    }
    const pools: Record<string, string> = { begin: 'hall', rooms: 'room', annexes: 'annex' }
    const files: GameFiles = {
      names: [],
      template: async (name) => templates[name],
      pool: async (name) =>
        pools[name] ? { choices: [{ templates: [pools[name]], wear: ['old'] }], fallback: 'none' } : null,
      wear: async () => [{ from: 'dirt', chance: 1, to: block('gravel') }],
    }
    const model = await assemble(files, 'begin', { maxDepth: 3, airCarves: true, seedOf: () => 1, partOf: () => 'all' })
    const ids: string[] = []
    model.forEach((_x, _y, _z, state) => ids.push(state.id))
    expect(ids.sort()).toEqual(['gravel', 'stone'])
  })

  it('repeats the End island for one seed', () => {
    expect(buildEndIsland(3).count).toBe(buildEndIsland(3).count)
    expect(buildEndIsland(3).count).not.toBe(buildEndIsland(4).count)
  })

  it('builds the SkyBlock island from the original amounts', () => {
    const counts: Record<string, number> = {}
    buildSkyblock(() => 0.9).forEach((_x, _y, _z, { id }) => (counts[id] = (counts[id] ?? 0) + 1))
    expect(counts).toMatchObject({ dirt: 54, grass_block: 26, bedrock: 1, chest: 1 })
  })

  it('has settings for every kind and lists versions', () => {
    for (const kind of STRUCTURE_KINDS) expect(defaultStructure(kind, 1).kind).toBe(kind)
    expect(variantsOf('house', ['village/plains/houses/plains_small_house_1'])).toEqual([
      { id: 'village/plains/houses/plains_small_house_1', label: 'Small house 1', group: 'Plains' },
    ])
  })
})
