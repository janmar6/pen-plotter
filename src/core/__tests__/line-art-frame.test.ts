import { describe, expect, it } from 'vitest'
import { applyRotationDelta, transformObject, uprightLineArt } from '../geometry'
import { createEmptyLineArtMask, cropLineArtMask } from '../line-art-mask'
import type { LineArt } from '../scene-model'

/** A photo of 100 × 60 whose background is cut away: its only line is far from the edges. */
const art: LineArt = {
  id: 'a',
  type: 'lineArt',
  stroke: { color: '#000', width: 0.4 } as unknown as LineArt['stroke'],
  x: 20,
  y: 30,
  widthMm: 100,
  heightMm: 60,
  paths: [[{ x: 40, y: 20 }, { x: 60, y: 20 }]],
}
const turn = (from: LineArt, deg: number, pivot = { x: 0, y: 0 }) => ({ ...from, ...applyRotationDelta(from, pivot, deg) }) as LineArt
const world = (a: LineArt) => a.paths.flat().map((p) => [p.x + a.x, p.y + a.y])

describe('the frame of line art', () => {
  it('turns with the drawing', () => {
    const turned = turn(art, 90)
    expect([turned.widthMm, turned.heightMm]).toEqual([expect.closeTo(60), expect.closeTo(100)])
    // (60, 50) turned a quarter around the origin.
    expect(world(turned)[0]).toEqual([expect.closeTo(-50), expect.closeTo(60)])
    expect([turned.x, turned.y]).toEqual([expect.closeTo(-90), expect.closeTo(20)])
  })

  it('comes back exactly, by any road', () => {
    const back = turn(turn(turn(art, 25), 80, { x: 50, y: 9 }), -105, { x: 3, y: 4 })
    expect([back.widthMm, back.heightMm]).toEqual([expect.closeTo(100), expect.closeTo(60)])
    const [from, to] = world(back)
    expect([to[0] - from[0], to[1] - from[1]]).toEqual([expect.closeTo(20), expect.closeTo(0)])
  })

  it('is upright again for editing, around the same middle', () => {
    const turned = turn(art, 30)
    const upright = uprightLineArt(turned)
    expect([upright.widthMm, upright.heightMm]).toEqual([100, 60])
    expect(upright.x + 50).toBeCloseTo(turned.x + turned.widthMm / 2)
    expect(uprightLineArt(art)).toBe(art)
  })

  it('keeps its shape when resized', () => {
    const small = transformObject(art, { x: 70, y: 60 }, 0, 0.5, 0.5) as LineArt
    expect([small.widthMm, small.heightMm]).toEqual([expect.closeTo(50), expect.closeTo(30)])
    const turned = transformObject(turn(art, 90), { x: 0, y: 0 }, 0, 2, 2) as LineArt
    expect(uprightLineArt(turned).widthMm).toBeCloseTo(200)
  })
})

it('crops painted areas along with the picture', () => {
  const mask = createEmptyLineArtMask(100, 50)
  for (let i = 0; i < mask.cut.length; i++) if (i % 100 >= 50) mask.cut[i] = 1
  const part = cropLineArtMask(mask, { x: 0.25, y: 0, width: 0.5, height: 0.5 }, { width: 200, height: 100 })
  expect(part.cut).toHaveLength(20000)
  expect(part.cut[50 * 200 + 60]).toBe(0)
  expect(part.cut[50 * 200 + 140]).toBe(1)
  expect(part.boost.some((v) => v > 0)).toBe(false)
})
