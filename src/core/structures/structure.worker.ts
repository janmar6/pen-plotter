import type { Point } from '../scene-model'
import { textToPaths } from '@/fonts/hershey'
import { buildStructure, looksSame } from './build'
import { type GameFiles, openGameFiles } from './game-files'
import {
  type Reroll,
  resolveVariant,
  seedOf,
  structureName,
  type StructureSettings,
  type Variant,
  variantsOf,
  withNewSeed,
} from './kinds'
import type { Model } from './model'
import { renderModel } from './render'

export type StructureInput = {
  settings: StructureSettings
  widthMm: number
  heightMm: number
  /** Set when a variation button was pressed, so the result has to look different. */
  reroll?: Reroll
}
export type StructureOutput = { paths: Point[][]; variants: Variant[]; name: string; settings: StructureSettings } | { error: string }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<StructureInput>) => void) | null
  postMessage: (output: StructureOutput) => void
}

let files: Promise<GameFiles> | null = null
/** Turning or shading the same structure doesn't need it built again. */
let last: { key: string; model: Model } | null = null

/** The name in the middle of the bottom edge, and how much height it needs. */
function writeName(name: string, width: number, height: number): { paths: Point[][]; room: number } {
  const size = Math.max(3, Math.min(width, height) * 0.05)
  const paths = textToPaths(name, size)
  const points = paths.flat()
  if (points.length === 0) return { paths: [], room: 0 }
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = Math.min(1, width / (right - left))
  const middle = (left + right) / 2
  return {
    paths: paths.map((path) =>
      path.map((p) => ({ x: width / 2 + (p.x - middle) * scale, y: height + (p.y - bottom) * scale })),
    ),
    room: (bottom - top) * scale + size,
  }
}

const MAX_TRIES = 12

async function draw({ settings: asked, widthMm, heightMm, reroll }: StructureInput): Promise<StructureOutput> {
  files ??= openGameFiles()
  const game = await files.catch((e: unknown) => {
    // Lets the next attempt download again.
    files = null
    throw e
  })
  const keyOf = ({ kind, variant, seed, size, ground, partSeeds }: StructureSettings) =>
    JSON.stringify([kind, variant, seed, size, ground, partSeeds])
  let settings = asked
  if (last?.key !== keyOf(settings)) {
    let model = await buildStructure(settings, game)
    for (let i = 1; reroll && last && i < MAX_TRIES && looksSame(last.model, model, settings.kind); i++) {
      const seed = reroll.part === null ? asked.seed : seedOf(asked, reroll.part)
      settings = withNewSeed(asked, reroll, seed + i)
      model = await buildStructure(settings, game)
    }
    last = { key: keyOf(settings), model }
  }
  const name = structureName(settings.kind, resolveVariant(settings, game.names))
  const title = settings.showName ? writeName(settings.name?.trim() || name, widthMm, heightMm) : null
  const drawing = renderModel(last.model, { ...settings, width: widthMm, height: heightMm - (title?.room ?? 0) })
  return {
    paths: [...drawing, ...(title?.paths ?? [])],
    name,
    settings,
    variants: variantsOf(settings.kind, game.names),
  }
}

scope.onmessage = ({ data }) => {
  draw(data).then((output) => scope.postMessage(output), (e: unknown) => {
    console.error('Structure failed', e)
    scope.postMessage({ error: e instanceof Error ? e.message : String(e) })
  })
}
