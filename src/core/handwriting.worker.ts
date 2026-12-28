import { readHandwritingPhoto, type ReadPage } from './handwriting-reader'

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<File>) => void) | null
  postMessage: (page: ReadPage | null) => void
}

/** Takes one photo at a time and answers with the page, or null if it can't be read. */
scope.onmessage = async ({ data: file }) => {
  try {
    const bitmap = await createImageBitmap(file)
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    scope.postMessage(readHandwritingPhoto(ctx.getImageData(0, 0, bitmap.width, bitmap.height)))
  } catch (error) {
    console.error('Could not read handwriting photo', error)
    scope.postMessage(null)
  }
}
