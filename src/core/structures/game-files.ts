import { parseNbt } from './nbt'
import { type BlockState, parseState } from './model'

/**
 * Structures are read straight from the game's official download server, so none of
 * the game's files are part of this app. This is one fixed version of the game, in
 * which all structures sit together in a small part of the file.
 */
const GAME_FILE =
  'https://piston-data.mojang.com/v1/objects/c51ee711a01fe08367403248f57ab6be85b372ac/client.jar'
const FIRST_BYTE = 16_872_359
const LAST_BYTE = 20_640_000
const CACHE = 'penplotter-structures-26.4.1'

export type Jigsaw = {
  x: number
  y: number
  z: number
  name: string
  target: string
  pool: string
  rollable: boolean
  /** Which way it points and which side is up, as in "north_up". */
  orientation: string
}
export type Template = {
  size: [number, number, number]
  blocks: { x: number; y: number; z: number; state: BlockState }[]
  jigsaws: Jigsaw[]
}
export type PoolElement = {
  templates: string[]
  feature?: string
  /** For each template, the rules that weather it. */
  wear?: (WearRule[] | string)[]
}
/** Turns some of one kind of block into another, or into air. */
export type WearRule = { from: string; chance: number; to: BlockState }
export type Pool = { choices: PoolElement[]; fallback: string }

export type GameFiles = {
  names: string[]
  template: (name: string) => Promise<Template>
  pool: (name: string) => Promise<Pool | null>
  wear?: (name: string) => Promise<WearRule[]>
}

async function download(): Promise<ArrayBuffer> {
  // Kept by the browser, so it's downloaded once.
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE).catch(() => null)
  const kept = await cache?.match(GAME_FILE)
  if (kept) return kept.arrayBuffer()
  const response = await fetch(GAME_FILE, { headers: { Range: `bytes=${FIRST_BYTE}-${LAST_BYTE}` } })
  // Anything but 206 would be the whole 40 MB game, or an error page.
  if (response.status !== 206) throw new Error(`The game server answered ${response.status}`)
  const bytes = await response.arrayBuffer()
  await cache?.put(GAME_FILE, new Response(bytes)).catch(() => undefined)
  return bytes
}

/** Finds the files in a piece of a zip archive that has lost its table of contents. */
export function indexArchive(bytes: ArrayBuffer): Map<string, Uint8Array<ArrayBuffer>> {
  const view = new DataView(bytes)
  const all = new Uint8Array(bytes)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  let at = 0
  while (at + 30 < bytes.byteLength && view.getUint32(at, true) === 0x04034b50) {
    const nameLength = view.getUint16(at + 26, true)
    const start = at + 30 + nameLength + view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(all.subarray(at + 30, at + 30 + nameLength))
    let length = view.getUint32(at + 18, true)
    if (view.getUint16(at + 6, true) & 8) {
      // The size is written after the contents; it has to match where it was found.
      let end = start
      for (;;) {
        end = all.indexOf(0x50, end)
        if (end < 0 || end + 16 > bytes.byteLength) return files
        if (view.getUint32(end, true) === 0x08074b50 && view.getUint32(end + 8, true) === end - start) break
        end++
      }
      length = end - start
      at = end + 16
    } else {
      at = start + length
      if (at > bytes.byteLength) return files
    }
    if (length > 0) files.set(name, all.subarray(start, start + length))
  }
  return files
}

const unpack = (data: BlobPart, format: CompressionFormat) =>
  new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer()

const shortName = (id: string) => id.replace(/^minecraft:/, '')

type RawTemplate = {
  size: [number, number, number]
  palette?: { id: string; properties?: Record<string, string> }[]
  palettes?: { id: string; properties?: Record<string, string> }[][]
  blocks: { pos: [number, number, number]; state: number; nbt?: Record<string, string> }[]
}

function readTemplate(raw: RawTemplate): Template {
  const palette = (raw.palette ?? raw.palettes?.[0] ?? []).map((p) => ({
    id: shortName(p.id),
    props: p.properties ?? {},
  }))
  const template: Template = { size: raw.size, blocks: [], jigsaws: [] }
  for (const { pos, state, nbt } of raw.blocks) {
    const [x, y, z] = pos
    let block = palette[state]
    if (block.id === 'jigsaw' && nbt) {
      template.jigsaws.push({
        x,
        y,
        z,
        name: nbt.name,
        target: nbt.target,
        pool: shortName(nbt.pool),
        rollable: nbt.joint !== 'aligned',
        orientation: block.props.orientation ?? 'north_up',
      })
      block = parseState(nbt.final_state ?? 'air')
    }
    if (block.id !== 'structure_void') template.blocks.push({ x, y, z, state: block })
  }
  return template
}

type RawElement = {
  element_type: string
  location?: string
  feature?: string
  elements?: RawElement[]
  processors?: string | RawProcessors
}
type RawProcessors = {
  processors: {
    rules?: {
      input_predicate: { predicate_type: string; block?: string; probability?: number }
      location_predicate: { predicate_type: string }
      output_state: string | { id: string }
    }[]
  }[]
}

function readWear(raw: RawProcessors): WearRule[] {
  return raw.processors.flatMap(({ rules = [] }) =>
    rules.flatMap(({ input_predicate: input, location_predicate: place, output_state: to }) =>
      input.block && /block_match$/.test(input.predicate_type) && place.predicate_type.endsWith('always_true')
        ? [{ from: shortName(input.block), chance: input.probability ?? 1, to: parseState(typeof to === 'string' ? to : to.id) }]
        : [],
    ),
  )
}

function readElement(element: RawElement): PoolElement {
  const parts = element.elements ?? [element]
  const placed = parts.filter((p) => typeof p.location === 'string')
  return {
    templates: placed.map((p) => shortName(p.location!)),
    wear: placed.map(({ processors: p }) => (typeof p === 'string' ? shortName(p) : p ? readWear(p) : [])),
    feature: typeof element.feature === 'string' ? shortName(element.feature) : undefined,
  }
}

export async function openGameFiles(load: () => Promise<ArrayBuffer> = download): Promise<GameFiles> {
  const files = indexArchive(await load())
  const templates = new Map<string, Promise<Template>>()
  const pools = new Map<string, Promise<Pool | null>>()
  const wear = new Map<string, Promise<WearRule[]>>()
  const prefix = 'data/minecraft/structure/'
  return {
    names: [...files.keys()]
      .filter((name) => name.startsWith(prefix) && name.endsWith('.nbt'))
      .map((name) => name.slice(prefix.length, -4)),
    template(name) {
      let found = templates.get(name)
      if (!found) {
        found = (async () => {
          const data = files.get(`${prefix}${name}.nbt`)
          if (!data) throw new Error(`Structure ${name} is missing`)
          return readTemplate(
            parseNbt(await unpack(await unpack(data, 'deflate-raw'), 'gzip')) as unknown as RawTemplate,
          )
        })()
        templates.set(name, found)
      }
      return found
    },
    wear(name) {
      let found = wear.get(name)
      if (!found) {
        found = (async () => {
          const data = files.get(`data/minecraft/worldgen/processor_list/${name}.json`)
          if (!data) return []
          return readWear(JSON.parse(new TextDecoder().decode(await unpack(data, 'deflate-raw'))) as RawProcessors)
        })()
        wear.set(name, found)
      }
      return found
    },
    pool(name) {
      let found = pools.get(name)
      if (!found) {
        found = (async () => {
          const data = files.get(`data/minecraft/worldgen/template_pool/${name}.json`)
          if (!data) return null
          const raw = JSON.parse(new TextDecoder().decode(await unpack(data, 'deflate-raw'))) as {
            fallback: string
            elements: { weight: number; element: RawElement }[]
          }
          return {
            fallback: shortName(raw.fallback),
            choices: raw.elements.flatMap(({ weight, element }) =>
              new Array<PoolElement>(weight).fill(readElement(element)),
            ),
          }
        })()
        pools.set(name, found)
      }
      return found
    },
  }
}
