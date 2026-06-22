import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { getPaperDimensions } from './canvas-sizes'
import { generateKlipperGcode } from './gcode/klipper-generator'
import { NEPTUNE4_PEN } from './gcode/machine-profiles'
import { compileSceneToPreviewPlan } from './plot-preview'
import type { MachineProfile, PlotPlacement, PlotPlan } from './plot-model'
import type { Scene } from './scene-model'

export type PlotCompileOptions = {
  profile?: MachineProfile
  placement?: PlotPlacement
  jobName?: string
  optimizeOrder?: boolean
}

export type PlotCompileResult = {
  gcode: string
  plan: PlotPlan
  profile: MachineProfile
}

export function compileSceneToPlotPlan(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  options: PlotCompileOptions = {},
): PlotPlan {
  const preview = compileSceneToPreviewPlan(scene, canvasSize, pageRotation, {
    ...options,
    optimizeOrder: options.optimizeOrder ?? true,
  })
  return {
    moves: preview.moves,
    bounds: preview.bounds,
    warnings: preview.warnings,
  }
}

export function compileSceneToGcode(
  scene: Scene,
  canvasSize: CanvasSizeId,
  pageRotation: PageRotation,
  options: PlotCompileOptions = {},
): PlotCompileResult {
  const profile = options.profile ?? NEPTUNE4_PEN
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const jobName = options.jobName ?? paper.label
  const plan = compileSceneToPlotPlan(scene, canvasSize, pageRotation, options)
  const gcode = generateKlipperGcode(plan, profile, jobName)

  return { gcode, plan, profile }
}

export function downloadGcode(gcode: string, filename = 'plot.gcode'): void {
  const blob = new Blob([gcode], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
