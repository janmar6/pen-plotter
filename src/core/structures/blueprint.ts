import { block, type BlockState, Model } from './model'

/**
 * The two temples are built by the game's code, so there's no file to read. Their layouts
 * come from the Minecraft Wiki (CC BY-NC-SA 3.0), read when needed and not kept in this app.
 */
const PAGES = { desertTemple: 'Desert_Pyramid/Blueprints', jungleTemple: 'Jungle_Pyramid/Blueprints' }

export type Blueprint = { key: Record<string, string>; layers: { level: number; rows: string[] }[] }

export function parseBlueprint(wikitext: string): Blueprint {
  const start = wikitext.indexOf('{{layered blueprint')
  if (start < 0) return { key: {}, layers: [] }
  const text = wikitext.slice(start, wikitext.indexOf('}}', start))
  const [head, ...parts] = text.split('|----')
  const key: Record<string, string> = {}
  for (const [, symbol, name] of head.matchAll(/\|\s*(\S)=([^|\n]+)/g)) {
    // Names may end in a turn or a state, as in "Chest-rot270" or "Redstone Dust+up".
    key[symbol] = name.replace(/[+-].*$/, '').trim().toLowerCase().replaceAll(' ', '_')
  }
  const layers = parts.flatMap((part) => {
    const [title, ...rows] = part.split('\n')
    const level = /Layer\s*(-?\d+)/.exec(title)?.[1]
    return level === undefined ? [] : [{ level: Number(level), rows }]
  })
  return { key, layers }
}

/** The blueprint's stand-ins for places where the game picks a block at random. */
const STAND_INS: Record<string, string> = { red_wool: 'sand', green_wool: 'sandstone', blue_wool: 'sandstone' }
const SIDES: [string, number, number][] = [
  ['north', 0, -1],
  ['south', 0, 1],
  ['west', -1, 0],
  ['east', 1, 0],
]

export function buildBlueprint({ key, layers }: Blueprint, random: () => number): Model {
  const model = new Model()
  const stairs: [number, number, number, string][] = []
  for (const { level, rows } of layers) {
    // The cellars are underground and wouldn't be seen.
    if (level < 0) continue
    rows.forEach((row, z) => {
      ;[...row].forEach((symbol, x) => {
        const name = key[symbol]
        if (!name) return
        const id = STAND_INS[name] ?? (name === 'cobblestone' && random() < 0.5 ? 'mossy_cobblestone' : name)
        if (id.endsWith('_stairs')) stairs.push([x, level, z, id])
        else model.set(x, level, z, block(id))
      })
    })
  }
  // The blueprint doesn't say which way stairs face: they climb towards the wall behind them.
  const isWall = (state?: BlockState) => state !== undefined && !/_stairs|_slab/.test(state.id)
  for (const [x, y, z, id] of stairs) {
    const score = ([, dx, dz]: [string, number, number]) =>
      (isWall(model.get(x + dx, y, z + dz)) ? 2 : 0) +
      (model.get(x - dx, y, z - dz) ? 0 : 1) +
      (isWall(model.get(x + dx, y + 1, z + dz)) ? 1 : 0)
    const [facing] = SIDES.reduce((best, side) => (score(side) > score(best) ? side : best))
    model.set(x, y, z, block(id, { facing, half: 'bottom', shape: 'straight' }))
  }
  return model
}

const pages = new Map<string, Promise<string>>()

async function readPage(page: string): Promise<string> {
  const query = `action=parse&page=${page}&prop=wikitext&format=json&origin=*`
  const response = await fetch(`https://minecraft.wiki/api.php?${query}`)
  if (!response.ok) throw new Error(`The Minecraft Wiki answered ${response.status}`)
  const data = (await response.json()) as { parse: { wikitext: { '*': string } } }
  return data.parse.wikitext['*']
}

export async function fetchTemple(kind: keyof typeof PAGES, random: () => number): Promise<Model> {
  let page = pages.get(kind)
  if (!page) {
    page = readPage(PAGES[kind])
    pages.set(kind, page)
    // A failed download may be tried again.
    page.catch(() => pages.delete(kind))
  }
  const blueprint = parseBlueprint(await page)
  if (blueprint.layers.length === 0) throw new Error("The wiki's blueprint can't be read any more")
  return buildBlueprint(blueprint, random)
}
