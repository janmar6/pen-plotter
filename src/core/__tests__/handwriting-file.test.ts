import { describe, expect, it } from 'vitest'
import { type HandwritingFont, parseHandwriting, serializeHandwriting } from '../handwriting-font'

const glyph = { width: 2, strokes: [[{ x: 0, y: -5 }, { x: 2, y: 0 }]] }
const font: HandwritingFont = {
  version: 1,
  glyphs: { a: [glyph, glyph], õ: [glyph] },
  lines: [{ text: 'aõ', glyph }],
}

describe('handwriting files', () => {
  it('come back exactly as saved', () => {
    expect(parseHandwriting(serializeHandwriting(font))).toEqual(font)
  })

  it.each([
    ['not JSON', 'hello'],
    ['empty JSON', 'null'],
    ['a project file', JSON.stringify({ version: 1, objects: [] })],
    ['no letters', serializeHandwriting({ ...font, glyphs: {} })],
    ['a broken letter', serializeHandwriting({ ...font, glyphs: { a: [{ width: 1, strokes: [[]] }] } })],
    ['a broken sentence', serializeHandwriting({ ...font, lines: [{ text: 'a', glyph: null }] })],
  ])('are refused when they hold %s', (_, json) => {
    expect(parseHandwriting(json)).toBeNull()
  })
})
