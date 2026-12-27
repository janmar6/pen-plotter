import { baseName } from '@/core/file-name'
import { deserializeProject } from '@/core/persistence'
import { loadProject } from '@/store/editor-store'

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|svg)$/i

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true
  return IMAGE_EXT.test(file.name)
}

export function isProjectFile(file: File): boolean {
  if (file.type === 'application/json') return true
  return /\.json$/i.test(file.name)
}

export function isFileDrag(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false
  return [...dataTransfer.types].includes('Files')
}

export function pickDroppedFile(files: FileList | File[]): { image?: File; project?: File } {
  const list = [...files]
  const project = list.find(isProjectFile)
  if (project) return { project }
  const image = list.find(isImageFile)
  return { image }
}

export async function loadProjectFromFile(file: File): Promise<boolean> {
  try {
    const raw = await file.text()
    const result = deserializeProject(raw)
    if (!result) return false
    loadProject(result.scene, result.canvasSize, result.pageRotation, baseName(file.name))
    return true
  } catch {
    return false
  }
}
