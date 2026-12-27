/**
 * Printable sheet for sampling someone's handwriting. The layout is fixed, so a
 * photo of it can be lined up by its corner markers and cut into letters.
 *
 * Sheets with this layout have been printed and filled in: don't move or reorder
 * anything here, or their photos can no longer be read.
 */

export const SHEET_WIDTH_MM = 210
export const SHEET_HEIGHT_MM = 297

export type SheetRect = { x: number; y: number; width: number; height: number }

export type SheetCell = SheetRect & {
  char: string
  /** 0 for the first version of the character, 1 for the next… */
  variant: number
  baselineY: number
  xHeightY: number
}

export type SheetLine = SheetRect & { text: string; baselineY: number }

export type SheetPage = {
  number: number
  title: string
  /** Solid corner squares: top-left, top-right, bottom-right, bottom-left. */
  markers: SheetRect[]
  /** One square per page number, beside the top-left marker. Also shows which way is up. */
  pageMarks: SheetRect[]
  cells: SheetCell[]
  lines: SheetLine[]
}

const MARKER_MM = 7
const MARKER_INSET_MM = 10
const PAGE_MARK_MM = 3
const CELL_WIDTH_MM = 13
const BOX_HEIGHT_MM = 15.5
const LABEL_HEIGHT_MM = 3.8
const COLUMNS = 14
const CELLS_TOP_MM = 34
const CELLS_LEFT_MM = (SHEET_WIDTH_MM - COLUMNS * CELL_WIDTH_MM) / 2
const BASELINE = 0.68
const X_HEIGHT = 0.36
const LINE_HEIGHT_MM = 14
const LINE_LABEL_MM = 4.5

const LOWERCASE = 'abcdefghijklmnopqrstuvwxyzõäöüšž'
const DIGITS = '0123456789'
const PUNCTUATION = '.,!?:;\'"-+=/()&@%€'

type CharacterSet = { chars: string; variants: number }

const PAGES: { title: string; sets: CharacterSet[]; lines: string[] }[] = [
  {
    title: 'Small letters and numbers',
    sets: [
      { chars: LOWERCASE, variants: 4 },
      { chars: DIGITS, variants: 3 },
    ],
    lines: [],
  },
  {
    title: 'Capitals, punctuation and sentences',
    sets: [
      { chars: LOWERCASE.toUpperCase(), variants: 2 },
      { chars: PUNCTUATION, variants: 2 },
    ],
    // Together these use every letter, and show natural spacing and joins.
    lines: [
      'The quick brown fox jumps over the lazy dog',
      'Põdur Zagrebi tšellomängija-följetonist',
      'Ciqo külmetas kehvas garaažis',
    ],
  },
]

function markerRects(): SheetRect[] {
  const right = SHEET_WIDTH_MM - MARKER_INSET_MM - MARKER_MM
  const bottom = SHEET_HEIGHT_MM - MARKER_INSET_MM - MARKER_MM
  return [
    [MARKER_INSET_MM, MARKER_INSET_MM],
    [right, MARKER_INSET_MM],
    [right, bottom],
    [MARKER_INSET_MM, bottom],
  ].map(([x, y]) => ({ x, y, width: MARKER_MM, height: MARKER_MM }))
}

export function handwritingSheetPages(): SheetPage[] {
  return PAGES.map(({ title, sets, lines }, pageIndex) => {
    const samples = sets.flatMap(({ chars, variants }) =>
      [...chars].flatMap((char) =>
        Array.from({ length: variants }, (_, variant) => ({ char, variant })),
      ),
    )
    const rowHeight = LABEL_HEIGHT_MM + BOX_HEIGHT_MM
    const cells = samples.map(({ char, variant }, i) => {
      const y = CELLS_TOP_MM + Math.floor(i / COLUMNS) * rowHeight + LABEL_HEIGHT_MM
      return {
        char,
        variant,
        x: CELLS_LEFT_MM + (i % COLUMNS) * CELL_WIDTH_MM,
        y,
        width: CELL_WIDTH_MM,
        height: BOX_HEIGHT_MM,
        baselineY: y + BOX_HEIGHT_MM * BASELINE,
        xHeightY: y + BOX_HEIGHT_MM * X_HEIGHT,
      }
    })
    const linesTop = CELLS_TOP_MM + Math.ceil(cells.length / COLUMNS) * rowHeight + 6

    return {
      number: pageIndex + 1,
      title,
      markers: markerRects(),
      pageMarks: Array.from({ length: pageIndex + 1 }, (_, i) => ({
        x: MARKER_INSET_MM + MARKER_MM + 3 + i * (PAGE_MARK_MM + 2),
        y: MARKER_INSET_MM,
        width: PAGE_MARK_MM,
        height: PAGE_MARK_MM,
      })),
      cells,
      lines: lines.map((text, i) => {
        const y = linesTop + i * (LINE_HEIGHT_MM + LINE_LABEL_MM) + LINE_LABEL_MM
        return {
          text,
          x: CELLS_LEFT_MM,
          y,
          width: COLUMNS * CELL_WIDTH_MM,
          height: LINE_HEIGHT_MM,
          baselineY: y + LINE_HEIGHT_MM * BASELINE,
        }
      }),
    }
  })
}

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

export function handwritingSheetSvg(page: SheetPage): string {
  const mm = (v: number) => String(Math.round(v * 100) / 100)
  const rect = (r: SheetRect, style: string) =>
    `<rect x="${mm(r.x)}" y="${mm(r.y)}" width="${mm(r.width)}" height="${mm(r.height)}" ${style}/>`
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    `<path d="M${mm(x1)} ${mm(y1)}H${mm(x2)}V${mm(y2)}" fill="none" stroke="#7a96a8" stroke-width="0.25"/>`
  const text = (x: number, y: number, size: number, content: string, fill = '#555') =>
    `<text x="${mm(x)}" y="${mm(y)}" font-size="${size}" fill="${fill}">${escapeXml(content)}</text>`
  const frame = 'fill="none" stroke="#a9bcc8" stroke-width="0.2"'

  // Only short ticks go inside the boxes, so no guide ever crosses the writing.
  const cells = page.cells.map((c) =>
    [
      rect(c, frame),
      text(c.x + 0.6, c.y - 0.8, 2.9, c.char),
      line(c.x, c.baselineY, c.x + 1.5, c.baselineY),
      line(c.x + c.width - 1.5, c.baselineY, c.x + c.width, c.baselineY),
      line(c.x, c.xHeightY, c.x + 0.7, c.xHeightY),
      line(c.x + c.width - 0.7, c.xHeightY, c.x + c.width, c.xHeightY),
    ].join(''),
  )
  const lines = page.lines.map(
    (l) =>
      rect(l, frame) +
      text(l.x + 0.6, l.y - 1, 3.2, l.text) +
      line(l.x, l.baselineY, l.x + 3, l.baselineY) +
      line(l.x + l.width - 3, l.baselineY, l.x + l.width, l.baselineY),
  )
  const titleX = 38
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_WIDTH_MM}mm" height="${SHEET_HEIGHT_MM}mm" viewBox="0 0 ${SHEET_WIDTH_MM} ${SHEET_HEIGHT_MM}" font-family="Helvetica, Arial, sans-serif">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    ...[...page.markers, ...page.pageMarks].map((r) => rect(r, 'fill="#000"')),
    text(titleX, 14.5, 4.6, `Handwriting sheet ${page.number}: ${page.title}`, '#222'),
    text(titleX, 19.5, 3, 'Write each character as you normally would, resting it on the lower ticks.'),
    text(titleX, 23.5, 3, 'Use a dark pen and stay inside the boxes. Keep the black squares clear.'),
    ...cells,
    ...lines,
    '</svg>',
  ].join('')
}

/** A document that prints one sheet per A4 page at true size. */
export function handwritingSheetPrintHtml(): string {
  const pages = handwritingSheetPages().map((page) => `<div>${handwritingSheetSvg(page)}</div>`)
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>handwriting sheet</title><style>
@page { size: A4 portrait; margin: 0 }
body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact }
div { height: ${SHEET_HEIGHT_MM - 0.5}mm; overflow: hidden; break-after: page }
div:last-child { break-after: auto }
svg { display: block }
</style></head><body>${pages.join('')}</body></html>`
}
