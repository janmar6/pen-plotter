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
  /** A sheet with views and sizes, one shaded picture, or an assembly taken apart. */
  style: 'drawing' | 'engraving' | 'exploded'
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
  /** Engraving and exploded view: where it's seen from, in degrees around and above. */
  around: number
  above: number
  /** Where the light comes from, in degrees around the viewer. */
  light: number
  lineMm: number
  /** 0 to 1. */
  darkness: number
  shadow: boolean
  /** Exploded view: how far apart the parts are; 0 is put together, 1 is all clear of each other. */
  spread: number
  partsList: boolean
}

export const defaultBlueprint = (title: string): BlueprintSettings => ({
  style: 'drawing',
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
  around: 35,
  above: 28,
  light: -50,
  lineMm: 0.6,
  darkness: 0.6,
  shadow: true,
  spread: 1,
  partsList: true,
})
