import type { Point } from '../scene-model'
import { drawEngraving } from './engraving'
import { drawExploded } from './exploded'
import type { Mesh } from './mesh'
import { readModel } from './model-files'
import { sampleAssembly, sampleFlange } from './sample'
import type { BlueprintSettings } from './settings'
import { drawSheet } from './sheet'

export type BlueprintInput = {
  /** The 3D model, or null for the example part. */
  file: File | null
  /** Tells files apart, so each is read only once. */
  fileId: number
  settings: BlueprintSettings
  widthMm: number
  heightMm: number
}
export type BlueprintOutput = { paths: Point[][] } | { error: string }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BlueprintInput>) => void) | null
  postMessage: (output: BlueprintOutput) => void
}

let last: { fileId: number; isAssembly: boolean; mesh: Mesh } | null = null

async function draw({ file, fileId, settings, widthMm, heightMm }: BlueprintInput): Promise<BlueprintOutput> {
  // Without a file there's one example part, and an assembly to take apart.
  const isAssembly = !file && settings.style === 'exploded'
  if (last?.fileId !== fileId || last.isAssembly !== isAssembly) {
    const mesh = file ? await readModel(file.name, await file.arrayBuffer()) : isAssembly ? sampleAssembly() : sampleFlange()
    last = { fileId, isAssembly, mesh }
  }
  const render = { drawing: drawSheet, engraving: drawEngraving, exploded: drawExploded }[settings.style]
  return { paths: render(last.mesh, settings, widthMm, heightMm) }
}

scope.onmessage = ({ data }) => {
  draw(data).then((output) => scope.postMessage(output), (e: unknown) => {
    console.error('Technical drawing failed', e)
    scope.postMessage({ error: e instanceof Error ? e.message : String(e) })
  })
}
