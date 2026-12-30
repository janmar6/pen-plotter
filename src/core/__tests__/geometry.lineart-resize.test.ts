import { DEFAULT_LINE_ART_SETTINGS } from '../line-art'
import { describe, expect, it } from 'vitest'
import { transformObject } from '../geometry'
import type { LineArt } from '../scene-model'

function makeLineArt(widthMm: number, heightMm: number): LineArt {
  return {
    id: 'la1',
    type: 'lineArt',
    stroke: { type: 'solid' },
    x: 0,
    y: 0,
    widthMm,
    heightMm,
    paths: [
      [
        { x: 0, y: 0 },
        { x: widthMm, y: 0 },
        { x: widthMm, y: heightMm },
        { x: 0, y: heightMm },
      ],
    ],
    source: {
      imageDataUrl: 'data:image/png;base64,',
      imageWidth: 200,
      imageHeight: 120,
      contrast: 1,
      brightness: 0,
      invert: false,
      settings: {
        ...DEFAULT_LINE_ART_SETTINGS,
        sigma: 1.4,
        k: 2.1,
        threshold: 0.03,
        smooth: 0,
        simplify: 1.2,
        minLineLength: 1.5,
        gamma: 1,
        blackPoint: 0,
        whitePoint: 255,
        edgeGain: 1,
        bilateralSpatial: 0,
        bilateralRange: 0,
        hysteresisLow: 0,
        coherenceFilter: 0,
      },
    },
  }
}

describe('transformObject — lineArt resize', () => {
  it('shrinks the stored simplify/minLineLength tolerances along with the object', () => {
    const art = makeLineArt(100, 60)
    const center = { x: 50, y: 30 }

    // Shrink to 1/3 size (mirrors dragging a resize handle substantially smaller).
    const resized = transformObject(art, center, 0, 1 / 3, 1 / 3) as LineArt

    expect(resized.widthMm).toBeCloseTo(100 / 3, 5)
    expect(resized.source?.settings.simplify).toBeCloseTo(1.2 / 3, 5)
    expect(resized.source?.settings.minLineLength).toBeCloseTo(1.5 / 3, 5)
  })

  it('grows the stored tolerances when the object is enlarged', () => {
    const art = makeLineArt(100, 60)
    const center = { x: 50, y: 30 }

    const resized = transformObject(art, center, 0, 2, 2) as LineArt

    expect(resized.source?.settings.simplify).toBeCloseTo(2.4, 5)
    expect(resized.source?.settings.minLineLength).toBeCloseTo(3.0, 5)
  })

  it('leaves tolerances unchanged when the object is only moved/rotated (scale 1)', () => {
    const art = makeLineArt(100, 60)
    const center = { x: 50, y: 30 }

    const rotated = transformObject(art, center, 45, 1, 1) as LineArt

    expect(rotated.source?.settings.simplify).toBeCloseTo(1.2, 5)
    expect(rotated.source?.settings.minLineLength).toBeCloseTo(1.5, 5)
  })
})
