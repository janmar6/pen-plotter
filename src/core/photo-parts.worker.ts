import loaderUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import { findFaces, findPeople, findThing, type PhotoMask, type PhotoPeople } from './photo-parts'
import type { Point } from './scene-model'

export type PhotoPartsQuestion = { id: number; image?: ImageData; at?: Point }
export type PhotoPartsAnswer = { id: number; people?: PhotoPeople; thing?: PhotoMask; error?: string }

const scope = self as unknown as {
  importScripts: (url: string) => void
  onmessage: ((e: MessageEvent<PhotoPartsQuestion>) => void) | null
  postMessage: (message: PhotoPartsAnswer) => void
}

// The library loads itself with importScripts, which module workers have but refuse to run.
const loader = fetch(loaderUrl).then((response) => response.text())
let source = ''
scope.importScripts = () => (0, eval)(source)

let image: ImageData | null = null
let queue = Promise.resolve()

const answer = async ({ id, at }: PhotoPartsQuestion): Promise<PhotoPartsAnswer> => {
  try {
    source ||= await loader
    if (!image) throw new Error('No photo to look at')
    return at ? { id, thing: await findThing(image, at) } : { id, people: await findPeople(image, await findFaces(image)) }
  } catch (error) {
    return { id, error: String(error) }
  }
}

/** The photo comes with the first question about it and is kept for the next ones. */
scope.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    if (data.image) image = data.image
    scope.postMessage(await answer(data))
  })
}
