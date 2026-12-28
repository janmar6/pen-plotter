import type { Scene } from '@/core/scene-model'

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

export async function copyImageDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  try {
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    const type = blob.type || 'image/png'
    await navigator.clipboard.write([new ClipboardItem({ [type]: blob })])
    return true
  } catch {
    return false
  }
}

export function canCopySelectedImage(scene: Scene, selectedIds: string[]): boolean {
  if (selectedIds.length !== 1) return false

  const obj = scene.objects.find((o) => o.id === selectedIds[0])
  if (!obj || (obj.type !== 'pixelGrid' && obj.type !== 'lineArt')) return false

  return !!obj.source?.imageDataUrl
}

export async function copySelectedImageToClipboard(scene: Scene, selectedIds: string[]): Promise<boolean> {
  if (selectedIds.length !== 1) return false

  const obj = scene.objects.find((o) => o.id === selectedIds[0])
  if (!obj || (obj.type !== 'pixelGrid' && obj.type !== 'lineArt')) return false

  const dataUrl = obj.source?.imageDataUrl
  if (!dataUrl) return false

  return copyImageDataUrlToClipboard(dataUrl)
}
