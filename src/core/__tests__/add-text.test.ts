import { beforeEach, describe, expect, it } from 'vitest'
import { getPaperDimensions } from '../canvas-sizes'
import { getObjectBounds } from '../geometry'
import type { TextObject } from '../scene-model'
import {
  addText,
  clearScene,
  getState,
  resetTextWrap,
  setCanvasSize,
  setFontSize,
  updateTextContent,
} from '@/store/editor-store'

const LONG = 'The quick brown fox jumps over the lazy dog and then does it all over again. '.repeat(3)
const last = () => getState().scene.objects.at(-1) as TextObject
const expectOnPage = () => {
  const paper = getPaperDimensions(getState().canvasSize, getState().pageRotation)
  const b = getObjectBounds(last())!
  expect(b.minX).toBeGreaterThanOrEqual(-0.01)
  expect(b.minY).toBeGreaterThanOrEqual(-0.01)
  expect(b.maxX).toBeLessThanOrEqual(paper.widthMm + 0.01)
  expect(b.maxY).toBeLessThanOrEqual(paper.heightMm + 0.01)
}

describe('adding text', () => {
  beforeEach(() => {
    clearScene()
    setCanvasSize('A5')
    setFontSize(4)
  })

  it('leaves short text unwrapped where it was clicked', () => {
    addText('Hi', { x: 50, y: 60 })
    expect(last().wrapWidth).toBeUndefined()
    expect(Math.abs(last().position.x - 50)).toBeLessThan(1)
  })

  it.each([
    [undefined],
    [{ x: 20, y: 20 }],
    [{ x: 140, y: 205 }],
  ])('keeps long text on the page, placed at %o', (at) => {
    addText(LONG, at)
    expect(last().wrapWidth).toBeGreaterThan(0)
    expectOnPage()
  })

  it('puts pasted text below what is already there', () => {
    addText('First')
    const first = getObjectBounds(last())!
    addText('Second')
    expect(getObjectBounds(last())!.minY).toBeGreaterThan(first.maxY)
  })

  it('wraps when an edit makes the text too wide, and again after a reset', () => {
    addText('Hi', { x: 20, y: 20 })
    updateTextContent(last().id, LONG)
    expectOnPage()
    const { wrapWidth } = last()
    resetTextWrap(last().id)
    expect(last().wrapWidth).toBeCloseTo(wrapWidth!, 0)
    expectOnPage()
  })
})
