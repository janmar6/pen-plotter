import { textToPaths, type HersheyFontId } from '@/fonts/hershey'
import { DEFAULT_PATTERN_SIZE_MM } from './fill-patterns'
import type { NewDrawable, Point } from './scene-model'

/** Monday-start Estonian weekday initials (E T K N R L P). */
export const ESTONIAN_WEEKDAYS = ['E', 'T', 'K', 'N', 'R', 'L', 'P'] as const

export const ESTONIAN_MONTHS = [
  'Jaanuar',
  'Veebruar',
  'Märts',
  'Aprill',
  'Mai',
  'Juuni',
  'Juuli',
  'August',
  'September',
  'Oktoober',
  'November',
  'Detsember',
] as const

/** Notebook page is always drawn at A5 (148×210mm), folded into two A6 halves. */
export const NOTEBOOK_PAGE_WIDTH_MM = 148
export const NOTEBOOK_PAGE_HEIGHT_MM = 210
export const NOTEBOOK_HALF_HEIGHT_MM = NOTEBOOK_PAGE_HEIGHT_MM / 2

const DAY_LIST_FONT_SIZE = 2.5
const DAY_LIST_LINE_SPACING = 2
const DAY_LIST_ROW_PITCH = DAY_LIST_FONT_SIZE * DAY_LIST_LINE_SPACING
const DAY_LIST_FONT: HersheyFontId = 'sans'

const MONTH_FONT_SIZE = 12.5
const YEAR_FONT_SIZE = 4
const YEAR_INDENT_MM = 6
const HEADING_FONT: HersheyFontId = 'script'

const CALENDAR_CELL_MM = 5
const CALENDAR_COLS = 7

const BOTTOM_LIST_DAY_COUNT = 19
const HIGHLIGHT_DOT_SIZE_MM = DEFAULT_PATTERN_SIZE_MM

/** Dotted box geometry — fixed, not derived from the page margin. */
const BOX_X = 15
const BOX_WIDTH = 130
const LOWER_BOX_Y = 110
const LOWER_BOX_HEIGHT = 95
/** Upper box's bottom edge — fixed 5mm above the fold, grows upward with day count. */
const UPPER_BOX_BOTTOM = 100

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/** 0 = Monday … 6 = Sunday, for a given calendar day. */
function mondayStartWeekday(year: number, month: number, day: number): number {
  const jsDay = new Date(year, month - 1, day).getDay()
  return (jsDay + 6) % 7
}

function weekdayLetter(year: number, month: number, day: number): string {
  return ESTONIAN_WEEKDAYS[mondayStartWeekday(year, month, day)]
}

function makeText(
  content: string,
  position: Point,
  fontSize: number,
  fontFamily: HersheyFontId,
  lineSpacing: number,
): NewDrawable {
  return {
    type: 'text',
    content,
    position,
    fontSize,
    fontFamily,
    lineSpacing,
    fat: false,
    paths: textToPaths(content, fontSize, lineSpacing, false, fontFamily),
  }
}

function dayListContent(year: number, month: number, startDay: number, count: number): string {
  const lines: string[] = []
  for (let i = 0; i < count; i++) {
    const day = startDay + i
    lines.push(`${String(day).padStart(2, ' ')} ${weekdayLetter(year, month, day)}`)
  }
  return lines.join('\n')
}

type Box = { x: number; y: number; width: number; height: number }

/**
 * Builds the day-list text plus its dotted highlights box. The dot grid snaps to
 * absolute 5mm lines (fill offset is 0), and `box.y`/`box.x` are always multiples
 * of the row pitch here, so the dots align exactly with the box edges — the text
 * is then vertically centered within each row's 5mm band to sit inside the dots.
 */
function dayListWithHighlights(content: string, box: Box, textX: number): NewDrawable[] {
  const rowInset = (DAY_LIST_ROW_PITCH - DAY_LIST_FONT_SIZE) / 2
  const listText = makeText(
    content,
    { x: textX, y: box.y + rowInset },
    DAY_LIST_FONT_SIZE,
    DAY_LIST_FONT,
    DAY_LIST_LINE_SPACING,
  )
  const rect: NewDrawable = {
    type: 'rectangle',
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    rotation: 0,
    fill: { pattern: 'dots', sizeMm: HIGHLIGHT_DOT_SIZE_MM },
  }
  return [listText, rect]
}

export type NotebookGeneratorOptions = {
  /** Page margin in mm, kept in the 3–5mm range. */
  marginMm?: number
}

/**
 * Generates a monthly notebook page as plot objects, laid out for an A5 sheet
 * folded into two A6 halves (top half = 0–105mm, bottom half = 105–210mm).
 */
export function generateNotebookPage(
  year: number,
  month: number,
  options: NotebookGeneratorOptions = {},
): NewDrawable[] {
  const marginMm = options.marginMm ?? 4
  const total = daysInMonth(year, month)
  const bottomCount = Math.min(BOTTOM_LIST_DAY_COUNT, total)
  const bottomStartDay = total - bottomCount + 1
  const topCount = total - bottomCount

  const objects: NewDrawable[] = []

  // --- Bottom half: last 19 days + highlights rectangle (fixed box) ---
  const bottomContent = dayListContent(year, month, bottomStartDay, bottomCount)
  objects.push(
    ...dayListWithHighlights(
      bottomContent,
      { x: BOX_X, y: LOWER_BOX_Y, width: BOX_WIDTH, height: LOWER_BOX_HEIGHT },
      marginMm,
    ),
  )

  // --- Top half: remaining days, box grows upward from a fixed bottom edge ---
  if (topCount > 0) {
    const topContent = dayListContent(year, month, 1, topCount)
    const topBoxHeight = DAY_LIST_ROW_PITCH * topCount
    const topBoxY = UPPER_BOX_BOTTOM - topBoxHeight
    objects.push(
      ...dayListWithHighlights(
        topContent,
        { x: BOX_X, y: topBoxY, width: BOX_WIDTH, height: topBoxHeight },
        marginMm,
      ),
    )
  }

  // --- Top-half whitespace: cursive month/year heading + mini calendar ---
  const monthContent = ESTONIAN_MONTHS[month - 1]
  objects.push(
    makeText(monthContent, { x: marginMm, y: marginMm }, MONTH_FONT_SIZE, HEADING_FONT, 1),
  )
  objects.push(
    makeText(
      String(year),
      { x: marginMm + YEAR_INDENT_MM, y: marginMm + MONTH_FONT_SIZE * 1.4 },
      YEAR_FONT_SIZE,
      HEADING_FONT,
      1,
    ),
  )

  const startWeekday = mondayStartWeekday(year, month, 1)
  const gridWidth = CALENDAR_COLS * CALENDAR_CELL_MM
  const gridX = NOTEBOOK_PAGE_WIDTH_MM - marginMm - gridWidth
  const gridY = marginMm
  for (let day = 1; day <= total; day++) {
    const cellIndex = startWeekday + day - 1
    const col = cellIndex % CALENDAR_COLS
    const row = Math.floor(cellIndex / CALENDAR_COLS)
    objects.push({
      type: 'rectangle',
      x: gridX + col * CALENDAR_CELL_MM,
      y: gridY + row * CALENDAR_CELL_MM,
      width: CALENDAR_CELL_MM,
      height: CALENDAR_CELL_MM,
      rotation: 0,
    })
  }

  return objects
}
