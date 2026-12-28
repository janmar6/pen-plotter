import { createNoise, createRandom } from '../pattern-tools'
import { fetchTemple } from './blueprint'
import { buildEndCity, buildEndIsland } from './end'
import type { GameFiles } from './game-files'
import { assemble, placeTemplate } from './jigsaw'
import { BASTIONS, resolveVariant, seedOf, type StructureSettings } from './kinds'
import { block, Model } from './model'
import { buildSkyblock } from './skyblock'

/** What the land is made of: the surface, and what's under it. */
const GROUND: Record<string, [string, string]> = {
  plains: ['grass_block', 'dirt'],
  savanna: ['grass_block', 'dirt'],
  taiga: ['grass_block', 'dirt'],
  snowy: ['snow_block', 'dirt'],
  desert: ['sand', 'sandstone'],
  nether: ['netherrack', 'netherrack'],
  end: ['end_stone', 'end_stone'],
}

/** A patch of land around everything that stands on it, with an uneven rim. */
function addGround(model: Model, kind: string, seed: number, level: number, reach: number, join = 0) {
  const noise = createNoise(seed)
  const [surface, below] = GROUND[kind]
  const key = (x: number, z: number) => (x + 512) * 1024 + z + 512
  const columns = new Set<number>()
  model.forEach((x, y, z) => {
    if (y <= level + 3) columns.add(key(x, z))
  })
  const land = new Set<number>()
  for (const column of columns) {
    const [cx, cz] = [Math.floor(column / 1024) - 512, (column % 1024) - 512]
    for (let dx = -reach - 1; dx <= reach + 1; dx++) {
      for (let dz = -reach - 1; dz <= reach + 1; dz++) {
        const [x, z] = [cx + dx, cz + dz]
        if (Math.hypot(dx, dz) <= reach + noise(x / 5, z / 5) * 1.8) land.add(key(x, z))
      }
    }
  }
  // Gaps narrower than this are land too, so separate patches grow together.
  const filled = [...columns, ...land]
  if (join > 0) {
    const cells = filled.map((column) => [Math.floor(column / 1024) - 512, (column % 1024) - 512])
    const lines = (along: 0 | 1) => {
      const byLine = new Map<number, number[]>()
      for (const cell of cells) {
        const line = byLine.get(cell[1 - along])
        if (line) line.push(cell[along])
        else byLine.set(cell[1 - along], [cell[along]])
      }
      for (const [line, places] of byLine) {
        places.sort((a, b) => a - b)
        for (let i = 1; i < places.length; i++) {
          if (places[i] - places[i - 1] > join) continue
          for (let v = places[i - 1] + 1; v < places[i]; v++) land.add(along === 0 ? key(v, line) : key(line, v))
        }
      }
    }
    lines(0)
    lines(1)
  }
  for (const column of land) {
    const [x, z] = [Math.floor(column / 1024) - 512, (column % 1024) - 512]
    if (!model.get(x, level, z)) model.set(x, level, z, block(surface))
    if (!model.get(x, level - 1, z)) model.set(x, level - 1, z, block(below))
  }
}

export async function buildStructure(settings: StructureSettings, files: GameFiles): Promise<Model> {
  const { kind } = settings
  const seedFor = (part: string) => seedOf(settings, part)
  const random = createRandom(settings.seed)
  const groundSeed = seedFor('Ground')
  const variant = resolveVariant(settings, files.names)?.id ?? ''

  switch (kind) {
    case 'village': {
      const model = await assemble(files, `village/${variant}/town_centers`, {
        maxDepth: settings.size,
        airCarves: false,
        seedOf: seedFor,
        partOf: (pool) =>
          /streets|town_centers|terminators/.test(pool) ? 'Streets' : /houses/.test(pool) ? 'Houses' : 'Details',
      })
      if (settings.ground) addGround(model, variant, groundSeed, 0, 3, 14)
      return model
    }
    case 'outpost': {
      const model = await assemble(files, 'pillager_outpost/base_plates', {
        maxDepth: 7,
        airCarves: false,
        seedOf: seedFor,
        partOf: () => 'Camp',
      })
      if (settings.ground) addGround(model, 'plains', groundSeed, 0, 3, 40)
      return model
    }
    case 'bastion':
      return assemble(files, 'bastion/starts', {
        maxDepth: 6,
        airCarves: true,
        start: BASTIONS[variant],
        seedOf: seedFor,
        // The files call the lower half of a rampart a wall, except in the treasure room.
        partOf: (pool, parent) =>
          /rampart|wall_bases|(bridge|hoglin_stable)\/walls/.test(pool) || parent === 'Ramparts'
            ? 'Ramparts'
            : 'Main building',
      })
    case 'desertTemple':
    case 'jungleTemple': {
      const model = await fetchTemple(kind, random)
      if (settings.ground) addGround(model, kind === 'desertTemple' ? 'desert' : 'plains', groundSeed, 0, 3)
      return model
    }
    case 'endCity': {
      const model = await buildEndCity(files, createRandom(seedFor('Towers')), settings.size)
      if (settings.ground) addGround(model, 'end', groundSeed, -1, 3)
      return model
    }
    case 'skyblock':
      return buildSkyblock(createRandom(seedFor('Tree')))
    case 'endIsland':
      return buildEndIsland(seedFor('Land'), seedFor('Towers'))
    default: {
      const model = new Model()
      placeTemplate(model, await files.template(variant), 0, 0, 0, 0)
      const biome = /^village\/(\w+)\//.exec(variant)?.[1]
      const land = biome ?? (kind === 'portal' ? 'nether' : 'desert')
      if (settings.ground) addGround(model, land, groundSeed, 0, 2)
      return model
    }
  }
}

/** Some parts have only a few versions, so a new pick can look the same as the old one. */
export function looksSame(a: Model, b: Model, kind: StructureSettings['kind']): boolean {
  let different = 0
  a.forEach((x, y, z) => {
    if (!b.get(x, y, z)) different++
  })
  b.forEach((x, y, z) => {
    if (!a.get(x, y, z)) different++
  })
  // Holes worn into a bastion are always somewhere else; that alone isn't a new variation.
  return different <= (kind === 'bastion' ? a.count * 0.015 : 0)
}
