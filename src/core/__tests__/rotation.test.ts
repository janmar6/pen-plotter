import { describe, expect, it } from 'vitest'
import {
  applyRotationDelta,
  getObjectPivot,
  getObjectRotation,
  snapRotation,
  textFrame,
  textLocalPaths,
} from '../geometry'
import type { Drawable, TextObject } from '../scene-model'

const stroke = { type: 'solid' as const }
const shapes: Drawable[] = [
  { id: 'r', type: 'rectangle', stroke, x: 10, y: 10, width: 30, height: 20, rotation: 0 },
  { id: 'p', type: 'polyline', stroke, points: [{ x: 10, y: 10 }, { x: 40, y: 10 }, { x: 40, y: 30 }] },
  {
    id: 'l',
    type: 'lineArt',
    stroke,
    x: 10,
    y: 10,
    widthMm: 30,
    heightMm: 20,
    paths: [[{ x: 0, y: 0 }, { x: 30, y: 20 }]],
  },
  {
    id: 't',
    type: 'text',
    stroke,
    content: 'L',
    position: { x: 10, y: 10 },
    fontSize: 5,
    fontFamily: 'sans',
    lineSpacing: 1,
    fat: false,
    wrapWidth: 50,
    paths: [[{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 30, y: 20 }]],
  },
] as Drawable[]

const turn = (o: Drawable, deg: number) =>
  ({ ...o, ...applyRotationDelta(o, getObjectPivot(o), deg) }) as Drawable

describe('rotating', () => {
  it.each(shapes)('snaps $type to its original angles after a free turn', (shape) => {
    const free = turn(shape, 22)
    expect(getObjectRotation(free)).toBeCloseTo(22)
    // What Ctrl does while turning a little further.
    const snapped = turn(free, snapRotation(getObjectRotation(free) + 5) - getObjectRotation(free))
    expect(getObjectRotation(snapped)).toBeCloseTo(45)
  })

  it('turns the text box with the text, around its middle', () => {
    const text = shapes[3] as TextObject
    const turned = turn(text, 22) as TextObject
    const [a, b] = [textFrame(text), textFrame(turned)]
    expect(b.rotation).toBeCloseTo(22)
    expect(b.width).toBeCloseTo(a.width)
    expect(b.height).toBeCloseTo(a.height)
    expect(getObjectPivot(turned).x).toBeCloseTo(getObjectPivot(text).x)
    expect(getObjectPivot(turned).y).toBeCloseTo(getObjectPivot(text).y)
    textLocalPaths(turned)[0].forEach((p, i) => {
      expect(p.x).toBeCloseTo(text.paths[0][i].x)
      expect(p.y).toBeCloseTo(text.paths[0][i].y)
    })
  })
})
