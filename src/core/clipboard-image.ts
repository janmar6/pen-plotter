import { parseObjects } from '@/core/persistence'
import type { Drawable } from '@/core/scene-model'

/** Longest text that can be pasted; about ten full pages of small writing. */
export const MAX_PASTED_TEXT = 20_000

export function textFromClipboard(data: DataTransfer | null): string {
  return (data?.getData('text/plain') ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/^\n+|\s+$/g, '')
}

export function imageFileFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null

  for (const item of data.items) {
    if (!item.type.startsWith('image/')) continue
    const blob = item.getAsFile()
    if (!blob) continue
    const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png'
    return new File([blob], `pasted-image.${ext}`, { type: blob.type })
  }

  return null
}

const OBJECTS_TYPE = 'application/x-penplotter-objects'

/** The image last copied from here. The clipboard then holds the picture itself, not the object. */
let copiedImage: string | null = null
let lastPasted: { json: string; step: number } | null = null

export function forgetCopiedImage() {
  copiedImage = null
}

async function writeImageToClipboard(dataUrl: string): Promise<void> {
  const blob = await (await fetch(dataUrl)).blob()
  await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })])
}

/** Copies objects for pasting here. Text and imported images can also be pasted in other programs. */
export function copyObjects(objects: Drawable[], clipboard: DataTransfer) {
  const json = JSON.stringify(objects)
  copiedImage = null
  lastPasted = null
  clipboard.setData(OBJECTS_TYPE, json)
  const text = objects.flatMap((o) => (o.type === 'text' ? [o.content] : [])).join('\n')
  if (text) clipboard.setData('text/plain', text)

  const [only] = objects
  const isImage = objects.length === 1 && (only.type === 'pixelGrid' || only.type === 'lineArt')
  if (!isImage || !only.source?.imageDataUrl) return
  void writeImageToClipboard(only.source.imageDataUrl).then(
    () => (copiedImage = json),
    () => {}, // Refused by the browser: the objects copied above are still there.
  )
}

/** Objects copied from a drawing, and how many times they have been pasted in a row. */
export function copiedObjects(
  data: DataTransfer | null,
  hasImage: boolean,
): { objects: Drawable[]; step: number } | null {
  const json = data?.getData(OBJECTS_TYPE) || (hasImage ? copiedImage : null)
  if (!json) return null
  try {
    const objects = parseObjects(JSON.parse(json))
    if (objects.length === 0) return null
    lastPasted = { json, step: lastPasted?.json === json ? lastPasted.step + 1 : 1 }
    return { objects, step: lastPasted.step }
  } catch {
    return null
  }
}
