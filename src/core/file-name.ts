import { PATTERNS } from './generative-patterns'
import type { Drawable, Scene } from './scene-model'
import { STRUCTURES } from './structures/kinds'

const MAX_LENGTH = 50
const MAX_PARTS = 3

/** File name without folder or extension. */
export function baseName(fileName: string): string {
  return fileName.replace(/^.*[\\/]/, '').replace(/(\.project)?\.[^.]+$/, '')
}

/** Removes characters that file systems reject, without touching letters like õ or ä. */
export function cleanFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
}

function describe(object: Drawable): string {
  switch (object.type) {
    case 'lineArt':
      if (object.pattern) return PATTERNS[object.pattern.kind]?.label.toLowerCase() ?? 'pattern'
      if (object.structure) return STRUCTURES[object.structure.kind]?.label.toLowerCase() ?? 'structure'
      return object.title ?? object.source?.name ?? 'image'
    case 'pixelGrid':
      return object.source?.name ?? 'image'
    case 'text':
      return object.content.trim().split(/\s+/).slice(0, 4).join(' ')
    case 'polyline':
      return 'drawing'
    default:
      return object.type
  }
}

/** Names a file after what's in it: images first, then text, then shapes. */
export function suggestFileName(scene: Scene): string {
  const rank = (o: Drawable) =>
    o.type === 'lineArt' || o.type === 'pixelGrid' ? 0 : o.type === 'text' ? 1 : 2
  const best = Math.min(...scene.objects.map(rank))
  const parts = scene.objects.filter((o) => rank(o) === best).map((o) => cleanFileName(describe(o)))
  const unique = [...new Set(parts.filter(Boolean))].slice(0, MAX_PARTS)
  return cleanFileName(unique.join(' + ').slice(0, MAX_LENGTH)) || 'plot'
}
