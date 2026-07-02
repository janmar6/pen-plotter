import { getObjectBounds } from './geometry'
import type { Scene } from './scene-model'

const EPSILON_MM = 0.5

/** Keeps only objects whose full bounds fall within [minY, maxY] (small tolerance for float error). */
export function filterSceneByYRange(scene: Scene, minY: number, maxY: number): Scene {
  return {
    objects: scene.objects.filter((object) => {
      const bounds = getObjectBounds(object)
      if (!bounds) return false
      return bounds.minY >= minY - EPSILON_MM && bounds.maxY <= maxY + EPSILON_MM
    }),
  }
}
