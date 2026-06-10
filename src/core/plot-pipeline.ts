import type { CanvasSizeId, PageRotation } from './canvas-sizes'
import { getPaperDimensions } from './canvas-sizes'
import { generateKlipperGcode } from './gcode/klipper-generator'
import { NEPTUNE4_PEN, NEPTUNE4_PEN_PLACEMENT } from './gcode/machine-profiles'
import { transformPolylinesToNozzle } from './machine-transform'
import { normalizeSceneToPolylines } from './normalize-paths'
import type { MachineProfile, PlotPlacement, PlotPlan } from './plot-model'
import { planStrokes } from './stroke-planner'
import type { Scene } from './scene-model'

export type PlotCompileOptions = {
  profile?: MachineProfile
  placement?: PlotPlacement
  jobName?: string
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
  const profile = options.profile ?? NEPTUNE4_PEN
  const placement = options.placement ?? NEPTUNE4_PEN_PLACEMENT

  const paperPolylines = normalizeSceneToPolylines(scene.objects)
  const { polylines, warnings } = transformPolylinesToNozzle(
    paperPolylines,
    canvasSize,
    pageRotation,
    profile,
    placement,
  )

  return planStrokes(polylines, profile, warnings)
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
