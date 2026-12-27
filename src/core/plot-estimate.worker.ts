import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { compileSceneToPreviewPlan } from './plot-preview'
import type { Drawable, NewDrawable } from './scene-model'

export type PlotEstimateInput = {
  object: NewDrawable
  canvasSize: CanvasSizeId
  pageRotation: PageRotation
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<PlotEstimateInput>) => void) | null
  postMessage: (seconds: number) => void
}

scope.onmessage = ({ data }) => {
  const object = { ...data.object, id: 'estimate', stroke: { type: 'solid' } } as Drawable
  const plan = compileSceneToPreviewPlan({ objects: [object] }, data.canvasSize, data.pageRotation)
  scope.postMessage(plan.totalDurationSec)
}
