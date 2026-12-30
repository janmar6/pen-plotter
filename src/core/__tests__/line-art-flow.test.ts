import { describe, expect, it } from 'vitest'
import { processLineArt, type LineArtProcessInput } from '../line-art'
import { joinGaps } from '../line-art-flow'
import { currentLook, LINE_ART_LOOKS, LINE_ART_START, lineAmount, thresholdFor } from '../line-art-looks'
import { createEmptyLineArtMask } from '../line-art-mask'
import { importOptionsFromLineArt } from '../pixel-art'
import { cutAround } from '../photo-regions'
import type { LineArt, LineArtSettings, Point } from '../scene-model'
import { createRandom } from '../pattern-tools'

const SIZE = 300

/** A light picture with a dark disc in the middle and noise like skin or film grain. */
function picture(noise: number, disc = 60, size = SIZE): ImageData {
  const random = createRandom(4)
  const data = new Uint8ClampedArray(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const isDark = Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2) < disc
    data.fill((isDark ? 90 : 190) + (random() - 0.5) * noise, i * 4, i * 4 + 3)
    data[i * 4 + 3] = 255
  }
  return { data, width: size, height: size } as ImageData
}

const trace = (image: ImageData, settings: Partial<LineArtSettings> = {}, extra: Partial<LineArtProcessInput> = {}) =>
  processLineArt(image, { widthMm: 150, heightMm: 150, originX: 0, originY: 0, contrast: 2, brightness: 0, invert: false, settings: { ...LINE_ART_START, ...settings }, ...extra }).paths
const length = (paths: Point[][]) => paths.reduce((sum, path) => sum + path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0), 0)
const fromMiddle = (p: Point) => Math.hypot(p.x - 75, p.y - 75)

describe('flow line art', () => {
  it('draws the edge and ignores grain', () => {
    const noisy = trace(picture(45))
    const isEdge = (path: Point[]) => path.every((p) => Math.abs(fromMiddle(p) - 30) < 2.5)
    expect(length(noisy.filter(isEdge))).toBeGreaterThan(Math.PI * 60 * 0.9)
    expect(length(noisy.filter((path) => !isEdge(path)))).toBeLessThan(150)
    // The first line finder drowns in the same picture.
    expect(trace(picture(45), { method: 'classic' }).length).toBeGreaterThan(noisy.length * 5)
  })

  it('leaves out what is cut away and can draw a line around the rest', () => {
    const mask = createEmptyLineArtMask(SIZE, SIZE)
    for (let i = 0; i < mask.cut.length; i++) if (i % SIZE > SIZE / 2) mask.cut[i] = 1
    const half = trace(picture(0), {}, { mask })
    expect(half.length).toBeGreaterThan(0)
    expect(Math.max(...half.flat().map((p) => p.x))).toBeLessThan(77)
    const outlined = trace(picture(0), { outline: true }, { mask })
    expect(length(outlined.filter((path) => path.every((p) => Math.abs(p.x - 75) < 1.5)))).toBeGreaterThan(130)
  })

  it('shades only the dark part', () => {
    const strokes = trace(picture(0), { shading: 0.6 }).slice(trace(picture(0)).length)
    expect(strokes.length).toBeGreaterThan(10)
    expect(Math.max(...strokes.flat().map(fromMiddle))).toBeLessThan(32)
  })

  it('traces small pictures without corners', () => {
    const [ring] = trace(picture(0, 12, 60)).sort((a, b) => b.length - a.length)
    expect(ring.length).toBeGreaterThan(20)
    expect(ring.every((p) => Math.abs(fromMiddle(p) - 30) < 4.5)).toBe(true)
  })

  it('sees an edge between equally bright colours, once', () => {
    const colours = (left: number[], right: number[]) => {
      const image = picture(0)
      for (let i = 0; i < SIZE * SIZE; i++) image.data.set(i % SIZE < SIZE / 2 ? left : right, i * 4)
      return length(trace(image))
    }
    // Both have a brightness of about 128.
    const once = colours([224, 90, 74], [90, 164, 45])
    expect(once).toBeGreaterThan(120)
    expect(once).toBeLessThan(170)
    // Different in brightness as well: still one line.
    expect(colours([185, 138, 30], [90, 164, 45])).toBeLessThan(170)
  })

  it('finds lines in the dark or the light part when asked', () => {
    const faintEdge = (tone: number, settings: Partial<LineArtSettings>) => {
      const image = picture(0)
      for (let i = 0; i < SIZE * SIZE; i++) image.data.fill(i % SIZE < SIZE / 2 ? tone : tone + 12, i * 4, i * 4 + 3)
      return length(trace(image, { threshold: 0.012, even: 0, ...settings }))
    }
    expect(faintEdge(30, { shadows: 2 })).toBeGreaterThan(100)
    expect(faintEdge(30, { highlights: 2 })).toBe(0)
    expect(faintEdge(220, { highlights: 2 })).toBeGreaterThan(100)
    expect(faintEdge(220, { shadows: 2 })).toBe(0)
  })
})

describe('line art helpers', () => {
  const run = (x0: number, x1: number, y: number) => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y }))

  it('joins strokes that point at each other, and only those', () => {
    expect(joinGaps([run(0, 20, 5), run(24, 40, 5)], 6)).toHaveLength(1)
    expect(joinGaps([run(0, 20, 5), run(24, 40, 9)], 6)).toHaveLength(2)
    expect(joinGaps([run(0, 20, 5), run(40, 60, 5)], 6)).toHaveLength(2)
  })

  it('cuts along a shape without crumbs or pinholes', () => {
    const at = (x: number, y: number) => {
      if (Math.hypot(x - 32, y - 32) < 2) return 0
      return Math.hypot(x - 32, y - 32) < 20 || Math.hypot(x - 4, y - 4) < 2 ? 1 : 0
    }
    const values = Float32Array.from({ length: 64 * 64 }, (_, i) => at(i % 64, Math.floor(i / 64)))
    const cut = cutAround({ width: 64, height: 64, values }, new Float32Array(256 * 256).fill(0.5), 256, 256)
    const look = (x: number, y: number) => cut[y * 4 * 256 + x * 4]
    expect(look(20, 32)).toBeLessThan(0.1)
    expect(look(4, 4)).toBeGreaterThan(0.9)
    expect(look(60, 60)).toBeGreaterThan(0.9)
  })

  it('knows its looks, and the amount slider goes both ways', () => {
    for (const look of LINE_ART_LOOKS) expect(currentLook({ ...LINE_ART_START, ...look.settings })).toBe(look.id)
    expect(currentLook(LINE_ART_START)).toBe('balanced')
    expect(currentLook({ ...LINE_ART_START, calm: 0.7 })).toBeNull()
    for (const v of [0, 35, 100]) expect(lineAmount({ ...LINE_ART_START, threshold: thresholdFor(v, LINE_ART_START) })).toBe(v)
  })

  it('opens older drawings with the line finder they were made with', () => {
    const { sigma, k, threshold } = LINE_ART_START
    const source = { imageDataUrl: '', imageWidth: 10, imageHeight: 10, contrast: 1, brightness: 0, invert: false, settings: { sigma, k, threshold } as LineArtSettings }
    const old = { type: 'lineArt', x: 0, y: 0, widthMm: 10, heightMm: 10, paths: [], source } as unknown as LineArt
    expect(importOptionsFromLineArt(old).lineArt.method).toBe('classic')
  })
})
