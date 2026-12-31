import { describe, expect, it } from 'vitest'
import { transformObject } from '../geometry'
import { processLineArt, type LineArtProcessInput } from '../line-art'
import { currentStyle, LINE_ART_START, LINE_ART_STYLES, styleSettings } from '../line-art-looks'
import { createEmptyLineArtMask } from '../line-art-mask'
import { expandPixelGrid, importOptionsFromGrid } from '../pixel-art'
import type { LineArt, LineArtSettings, PixelGrid, Point } from '../scene-model'

const SIZE = 200

/** Dark on the left, light on the right. */
const picture = () => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255)
  for (let i = 0; i < SIZE * SIZE; i++) data.fill(i % SIZE < SIZE / 2 ? 60 : 200, i * 4, i * 4 + 3)
  return { data, width: SIZE, height: SIZE } as ImageData
}
const trace = (settings: Partial<LineArtSettings>, extra: Partial<LineArtProcessInput> = {}) =>
  processLineArt(picture(), { widthMm: 100, heightMm: 100, originX: 0, originY: 0, contrast: 1, brightness: 0, invert: false, settings: { ...LINE_ART_START, ...settings }, ...extra }).paths
const length = (paths: Point[][]) => paths.reduce((sum, path) => sum + path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0), 0)
const part = (paths: Point[][], isIn: (p: Point) => boolean) => paths.map((path) => path.filter(isIn))
const style = (id: 'wave' | 'hatch' | 'lines-hatch') => styleSettings(id, LINE_ART_START)

describe('wavy and hatch lines', () => {
  it.each(['wave', 'hatch'] as const)('%s lines put more ink where it is dark', (id) => {
    const paths = trace(style(id))
    // Whole paths can cross the middle, so compare what lies on either side.
    expect(length(part(paths, (p) => p.x < 45))).toBeGreaterThan(length(part(paths, (p) => p.x > 55)) * 1.3)
  })

  it.each(['wave', 'hatch'] as const)('%s lines stop at what is cut away, with a line around the rest', (id) => {
    const mask = createEmptyLineArtMask(SIZE, SIZE)
    for (let i = 0; i < mask.cut.length; i++) if (Math.floor(i / SIZE) >= SIZE / 2) mask.cut[i] = 1
    const paths = trace(style(id), { mask })
    expect(paths.length).toBeGreaterThan(5)
    expect(Math.max(...paths.flat().map((p) => p.y))).toBeLessThan(51.5)
    const outlined = trace({ ...style(id), outline: true }, { mask })
    expect(length(outlined)).toBeGreaterThan(length(paths) + 90)
  })

  it('takes painted areas into account', () => {
    const mask = createEmptyLineArtMask(SIZE, SIZE)
    for (let i = 0; i < mask.suppress.length; i++) mask[Math.floor(i / SIZE) < SIZE / 2 ? 'suppress' : 'boost'][i] = 1
    const paths = trace(style('hatch'), { mask, boost: { detail: 125, sensitivity: 3, contrast: 1, brightness: 0 } })
    expect(part(paths, (p) => p.y < 48).flat()).toHaveLength(0)
    expect(length(part(paths, (p) => p.y > 52))).toBeGreaterThan(length(part(trace(style('hatch')), (p) => p.y > 52)))
  })

  it('goes together with line art', () => {
    const [lines, both] = [trace({}), trace(style('lines-hatch'))]
    expect(both.slice(0, lines.length)).toEqual(lines)
    expect(both.length).toBeGreaterThan(lines.length + 20)
  })

  it('knows its styles', () => {
    for (const { id } of LINE_ART_STYLES) expect(currentStyle({ ...LINE_ART_START, ...styleSettings(id, LINE_ART_START) })).toBe(id)
  })

  it('opens hatched imports from before as line art that looks the same', () => {
    const cols = 40
    const grid: PixelGrid = {
      id: 'g', stroke: { type: 'solid' }, type: 'pixelGrid', x: 5, y: 5, cellWidthMm: 2.5, cellHeightMm: 2.5, cols, rows: cols,
      cells: Array.from({ length: cols * cols }, (_, i) => (i % cols < cols / 2 ? 195 : 55)),
      style: { kind: 'hatch', minSize: 0.12, maxSize: 0.42, hatchAngle: 'cross' }, threshold: 6,
    }
    const options = importOptionsFromGrid(grid)
    expect(options).toMatchObject({ importStyle: 'lineArt', widthMm: 100, lineArt: { lines: false, tone: 'hatch', toneDirection: 'cross' } })
    const before = length(expandPixelGrid(grid).flatMap((p) => (p.type === 'segment' ? [[p.a, p.b]] : [])))
    expect(length(trace(options.lineArt)) / before).toBeCloseTo(1, 1)
  })

  it('keeps its look when the drawing is resized', () => {
    const settings = { ...LINE_ART_START, ...style('wave') }
    const art = { id: 'a', stroke: { type: 'solid' }, type: 'lineArt', x: 0, y: 0, widthMm: 10, heightMm: 10, paths: [], source: { settings } } as unknown as LineArt
    expect((transformObject(art, { x: 0, y: 0 }, 0, 2, 2) as LineArt).source?.settings.toneSpacing).toBe(4)
  })
})
