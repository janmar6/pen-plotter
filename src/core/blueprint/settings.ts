/** What the weight is worked out from, in g/cm³. */
export const MATERIALS: Record<string, number> = {
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  TPU: 1.21,
  Resin: 1.15,
  Wood: 0.6,
  Aluminium: 2.7,
  Steel: 7.85,
}

export type BlueprintSettings = {
  title: string
  drawnBy: string
  date: string
  material: string
  /** Quarter turns: around the upright axis, and over onto another side. */
  turns: number
  tips: number
  /** Draw the side view cut open. */
  section: boolean
  /** Where it's cut, 0 to 1 from left to right. */
  sectionAt: number
  hidden: boolean
  dimensions: boolean
  /** Edges sharper than this many degrees are drawn. */
  edgeAngle: number
  hatchMm: number
  textMm: number
}

export const defaultBlueprint = (title: string): BlueprintSettings => ({
  title,
  drawnBy: '',
  date: new Date().toLocaleDateString('en-CA'),
  material: 'PLA',
  turns: 0,
  tips: 0,
  section: true,
  sectionAt: 0.5,
  hidden: true,
  dimensions: true,
  edgeAngle: 25,
  hatchMm: 1.6,
  textMm: 2.2,
})
