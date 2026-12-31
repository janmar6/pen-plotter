import type { LineArt, LineArtSettings, PixelArtStyle, PixelGrid, PixelGridSource, Point } from './scene-model'
import { PEN_VISUAL_WIDTH } from './scene-model'
import { normalizeLineArtSettings } from './line-art'
import { transformPoints } from './geometry'
import { sampleCompositedLuminance } from './line-art-pixels'
import { DEFAULT_WAVE_SPACING_MM, hatchLines, hatchPitch, TONE_SKIP, waveLines, type HatchDirection, type ToneArea } from './tone-lines'

/** Wavy and hatch lines are part of line art, on their own or under its lines. */
export type ImportStyleId = Exclude<PixelArtStyle['kind'], 'wave' | 'hatch'> | 'lineArt'

export type PngImportOptions = {
  importStyle: ImportStyleId
  cols: number
  rows: number
  widthMm: number
  heightMm: number
  originX: number
  originY: number
  ditherEnabled: boolean
  /** Gray levels when dither is off (2–8). */
  levels: number
  contrast: number
  brightness: number
  invert: boolean
  style: PixelArtStyle
  lineArt: LineArtSettings
  /** Cells below this tone (0–255) are skipped. */
  threshold: number
}

export type PixelPlotPrimitive =
  | { type: 'circle'; center: Point; radius: number }
  | { type: 'dot'; center: Point }
  | { type: 'segment'; a: Point; b: Point }
  | { type: 'path'; points: Point[] }
  | { type: 'rect'; x: number; y: number; width: number; height: number }

const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

/** Longest side an image is worked on at; the pen can't show more. */
const LOADED_MAX_PX = 3200

export async function loadImageData(
  file: File,
): Promise<{ data: ImageData; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  // Phones take larger photos than their browsers can put on a canvas.
  const scale = Math.min(1, LOADED_MAX_PX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Could not create canvas context')
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height)
  bitmap.close()
  return { data, width, height }
}

function clampTone(value: number): number {
  return Math.max(0, Math.min(255, value))
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function applyToneAdjust(
  values: Float32Array,
  contrast: number,
  brightness: number,
): Float32Array {
  const out = new Float32Array(values.length)
  for (let i = 0; i < values.length; i++) {
    let v = (values[i] - 128) * contrast + 128 + brightness
    out[i] = clampTone(v)
  }
  return out
}

/** Convert luminance to ink: dark → high ink, white/transparent → no ink. */
function luminanceToInk(luminance: Float32Array, invert: boolean): Float32Array {
  const out = new Float32Array(luminance.length)
  for (let i = 0; i < luminance.length; i++) {
    out[i] = invert ? luminance[i] : 255 - luminance[i]
  }
  return out
}

function quantizeLevels(values: Float32Array, levels: number): Uint8Array {
  const steps = Math.max(2, Math.min(8, levels))
  const out = new Uint8Array(values.length)
  const step = 255 / (steps - 1)
  for (let i = 0; i < values.length; i++) {
    out[i] = Math.round(values[i] / step) * step
  }
  return out
}

function ditherBayer(values: Float32Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(values.length)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col
      const threshold = ((BAYER_4[row % 4][col % 4] + 0.5) / 16) * 255
      out[i] = values[i] >= threshold ? 255 : 0
    }
  }
  return out
}

/** Original image as grayscale — no contrast/brightness/invert applied. */
/** Plot preview matching canvas rendering (pen width, stroke outlines). */
export function renderPlotPreview(
  ctx: CanvasRenderingContext2D,
  grid: Omit<PixelGrid, 'id' | 'stroke'>,
  widthPx: number,
): number {
  const gridWidthMm = grid.cols * grid.cellWidthMm
  const gridHeightMm = grid.rows * grid.cellHeightMm
  const heightPx = Math.round(widthPx * (gridHeightMm / gridWidthMm))
  const scale = widthPx / gridWidthMm
  const penPx = PEN_VISUAL_WIDTH * scale
  const dotRadiusPx = 0.35 * scale

  ctx.canvas.width = widthPx
  ctx.canvas.height = heightPx
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, widthPx, heightPx)

  const plotGrid: PixelGrid = {
    ...grid,
    id: 'preview',
    stroke: { type: 'solid' },
    x: 0,
    y: 0,
  }
  const primitives = expandPixelGrid(plotGrid)

  ctx.strokeStyle = '#1a1a1a'
  ctx.fillStyle = '#1a1a1a'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const prim of primitives) {
    switch (prim.type) {
      case 'circle':
        ctx.lineWidth = penPx
        ctx.beginPath()
        ctx.arc(prim.center.x * scale, prim.center.y * scale, prim.radius * scale, 0, Math.PI * 2)
        ctx.stroke()
        break
      case 'dot':
        ctx.beginPath()
        ctx.arc(prim.center.x * scale, prim.center.y * scale, dotRadiusPx, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'segment':
        ctx.lineWidth = penPx
        ctx.beginPath()
        ctx.moveTo(prim.a.x * scale, prim.a.y * scale)
        ctx.lineTo(prim.b.x * scale, prim.b.y * scale)
        ctx.stroke()
        break
      case 'path':
        ctx.lineWidth = penPx
        ctx.beginPath()
        prim.points.forEach((p, i) =>
          i === 0 ? ctx.moveTo(p.x * scale, p.y * scale) : ctx.lineTo(p.x * scale, p.y * scale),
        )
        ctx.stroke()
        break
      case 'rect':
        ctx.lineWidth = penPx
        ctx.strokeRect(
          prim.x * scale,
          prim.y * scale,
          prim.width * scale,
          prim.height * scale,
        )
        break
    }
  }

  return heightPx
}

export function processImageData(
  imageData: ImageData,
  options: PngImportOptions,
): Omit<PixelGrid, 'id' | 'stroke'> {
  const { cols, rows, ditherEnabled, levels, contrast, brightness, invert } = options
  const sampled = sampleCompositedLuminance(
    imageData.data,
    imageData.width,
    imageData.height,
    cols,
    rows,
  )
  const adjusted = applyToneAdjust(sampled, contrast, brightness)
  const ink = luminanceToInk(adjusted, invert)

  const cells =
    ditherEnabled ? ditherBayer(ink, cols, rows) : quantizeLevels(ink, levels)

  const cellWidthMm = options.widthMm / cols
  const cellHeightMm = options.heightMm / rows

  return {
    type: 'pixelGrid',
    x: options.originX,
    y: options.originY,
    cellWidthMm,
    cellHeightMm,
    cols,
    rows,
    cells: Array.from(cells),
    style: options.style,
    threshold: options.threshold,
  }
}

function toneFactor(tone: number): number {
  return Math.max(0, Math.min(1, tone / 255))
}

function cellCenter(grid: PixelGrid, col: number, row: number): Point {
  return {
    x: grid.x + (col + 0.5) * grid.cellWidthMm,
    y: grid.y + (row + 0.5) * grid.cellHeightMm,
  }
}

function cellSquareBounds(grid: PixelGrid, col: number, row: number, sideFraction: number) {
  const side = Math.min(grid.cellWidthMm, grid.cellHeightMm) * sideFraction
  const ox = (grid.cellWidthMm - side) / 2
  const oy = (grid.cellHeightMm - side) / 2
  return {
    x: grid.x + col * grid.cellWidthMm + ox,
    y: grid.y + row * grid.cellHeightMm + oy,
    size: side,
  }
}

function hashSeed(col: number, row: number, salt: number): number {
  let h = col * 374761393 + row * 668265263 + salt * 982451653
  h = (h ^ (h >>> 13)) * 1274126177
  return (h ^ (h >>> 16)) >>> 0
}

function pseudoRandom(seed: number): number {
  return (Math.sin(seed) * 43758.5453123) % 1
}

function sampleToneAt(grid: PixelGrid, x: number, y: number): number {
  const { cols, rows, cells, cellWidthMm, cellHeightMm } = grid
  const colF = (x - grid.x) / cellWidthMm - 0.5
  const rowF = (y - grid.y) / cellHeightMm - 0.5
  const col0 = Math.floor(colF)
  const row0 = Math.floor(rowF)
  const fx = colF - col0
  const fy = rowF - row0

  function at(c: number, r: number): number {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return 0
    return cells[r * cols + c] ?? 0
  }

  const v00 = at(col0, row0)
  const v10 = at(col0 + 1, row0)
  const v01 = at(col0, row0 + 1)
  const v11 = at(col0 + 1, row0 + 1)
  return v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy
}

function scribbleCell(
  grid: PixelGrid,
  col: number,
  row: number,
  tone: number,
  style: PixelArtStyle,
): PixelPlotPrimitive[] {
  const t = toneFactor(tone)
  const x0 = grid.x + col * grid.cellWidthMm
  const y0 = grid.y + row * grid.cellHeightMm
  const cw = grid.cellWidthMm
  const ch = grid.cellHeightMm
  const bleed = Math.min(cw, ch) * 0.15
  const density = 0.5 + style.minSize * 4
  const numStrokes = Math.max(1, Math.round(t * density * 5))

  const out: PixelPlotPrimitive[] = []
  for (let s = 0; s < numStrokes; s++) {
    const seed = hashSeed(col, row, s)
    let x = x0 + cw * (0.15 + pseudoRandom(seed) * 0.7)
    let y = y0 + ch * (0.15 + pseudoRandom(seed + 1) * 0.7)
    const segments = 5 + Math.floor(pseudoRandom(seed + 2) * 7)
    const stepLen = Math.min(cw, ch) * (0.12 + t * 0.28)

    for (let i = 0; i < segments; i++) {
      const angle = pseudoRandom(seed + 10 + i) * Math.PI * 2
      const nx = clamp(x + Math.cos(angle) * stepLen, x0 - bleed, x0 + cw + bleed)
      const ny = clamp(y + Math.sin(angle) * stepLen, y0 - bleed, y0 + ch + bleed)
      out.push({ type: 'segment', a: { x, y }, b: { x: nx, y: ny } })
      x = nx
      y = ny
    }
  }
  return out
}

function hatchSegments(
  x: number,
  y: number,
  size: number,
  spacing: number,
): PixelPlotPrimitive[] {
  const out: PixelPlotPrimitive[] = []
  if (spacing <= 0.15 || size <= 0.2) return out

  for (let hy = y + spacing / 2; hy < y + size; hy += spacing) {
    out.push({ type: 'segment', a: { x, y: hy }, b: { x: x + size, y: hy } })
  }
  for (let hx = x + spacing / 2; hx < x + size; hx += spacing) {
    out.push({ type: 'segment', a: { x: hx, y }, b: { x: hx, y: y + size } })
  }
  return out
}


export function hatchDirection(style: PixelArtStyle): HatchDirection {
  if (style.hatchAngle === 'horizontal' || style.hatchAngle === 'vertical') return style.hatchAngle
  if (style.hatchAngle === 'diagonal' || style.hatchAngles === 1) return 'horizontal'
  return 'cross'
}

const expandedGrids = new WeakMap<PixelGrid, PixelPlotPrimitive[]>()

/** Cached per grid object: the canvas asks for this on every render. */
export function expandPixelGrid(grid: PixelGrid): PixelPlotPrimitive[] {
  let primitives = expandedGrids.get(grid)
  if (!primitives) {
    primitives = turnPrimitives(buildPrimitives(grid), grid)
    expandedGrids.set(grid, primitives)
  }
  return primitives
}

/** Turns and mirrors the drawing around the middle of its grid. */
function turnPrimitives(primitives: PixelPlotPrimitive[], grid: PixelGrid): PixelPlotPrimitive[] {
  const deg = grid.turnedDeg ?? 0
  if (deg === 0 && !grid.isMirrored) return primitives
  const middle = {
    x: grid.x + (grid.cols * grid.cellWidthMm) / 2,
    y: grid.y + (grid.rows * grid.cellHeightMm) / 2,
  }
  const turn = (points: Point[]) => transformPoints(points, middle, deg, grid.isMirrored ? -1 : 1, 1)
  return primitives.map((prim) => {
    switch (prim.type) {
      case 'circle':
      case 'dot':
        return { ...prim, center: turn([prim.center])[0] }
      case 'segment': {
        const [a, b] = turn([prim.a, prim.b])
        return { type: 'segment', a, b }
      }
      case 'path':
        return { type: 'path', points: turn(prim.points) }
      case 'rect': {
        const { x, y, width, height } = prim
        const corners = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
        const turned = turn(corners)
        return { type: 'path', points: [...turned, turned[0]] }
      }
    }
  })
}

function buildPrimitives(grid: PixelGrid): PixelPlotPrimitive[] {
  const { cols, rows, cells, style, threshold = TONE_SKIP } = grid
  const out: PixelPlotPrimitive[] = []
  const cellMm = Math.min(grid.cellWidthMm, grid.cellHeightMm)
  const minR = style.minSize * cellMm
  const maxR = style.maxSize * cellMm

  if (style.kind === 'hatch' || style.kind === 'wave') {
    const area: ToneArea = {
      x: grid.x,
      y: grid.y,
      widthMm: cols * grid.cellWidthMm,
      heightMm: rows * grid.cellHeightMm,
      toneAt: (x, y) => sampleToneAt(grid, x, y),
    }
    if (style.kind === 'wave') {
      return waveLines(area, style.lineSpacingMm ?? DEFAULT_WAVE_SPACING_MM, threshold).map((points) => ({ type: 'path', points }))
    }
    return hatchLines(area, hatchDirection(style), threshold).map(([a, b]) => ({ type: 'segment', a, b }))
  }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const tone = cells[row * cols + col] ?? 0
      if (tone < threshold || tone < TONE_SKIP) continue

      const center = cellCenter(grid, col, row)
      const t = toneFactor(tone)

      switch (style.kind) {
        case 'dot':
          out.push({ type: 'dot', center })
          break
        case 'circle': {
          const radius = minR + (maxR - minR) * t
          if (radius > 0.08) out.push({ type: 'circle', center, radius })
          break
        }
        case 'square': {
          const sideFraction = style.minSize + (style.maxSize - style.minSize) * t
          const { x, y, size } = cellSquareBounds(grid, col, row, sideFraction)
          if (size > 0.1) out.push({ type: 'rect', x, y, width: size, height: size })
          break
        }
        case 'square-fill': {
          const { x, y, size } = cellSquareBounds(grid, col, row, 0.84)
          out.push({ type: 'rect', x, y, width: size, height: size })
          const maxSpacing = size * 0.85
          const minSpacing = Math.max(0.35, size * 0.2)
          const spacing = maxSpacing - (maxSpacing - minSpacing) * t
          out.push(...hatchSegments(x, y, size, spacing))
          break
        }
        case 'scribble':
          out.push(...scribbleCell(grid, col, row, tone, style))
          break
      }
    }
  }
  return out
}

const GRID_MIN = 8
export const GRID_MAX = 128
const DEFAULT_GRID_DENSITY = 48

/** Derive row count from column count while preserving image aspect ratio. */
export function computeGridFromDensity(
  densityCols: number,
  imageWidth: number,
  imageHeight: number,
): { cols: number; rows: number } {
  const cols = Math.max(GRID_MIN, Math.min(GRID_MAX, Math.round(densityCols)))
  if (!imageWidth || !imageHeight) {
    return { cols, rows: cols }
  }
  const rows = Math.max(
    GRID_MIN,
    Math.min(GRID_MAX, Math.round((cols * imageHeight) / imageWidth)),
  )
  return { cols, rows }
}

export function defaultImportOptions(
  imageWidth: number,
  imageHeight: number,
  paperWidthMm: number,
  paperHeightMm: number,
): PngImportOptions {
  const margin = 10
  const maxW = paperWidthMm - margin * 2
  const maxH = paperHeightMm - margin * 2
  const aspect = imageWidth > 0 && imageHeight > 0 ? imageWidth / imageHeight : 1

  let widthMm = maxW
  let heightMm = widthMm / aspect
  if (heightMm > maxH) {
    heightMm = maxH
    widthMm = heightMm * aspect
  }

  const { cols, rows } = computeGridFromDensity(DEFAULT_GRID_DENSITY, imageWidth, imageHeight)

  return {
    importStyle: 'lineArt',
    cols,
    rows,
    widthMm,
    heightMm,
    originX: margin + (maxW - widthMm) / 2,
    originY: margin + (maxH - heightMm) / 2,
    ditherEnabled: false,
    levels: 5,
    contrast: 2,
    brightness: 0,
    invert: false,
    threshold: TONE_SKIP,
    lineArt: normalizeLineArtSettings(),
    style: {
      kind: 'circle',
      minSize: 0.12,
      maxSize: 0.42,
    },
  }
}

export function capturePixelGridSource(
  imageData: ImageData,
  options: Pick<
    PngImportOptions,
    'ditherEnabled' | 'levels' | 'contrast' | 'brightness' | 'invert'
  >,
  name?: string,
): PixelGridSource {
  const canvas = document.createElement('canvas')
  canvas.width = imageData.width
  canvas.height = imageData.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create canvas context')
  ctx.putImageData(imageData, 0, 0)
  return {
    ...(name ? { name } : {}),
    imageDataUrl: canvas.toDataURL('image/png'),
    imageWidth: imageData.width,
    imageHeight: imageData.height,
    ditherEnabled: options.ditherEnabled,
    levels: options.levels,
    contrast: options.contrast,
    brightness: options.brightness,
    invert: options.invert,
  }
}

export async function loadImageDataFromSource(source: PixelGridSource): Promise<ImageData> {
  return loadImageDataFromUrl(source.imageDataUrl, source.imageWidth, source.imageHeight)
}

export function importOptionsFromLineArt(art: LineArt): PngImportOptions {
  const source = art.source
  const imageW = source?.imageWidth ?? Math.round(art.widthMm * 10)
  const imageH = source?.imageHeight ?? Math.round(art.heightMm * 10)
  const { cols, rows } = computeGridFromDensity(DEFAULT_GRID_DENSITY, imageW, imageH)
  return {
    importStyle: 'lineArt',
    cols,
    rows,
    widthMm: art.widthMm,
    heightMm: art.heightMm,
    originX: art.x,
    originY: art.y,
    ditherEnabled: false,
    levels: 5,
    contrast: source?.contrast ?? 1,
    brightness: source?.brightness ?? 0,
    invert: source?.invert ?? false,
    style: { kind: 'circle', minSize: 0.12, maxSize: 0.42 },
    lineArt: normalizeLineArtSettings(source?.settings),
    threshold: TONE_SKIP,
  }
}

export function importOptionsFromGrid(grid: PixelGrid): PngImportOptions {
  const widthMm = grid.cols * grid.cellWidthMm
  const heightMm = grid.rows * grid.cellHeightMm
  const { source, style } = grid
  const common = {
    cols: grid.cols,
    rows: grid.rows,
    widthMm,
    heightMm,
    originX: grid.x,
    originY: grid.y,
    ditherEnabled: source?.ditherEnabled ?? false,
    levels: source?.levels ?? 5,
    contrast: source?.contrast ?? 1,
    brightness: source?.brightness ?? 0,
    invert: source?.invert ?? false,
    style,
    threshold: grid.threshold ?? TONE_SKIP,
  }
  const { kind } = style
  if (kind !== 'wave' && kind !== 'hatch') return { ...common, importStyle: kind, lineArt: normalizeLineArtSettings() }
  // These used to be grids; they are line art now, so they can be masked and combined.
  const direction = hatchDirection(style)
  return {
    ...common,
    importStyle: 'lineArt',
    lineArt: normalizeLineArtSettings({
      method: 'flow',
      lines: false,
      tone: kind,
      toneSpacing: kind === 'wave' ? (style.lineSpacingMm ?? DEFAULT_WAVE_SPACING_MM) : hatchPitch(direction),
      toneDirection: direction,
      toneDetail: grid.cols,
    }),
  }
}

export async function loadImageDataFromUrl(
  imageDataUrl: string,
  width: number,
  height: number,
): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Could not create canvas context'))
        return
      }
      ctx.drawImage(img, 0, 0)
      resolve(ctx.getImageData(0, 0, width, height))
    }
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = imageDataUrl
  })
}
