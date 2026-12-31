import { describe, expect, it } from 'vitest'
import { LEAST_GAP_MM, shadeStrokes } from '../line-art-shading'

describe('shading', () => {
  it('never closes up on a small face, however dark it is', () => {
    const [size, pixel] = [100, 0.15]
    for (const amount of [0.3, 0.6, 1]) {
      const strokes = shadeStrokes(new Float32Array(size * size), new Uint8Array(size * size), size, size, amount, 0.5, pixel, true)
      expect(strokes.length).toBeGreaterThan(3)
      // All run the same way, so their distance from one corner tells the gaps.
      const offs = strokes.map(([p]) => ((p.y - p.x) * pixel) / Math.SQRT2).sort((a, b) => a - b)
      for (let i = 1; i < offs.length; i++) expect(offs[i] - offs[i - 1]).toBeGreaterThan(LEAST_GAP_MM * 0.98)
    }
  })
})
