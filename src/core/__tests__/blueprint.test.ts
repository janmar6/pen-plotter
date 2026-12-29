import { describe, expect, it } from 'vitest'
import { drawEngraving } from '../blueprint/engraving'
import { boundsOf, measure, type Mesh, meshFromTriangles } from '../blueprint/mesh'
import { readModel } from '../blueprint/model-files'
import { sampleFlange } from '../blueprint/sample'
import { defaultBlueprint } from '../blueprint/settings'
import { drawSheet } from '../blueprint/sheet'
import { DIRECTIONS, drawView } from '../blueprint/view'
import type { Point } from '../scene-model'

const QUADS = ['0 4 6 2', '1 3 7 5', '0 1 5 4', '2 6 7 3', '0 2 3 1', '4 5 7 6'].map((q) => q.split(' ').map(Number))
const corner = (i: number, x: number, y: number, z: number, w: number) => [x + (i & 1) * w, y + ((i >> 1) & 1) * w, z + (i >> 2) * w]
const cube = (x: number, y: number, z: number, w: number): number[] =>
  QUADS.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap((i) => corner(i, x, y, z, w)))
const length = (segments: { x: number; y: number }[][]) =>
  segments.reduce((sum, [a, b]) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0)
const encode = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer
const options = { edgeAngle: 25, showHidden: true }

describe('technical drawings', () => {
  it('measures the example flange like the formulas do', () => {
    const { volume } = measure(sampleFlange())
    const exact = Math.PI * (42 ** 2 * 10 + 20 ** 2 * 24 - 11 ** 2 * 34 - 6 * 4 ** 2 * 10)
    expect(Math.abs(volume! / exact - 1)).toBeLessThan(0.01)
  })

  it('finds the holes of the flange from above', () => {
    const { circles } = drawView(sampleFlange(), DIRECTIONS.top, options)
    expect(circles.filter((c) => c.isHole && Math.abs(c.r - 4) < 0.01)).toHaveLength(6)
    expect(circles.filter((c) => c.isHole && Math.abs(c.r - 11) < 0.01)).toHaveLength(1)
    expect(circles.filter((c) => !c.isHole).map((c) => Math.round(c.r * 10) / 10).sort()).toEqual([18.5, 20, 42])
  })

  it('hides what is behind something else', () => {
    // A small cube right behind a big one, and one that sticks out by half.
    const big = cube(0, 0, 0, 10)
    const behind = drawView(meshFromTriangles([...big, ...cube(3, 20, 3, 2)]), DIRECTIONS.front, options)
    expect(length(behind.hidden.filter(([a]) => a.x > 1 && a.x < 9 && a.y > 1 && a.y < 9))).toBeGreaterThan(7.9)
    expect(behind.visible.flat().some((p) => p.x > 1 && p.x < 9 && p.y > 1 && p.y < 9)).toBe(false)
    const half = drawView(meshFromTriangles([...big, ...cube(8, 20, 3, 4)]), DIRECTIONS.front, options)
    const outside = half.visible.flat().filter((p) => p.x > 10.01)
    expect(outside.length).toBeGreaterThan(0)
    expect(Math.max(...outside.map((p) => p.x))).toBeCloseTo(12)
    expect(half.visible.flat().some((p) => p.x > 8.01 && p.x < 9.99 && p.y > 0.1 && p.y < 9.9)).toBe(false)
  })

  it('cuts a hollow box open', () => {
    const inner = cube(2, 2, 2, 6)
    // Turned inside out, so it's a hole.
    for (let i = 0; i < inner.length; i += 9) {
      const [a, b] = [inner.slice(i, i + 3), inner.slice(i + 3, i + 6)]
      inner.splice(i, 6, ...b, ...a)
    }
    const mesh = meshFromTriangles([...cube(0, 0, 0, 10), ...inner])
    expect(measure(mesh).volume).toBeCloseTo(1000 - 216)
    const { cut } = drawView(mesh, DIRECTIONS.left, { ...options, cutAt: -5.01 })
    expect(length(cut)).toBeCloseTo(40 + 24)
  })

  it('stays on the sheet, whichever way the part and the page are turned', () => {
    const mesh = sampleFlange()
    for (const [width, height] of [[190, 128], [128, 190], [400, 277], [60, 60]]) {
      for (const [turns, tips] of [[0, 0], [1, 1], [2, 3]]) {
        for (const section of [true, false]) {
          const paths = drawSheet(mesh, { ...defaultBlueprint('Part'), turns, tips, section, textMm: 3 }, width, height)
          const isInside = paths.flat().every((p) => p.x > -0.01 && p.x < width + 0.01 && p.y > -0.01 && p.y < height + 0.01)
          expect(isInside, `${width}x${height} ${turns} ${tips} ${section}`).toBe(true)
        }
      }
    }
  })

  it('reads STL and OBJ files', async () => {
    const corners = cube(1, 2, 3, 4)
    const check = (mesh: Mesh) => {
      expect(boundsOf(mesh)).toEqual({ min: [1, 2, 3], max: [5, 6, 7] })
      expect(measure(mesh).volume).toBeCloseTo(64)
      expect(mesh.points).toHaveLength(8)
    }
    const text = ['solid x']
    for (let i = 0; i < corners.length; i += 3) text.push(`vertex ${corners.slice(i, i + 3).join(' ')}`)
    check(await readModel('a.STL', encode(text.join('\n'))))

    const binary = new DataView(new ArrayBuffer(84 + 12 * 50))
    binary.setUint32(80, 12, true)
    corners.forEach((c, i) => binary.setFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, c, true))
    check(await readModel('a.stl', binary.buffer))

    const points = Array.from({ length: 8 }, (_, i) => `v ${corner(i, 1, 2, 3, 4).join(' ')}`)
    const faces = QUADS.map((q) => `f ${q.map((i) => `${i + 1}//1`).join(' ')}`)
    check(await readModel('a.obj', encode([...points, ...faces].join('\n'))))
  })

  it('says what to do with files it cannot read', async () => {
    await expect(readModel('part.FCStd', encode('x'))).rejects.toThrow(/export/)
    await expect(readModel('empty.stl', encode('solid x'))).rejects.toThrow(/no 3D shape/)
  })
})

describe('engraving', () => {
  const draw = (changes: Partial<ReturnType<typeof defaultBlueprint>>) =>
    drawEngraving(sampleFlange(), { ...defaultBlueprint('Flange'), style: 'engraving', ...changes }, 120, 160)
  const inked = (paths: Point[][]) =>
    paths.reduce((sum, path) => sum + path.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - path[i].x, p.y - path[i].y), 0), 0)

  it('stays on the page from every side', () => {
    for (const around of [-180, -60, 35, 90]) {
      for (const above of [0, 28, 85]) {
        const points = draw({ around, above }).flat()
        expect(points.length).toBeGreaterThan(200)
        expect(points.every((p) => p.x >= -1e-6 && p.x <= 120 + 1e-6 && p.y >= -1e-6 && p.y <= 160 + 1e-6)).toBe(true)
      }
    }
  })

  it('uses more ink when darker, and for a shadow', () => {
    expect(inked(draw({ darkness: 1 }))).toBeGreaterThan(inked(draw({ darkness: 0.2 })) * 1.3)
    const shadow = { light: -50, above: 28 }
    expect(draw({ ...shadow, shadow: true })).not.toEqual(draw({ ...shadow, shadow: false }))
  })
})
