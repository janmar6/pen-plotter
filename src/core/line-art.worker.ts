import { processLineArt, type LineArtProcessInput } from './line-art'
import type { LineArt } from './scene-model'

export type LineArtWorkerInput = { imageData: ImageData } | LineArtProcessInput
export type LineArtWorkerOutput = Omit<LineArt, 'id' | 'stroke'>

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<LineArtWorkerInput>) => void) | null
  postMessage: (message: LineArtWorkerOutput) => void
}

let image: ImageData | null = null

/** The image is sent once, then every other message is a set of settings to trace with. */
scope.onmessage = ({ data }) => {
  if ('imageData' in data) image = data.imageData
  else if (image) scope.postMessage(processLineArt(image, data))
}
