import type { PhotoMask, PhotoPeople } from './photo-parts'
import type { PhotoPartsAnswer, PhotoPartsQuestion } from './photo-parts.worker'
import type { Point } from './scene-model'

let worker: Worker | null = null
/** Set when recognising doesn't work in a worker, as in older versions of Safari. */
let isBroken = false
let shown: ImageData | null = null
let count = 0
const waiting = new Map<number, (answer: PhotoPartsAnswer) => void>()

function giveUp() {
  isBroken = true
  worker?.terminate()
  worker = null
  for (const [id, done] of waiting) done({ id, error: 'The worker stopped' })
  waiting.clear()
}

function ask(image: ImageData, at?: Point): Promise<PhotoPartsAnswer> {
  if (!worker) {
    worker = new Worker(new URL('./photo-parts.worker.ts', import.meta.url), { type: 'module' })
    shown = null
    worker.onmessage = ({ data }: MessageEvent<PhotoPartsAnswer>) => {
      waiting.get(data.id)?.(data)
      waiting.delete(data.id)
    }
    worker.onerror = giveUp
  }
  const question: PhotoPartsQuestion = { id: ++count, at, ...(image === shown ? {} : { image }) }
  shown = image
  return new Promise((done) => {
    waiting.set(question.id, done)
    worker!.postMessage(question)
  })
}

/** Runs beside the page, so that stays usable; on the page itself only where that can't be done. */
async function search<T>(image: ImageData, at: Point | undefined, pick: (answer: PhotoPartsAnswer) => T | undefined, here: () => Promise<T>): Promise<T> {
  if (!isBroken) {
    const answer = await ask(image, at)
    const found = pick(answer)
    if (found) return found
    console.warn('Recognising the photo on the page instead of beside it', answer.error)
    if (!isBroken) giveUp()
  }
  return here()
}

export function searchPeople(image: ImageData): Promise<PhotoPeople> {
  return search(image, undefined, (a) => a.people, async () => {
    const { findFaces, findPeople } = await import('./photo-parts')
    return findPeople(image, await findFaces(image))
  })
}

export function searchThing(image: ImageData, at: Point): Promise<PhotoMask> {
  return search(image, at, (a) => a.thing, async () => (await import('./photo-parts')).findThing(image, at))
}
