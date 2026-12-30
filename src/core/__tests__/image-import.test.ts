import { describe, expect, it } from 'vitest'
import {
  lineArtDetail,
  normalizeLineArtSettings,
  processLineArt,


  withLineArtDetail,
} from '../line-art'
import { thinEdges, traceEdgePaths } from '../line-art-pixels'
import { createEmptyLineArtMask, paintLineArtMask } from '../line-art-mask'
import { expandPixelGrid } from '../pixel-art'
import type { PixelGrid, Point } from '../scene-model'

function image(size: number, isDark: (x: number, y: number) => boolean): ImageData {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      data[i] = data[i + 1] = data[i + 2] = isDark(x, y) ? 0 : 255
      data[i + 3] = 255
    }
  }
  return { data, width: size, height: size } as ImageData
}

function totalLength(paths: Point[][]): number {
  let len = 0
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    }
  }
  return len
}

function trace(img: ImageData, settings: Parameters<typeof normalizeLineArtSettings>[0]) {
  return processLineArt(img, {
    widthMm: 100,
    heightMm: 100,
    originX: 0,
    originY: 0,
    contrast: 1,
    brightness: 0,
    invert: false,
    settings: normalizeLineArtSettings(settings),
  }).paths
}

describe('line art tracing', () => {
  it('draws one stroke for a thick line instead of several parallel ones', () => {
    // 1 mm wide, 60 mm long vertical bar.
    const bar = image(400, (x, y) => x >= 198 && x < 202 && y >= 80 && y < 320)
    const length = totalLength(trace(bar, { sigma: 2 }))
    expect(length).toBeGreaterThan(55)
    expect(length).toBeLessThan(66)
  })

  it('does not add ink to a clean line when the threshold drops', () => {
    const bar = image(400, (x, y) => x >= 198 && x < 202 && y >= 80 && y < 320)
    const normal = totalLength(trace(bar, { sigma: 2, threshold: 0.03 }))
    const sensitive = totalLength(trace(bar, { sigma: 2, threshold: 0.006 }))
    expect(sensitive).toBeLessThan(normal * 1.15)
  })

  it('finds more of a fine, faint texture as detail goes up', () => {
    const img = image(480, () => false)
    for (let y = 0; y < 480; y++) {
      for (let x = 0; x < 480; x++) {
        // Lines 1px wide, 8px apart, fading out to the right.
        const v = x % 8 === 0 ? 255 - 160 * (1 - x / 480) : 255
        img.data.fill(v, (y * 480 + x) * 4, (y * 480 + x) * 4 + 3)
      }
    }
    const base = normalizeLineArtSettings()
    const at = (detail: number) =>
      totalLength(trace(img, { ...base, ...withLineArtDetail(base, detail) }))
    expect(at(62)).toBeGreaterThan(at(20))
    expect(at(100)).toBeGreaterThan(at(62))
  })

  it('goes past 100% and back to the same slider position', () => {
    const base = normalizeLineArtSettings()
    const extra = { ...base, ...withLineArtDetail(base, 140) }
    expect(extra.sigma).toBeLessThan(withLineArtDetail(base, 100).sigma!)
    expect(lineArtDetail(extra)).toBe(140)
  })

  it('returns to the same settings when detail is moved and moved back', () => {
    const base = normalizeLineArtSettings({ threshold: 0.04 })
    const moved = { ...base, ...withLineArtDetail(base, 90) }
    const back = { ...moved, ...withLineArtDetail(moved, lineArtDetail(base)) }
    expect(back.threshold).toBeCloseTo(base.threshold, 2)
  })

  it('closes loops', () => {
    const size = 40
    const ring = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.abs(Math.hypot(x - 20, y - 20) - 12) < 1.5) ring[y * size + x] = 1
      }
    }
    const paths = traceEdgePaths(thinEdges(ring, size, size), size, size, 5)
    expect(paths).toHaveLength(1)
    // The stroke ends on one of its own first pixels, leaving no gap.
    expect(paths[0].slice(0, 4)).toContainEqual(paths[0][paths[0].length - 1])
  })
})

describe('painted areas', () => {
  // Faint vertical lines everywhere; the brush only covers the left half.
  const img = image(400, () => false)
  for (let i = 0; i < 400 * 400; i++) if (i % 400 % 10 === 0) img.data.fill(235, i * 4, i * 4 + 3)
  const run = (tool: 'boost' | 'suppress', threshold: number, enabled = true) => {
    const mask = createEmptyLineArtMask(400, 400)
    paintLineArtMask(mask, { x: 60, y: 0 }, { x: 60, y: 400 }, 100, tool)
    const { paths } = processLineArt(img, {
      widthMm: 100,
      heightMm: 100,
      originX: 0,
      originY: 0,
      contrast: 1,
      brightness: 0,
      invert: false,
      settings: normalizeLineArtSettings({ threshold }),
      mask,
      boost: { detail: 100, sensitivity: 4, contrast: 1, brightness: 0 },
      suppressEnabled: enabled,
      boostEnabled: enabled,
    })
    const left = totalLength(paths.filter((p) => p[0].x < 30))
    const right = totalLength(paths.filter((p) => p[0].x > 50))
    return { left, right }
  }

  it('boost finds lines the main settings miss, only where painted', () => {
    const { left, right } = run('boost', 0.1)
    expect(left).toBeGreaterThan(500)
    expect(right).toBe(0)
    expect(run('boost', 0.1, false).left).toBe(0)
  })

  it('suppress removes lines only where painted, and can be switched off', () => {
    const { left, right } = run('suppress', 0.005)
    expect(left).toBe(0)
    expect(right).toBeGreaterThan(500)
    expect(run('suppress', 0.005, false).left).toBeGreaterThan(500)
  })
})

describe('hatch', () => {
  it('is denser in the dark half than the light half', () => {
    const cols = 40
    const grid: Omit<PixelGrid, 'id' | 'stroke'> = {
      type: 'pixelGrid',
      x: 0,
      y: 0,
      cols,
      rows: cols,
      cellWidthMm: 2,
      cellHeightMm: 2,
      cells: Array.from({ length: cols * cols }, (_, i) => (i % cols < cols / 2 ? 230 : 60)),
      threshold: 6,
      style: { kind: 'hatch', minSize: 0.12, maxSize: 0.42, hatchAngle: 'horizontal' },
    }
    let dark = 0
    let light = 0
    for (const p of expandPixelGrid(grid as PixelGrid)) {
      if (p.type !== 'segment') continue
      const [x0, x1] = [Math.min(p.a.x, p.b.x), Math.max(p.a.x, p.b.x)]
      dark += Math.max(0, Math.min(x1, 40) - x0)
      light += Math.max(0, x1 - Math.max(x0, 40))
    }
    expect(light).toBeGreaterThan(0)
    expect(dark).toBeGreaterThan(light * 3)
  })
})
