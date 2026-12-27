import { describe, expect, it } from 'vitest'
import {
  handwritingSheetPages,
  handwritingSheetSvg,
  SHEET_HEIGHT_MM,
  SHEET_WIDTH_MM,
  type SheetRect,
} from '../handwriting-sheet'

const overlaps = (a: SheetRect, b: SheetRect) =>
  a.x < b.x + b.width - 1e-6 &&
  b.x < a.x + a.width - 1e-6 &&
  a.y < b.y + b.height - 1e-6 &&
  b.y < a.y + a.height - 1e-6

describe('handwriting sheet', () => {
  const pages = handwritingSheetPages()

  it('keeps everything on the page without overlaps', () => {
    for (const page of pages) {
      const rects = [...page.markers, ...page.pageMarks, ...page.cells, ...page.lines]
      rects.forEach((a, i) => {
        expect(a.x >= 10 && a.x + a.width <= SHEET_WIDTH_MM - 10).toBe(true)
        expect(a.y >= 10 && a.y + a.height <= SHEET_HEIGHT_MM - 10).toBe(true)
        for (const b of rects.slice(i + 1)) expect(overlaps(a, b)).toBe(false)
      })
    }
  })

  it('has several versions of every letter, including Estonian ones', () => {
    const cells = pages.flatMap((p) => p.cells)
    for (const char of 'azõäöüšž') {
      expect(cells.filter((c) => c.char === char)).toHaveLength(4)
      expect(cells.filter((c) => c.char === char.toUpperCase())).toHaveLength(2)
    }
    expect(new Set(cells.map((c) => c.char + c.variant)).size).toBe(cells.length)
  })

  it('keeps the layout of sheets that are already printed', () => {
    const summary = pages.map((p) => {
      const last = p.cells.at(-1)!
      return [p.cells.map((c) => c.char).join(''), last.x, last.y, last.baselineY, p.lines.map((l) => l.y)]
    })
    expect(summary).toMatchInlineSnapshot(`
      [
        [
          "aaaabbbbccccddddeeeeffffgggghhhhiiiijjjjkkkkllllmmmmnnnnooooppppqqqqrrrrssssttttuuuuvvvvwwwwxxxxyyyyzzzzõõõõääääööööüüüüššššžžžž000111222333444555666777888999",
          53,
          250.10000000000002,
          260.64000000000004,
          [],
        ],
        [
          "AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPPQQRRSSTTUUVVWWXXYYZZÕÕÄÄÖÖÜÜŠŠŽŽ..,,!!??::;;''""--++==//(())&&@@%%€€",
          27,
          172.9,
          183.44,
          [
            198.9,
            217.4,
            235.9,
          ],
        ],
      ]
    `)
    expect(pages[0].markers).toMatchInlineSnapshot(`
      [
        {
          "height": 7,
          "width": 7,
          "x": 10,
          "y": 10,
        },
        {
          "height": 7,
          "width": 7,
          "x": 193,
          "y": 10,
        },
        {
          "height": 7,
          "width": 7,
          "x": 193,
          "y": 280,
        },
        {
          "height": 7,
          "width": 7,
          "x": 10,
          "y": 280,
        },
      ]
    `)
  })

  it('escapes characters that would break the SVG', () => {
    const svg = pages.map(handwritingSheetSvg).join('')
    expect(svg).toContain('>&amp;</text>')
    expect(svg).not.toMatch(/&(?!amp;|quot;|lt;)/)
  })
})
