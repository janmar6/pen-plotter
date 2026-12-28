import { createRandom } from '../pattern-tools'

export type StructureKind =
  | 'village'
  | 'house'
  | 'portal'
  | 'desertTemple'
  | 'jungleTemple'
  | 'bastion'
  | 'endCity'
  | 'endIsland'
  | 'outpost'
  | 'shipwreck'
  | 'skyblock'

export type StructureSettings = {
  kind: StructureKind
  /** A particular version, or null for a random one. */
  variant: string | null
  seed: number
  view: number
  size: number
  texture: number
  shade: number
  grid: boolean
  ground: boolean
  /** Take out the front corner to show the inside. */
  cutOpen?: boolean
  /** Seeds of parts that were changed on their own; the others follow the main seed. */
  partSeeds?: Record<string, number>
  /** Write the name at the bottom; an empty name means the structure's own. */
  showName?: boolean
  name?: string
}

type Definition = {
  label: string
  /** For structures that can grow. */
  size?: { label: string; min: number; max: number; default: number }
  /** Parts that can be changed while the rest stays the same. */
  parts: string[]
}

export const STRUCTURES: Record<StructureKind, Definition> = {
  village: { label: 'Village', size: { label: 'Village size', min: 1, max: 7, default: 5 }, parts: ['Streets', 'Houses', 'Details', 'Ground'] },
  house: { label: 'Village house', parts: ['Ground'] },
  portal: { label: 'Ruined portal', parts: ['Ground'] },
  desertTemple: { label: 'Desert temple', parts: ['Ground'] },
  jungleTemple: { label: 'Jungle temple', parts: ['Ground'] },
  bastion: { label: 'Bastion', parts: ['Ramparts', 'Main building'] },
  endCity: { label: 'End city', size: { label: 'City size', min: 1, max: 8, default: 6 }, parts: ['Towers', 'Ground'] },
  endIsland: { label: 'End island', parts: ['Towers', 'Land'] },
  outpost: { label: 'Outpost', parts: ['Camp', 'Ground'] },
  shipwreck: { label: 'Shipwreck', parts: ['Ground'] },
  skyblock: { label: 'SkyBlock', parts: ['Tree'] },
}
export const STRUCTURE_KINDS = Object.keys(STRUCTURES) as StructureKind[]

export const defaultStructure = (kind: StructureKind, seed: number): StructureSettings => ({
  kind,
  variant: null,
  seed,
  view: 0,
  size: STRUCTURES[kind].size?.default ?? 0,
  texture: 0.8,
  shade: 3,
  grid: false,
  ground: true,
})

export const BASTIONS: Record<string, string> = {
  'Housing units': 'bastion/units/air_base',
  'Hoglin stables': 'bastion/hoglin_stable/air_base',
  'Treasure room': 'bastion/treasure/big_air_full',
  Bridge: 'bastion/bridge/starting_pieces/entrance_base',
}
const BIOMES = ['plains', 'desert', 'savanna', 'snowy', 'taiga']

export type Variant = { id: string; label: string; group?: string }

const title = (text: string) => {
  const words = text.replaceAll('_', ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The versions to choose from, or none when there's only one. */
export function variantsOf(kind: StructureKind, names: string[]): Variant[] {
  const under = (prefix: string) =>
    names.filter((n) => n.startsWith(prefix)).map((id) => ({ id, name: id.slice(prefix.length) }))
  switch (kind) {
    case 'village':
      return BIOMES.map((id) => ({ id, label: title(id) }))
    case 'house':
      return BIOMES.flatMap((biome) =>
        under(`village/${biome}/houses/`).map(({ id, name }) => ({
          id,
          label: title(name.replace(`${biome}_`, '')),
          group: title(biome),
        })),
      )
    case 'portal':
      return under('ruined_portal/').map(({ id, name }) => ({ id, label: title(name) }))
    case 'bastion':
      return Object.keys(BASTIONS).map((id) => ({ id, label: id }))
    case 'shipwreck':
      return under('shipwreck/').map(({ id, name }) => ({ id, label: title(name) }))
    default:
      return []
  }
}

/** What a variation button changes: one part, or everything. */
export type Reroll = { part: string | null }

export function withNewSeed(settings: StructureSettings, { part }: Reroll, seed: number): StructureSettings {
  return part === null
    ? { ...settings, seed, partSeeds: undefined }
    : { ...settings, partSeeds: { ...settings.partSeeds, [part]: seed } }
}

export const seedOf = ({ seed, partSeeds }: StructureSettings, part: string) => partSeeds?.[part] ?? seed

/** The chosen version, or the one the seed picks. */
export function resolveVariant({ kind, variant, seed }: StructureSettings, names: string[]): Variant | null {
  const variants = variantsOf(kind, names)
  const chosen = variants.find((v) => v.id === variant)
  return chosen ?? variants[Math.floor(createRandom(seed)() * variants.length)] ?? null
}

/** What to write under the drawing when no other name is given. */
export function structureName(kind: StructureKind, variant: Variant | null): string {
  const { label } = STRUCTURES[kind]
  if (!variant) return label
  const version = variant.label.toLowerCase()
  if (kind === 'village') return `${variant.label} village`
  if (kind === 'bastion') return `${label} ${version}`
  if (kind === 'house') return `${variant.group} ${version}`
  return label
}
