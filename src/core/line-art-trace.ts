import type { LineArtProcessInput } from './line-art'
import { drawFace, faceOval, faceSize, faceSpots } from './line-art-faces'
import { dropSpecks, flowScore, joinGaps, ridgeLines, wideBlur, type FlowMaps, type FlowSettings } from './line-art-flow'
import { sampleLineArtMask } from './line-art-mask'
import { buildGrayscale, pathLengthMm, scaleImageDataToProc, simplifyRdp, smoothPath, thinEdges, traceEdgePaths } from './line-art-pixels'
import { borderLines, resizeField, snapToPhoto } from './photo-regions'
import { shadeStrokes } from './line-art-shading'
import { PEN_VISUAL_WIDTH, type LineArtSettings, type Point } from './scene-model'

/** Sizes in the settings are for an image this large, so they look the same at any size. */
const REFERENCE_PX = 480
const MAX_PX = 1300
/** Gaps up to this many mm between strokes that point at each other are closed. */
const JOIN_MM = 1.6
/** Faces up to this wide on paper (mm) get drawn features when that is left to us. */
export const SMALL_FACE_MM = 24

/** Distance between shading strokes, on average. */
const SHADE_MM = 2

/** Lines in a face shorter than this part of its width are specks. */
const FACE_SPECK = 0.06

type Rect = { x: number; y: number; w: number; h: number }

const inside = (p: Point, shape: Point[]) => {
  let isIn = false
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [a, b] = [shape[i], shape[j]]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn
  }
  return isIn
}

function cropField(field: Float32Array, width: number, r: Rect): Float32Array {
  const out = new Float32Array(r.w * r.h)
  for (let y = 0; y < r.h; y++) out.set(field.subarray((r.y + y) * width + r.x, (r.y + y) * width + r.x + r.w), y * r.w)
  return out
}

function around(points: Point[], margin: number, width: number, height: number): Rect {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)]
  const x = Math.max(0, Math.floor(Math.min(...xs) - margin))
  const y = Math.max(0, Math.floor(Math.min(...ys) - margin))
  return { x, y, w: Math.min(width, Math.ceil(Math.max(...xs) + margin)) - x, h: Math.min(height, Math.ceil(Math.max(...ys) + margin)) - y }
}

/** Whether the eyes sit on something darker than the cheeks. A half hidden face is often found in the wrong spot. */
function eyesFit(face: Point[], gray: Float32Array, width: number, height: number): boolean {
  const tone = (list: number[]) =>
    list.reduce((sum, i) => {
      const [x, y] = [Math.round(face[i].x), Math.round(face[i].y)]
      return sum + gray[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))]
    }, 0) / list.length
  const skin = tone([50, 280, 151])
  const depth = Math.min(tone([50, 101, 118, 117]) - tone([159, 158, 160, 468, 161, 157]), tone([280, 330, 347, 346]) - tone([386, 385, 387, 473, 388, 384]))
  return Math.abs(depth) > skin * 0.08
}

/**
 * Adds edges between colours that are equally bright, like red on green. Only where the tones
 * show no edge: the two are never on exactly the same pixel, and would be drawn twice.
 */
function addColourEdges(score: Float32Array, image: { data: Uint8ClampedArray; width: number; height: number }, tones: Float32Array, width: number, height: number, base: FlowSettings, skin: Float32Array | null) {
  const pixels = image.width * image.height
  const channels = [new Float32Array(pixels), new Float32Array(pixels)]
  for (let i = 0; i < pixels; i++) {
    const [r, g, b, a] = [image.data[i * 4], image.data[i * 4 + 1], image.data[i * 4 + 2], image.data[i * 4 + 3] / 255]
    channels[0][i] = 0.5 + ((r - g) * a) / 510
    channels[1][i] = 0.5 + ((b - (r + g) / 2) * a) / 510
  }
  // Most photos hardly have such edges; a quick look saves them the work.
  const step = Math.max(1, Math.round(Math.max(image.width, image.height) / 240))
  let [seen, looked] = [0, 0]
  for (let y = 0; y + step < image.height; y += step) {
    for (let x = 0; x + step < image.width; x += step) {
      const i = y * image.width + x
      looked++
      for (const j of [i + step, i + step * image.width]) {
        const colour = Math.max(Math.abs(channels[0][i] - channels[0][j]), Math.abs(channels[1][i] - channels[1][j]))
        if (colour > 0.08 && Math.abs(tones[i] - tones[j]) < 0.025) {
          seen++
          break
        }
      }
    }
  }
  if (seen < looked * 0.002) return
  const reach = Math.max(4, base.sigma * 4)
  const known = wideBlur(score.map((v) => (v > 0.7 ? 1 : 0)), width, height, reach)
  for (const channel of channels) {
    const field = resizeField({ width: image.width, height: image.height, values: channel }, width, height)
    // Photos keep colour coarser than brightness, so look less closely.
    const found = flowScore(field, width, height, { ...base, sigma: Math.max(base.sigma, 1.1 * base.scale), threshold: base.threshold * 1.3, even: 0, shadows: 1, highlights: 1 }, { calm: skin })
    for (let i = 0; i < score.length; i++) score[i] = Math.max(score[i], found[i] * Math.max(0, 1 - known[i] * reach * 1.5))
  }
}

/** Traces a photo into pen lines, in mm from its top left corner. */
export function traceFlow(image: ImageData, input: LineArtProcessInput & { settings: LineArtSettings }): Point[][] {
  const { widthMm, heightMm, settings } = input
  const wanted = Math.max(widthMm, heightMm) / (PEN_VISUAL_WIDTH / 2)
  const size = Math.max(REFERENCE_PX, Math.min(MAX_PX, wanted * Math.max(1, Math.min(1.5, 0.4 / settings.sigma))))
  const small = scaleImageDataToProc(image, Math.round(size))
  // Pictures with few pixels are enlarged first; tracing their pixels would give corners.
  const enlarge = Math.max(1, Math.min(5, size / Math.max(small.width, small.height)))
  const [width, height] = [Math.round(small.width * enlarge), Math.round(small.height * enlarge)]
  const scale = Math.max(1, Math.max(width, height) / REFERENCE_PX)
  const [sx, sy] = [widthMm / width, heightMm / height]
  const n = width * height

  const tones = buildGrayscale(small.data, small.width, small.height, 1, 0, input.invert, settings.gamma, settings.blackPoint, settings.whitePoint)
  const gray = enlarge > 1 ? wideBlur(resizeField({ ...small, values: tones }, width, height), width, height, enlarge * 0.45) : tones
  const people = input.people
  const part = (field: { width: number; height: number; values: Float32Array }) =>
    snapToPhoto(resizeField(field, width, height), gray, width, height, 4 * scale)
  const skin = people && settings.skin > 0 ? part(people.skin).map((v) => v * settings.skin) : null

  // What was painted: more or fewer lines here, and what was cut away.
  const mask = sampleLineArtMask(input.mask, width, height)
  const suppress = mask && input.suppressEnabled !== false ? mask.suppress : null
  const cut = mask?.cut
  const boost = mask && input.boostEnabled !== false && mask.boost.some((v) => v > 0.5) ? mask.boost : null

  const base: FlowSettings = {
    sigma: Math.max(0.6, settings.sigma * scale),
    k: settings.k,
    threshold: settings.threshold / Math.max(0.1, settings.edgeGain),
    calm: settings.calm,
    even: settings.even,
    shadows: settings.shadows,
    highlights: settings.highlights,
    scale,
  }
  const score = flowScore(gray, width, height, base, { calm: skin })
  addColourEdges(score, small, tones, width, height, base, skin)

  /** Looks at one part again with its own settings and blends the answer in. */
  const lookAgain = (r: Rect, weight: Float32Array, changed: Partial<FlowSettings>, maps: FlowMaps) => {
    if (r.w < 8 || r.h < 8) return
    const again = flowScore(cropField(gray, width, r), r.w, r.h, { ...base, ...changed }, maps)
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        const [i, j] = [(r.y + y) * width + r.x + x, y * r.w + x]
        const w = weight[j]
        if (w > 0) score[i] = score[i] * (1 - w) + again[j] * w
      }
    }
  }

  const faces = (people?.faces ?? []).map((face) => {
    const pixels = face.map((p) => ({ x: p.x * width, y: p.y * height }))
    const sizeMm = faceSize(face, widthMm, heightMm)
    const fits = eyesFit(pixels, gray, width, height)
    return { face, pixels, sizeMm, isDrawn: fits && (settings.faceFeatures === 'drawn' || (settings.faceFeatures === 'auto' && sizeMm < SMALL_FACE_MM)) }
  })
  for (const { face, pixels, sizeMm } of faces) {
    if (settings.faceDetail <= 0) continue
    const facePx = sizeMm / sx
    const r = around(pixels, facePx * 0.35, width, height)
    if (r.w < 8 || r.h < 8) continue
    const oval = faceOval(pixels.map((p) => ({ x: p.x - r.x, y: p.y - r.y })))
    const weight = new Float32Array(r.w * r.h)
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (inside({ x, y }, oval)) weight[y * r.w + x] = 1
    const spots = new Float32Array(r.w * r.h)
    for (const { at, reach } of faceSpots(face)) {
      const [cx, cy, d] = [at.x * width - r.x, at.y * height - r.y, reach * facePx]
      for (let y = Math.max(0, Math.floor(cy - d)); y <= Math.min(r.h - 1, cy + d); y++) {
        for (let x = Math.max(0, Math.floor(cx - d)); x <= Math.min(r.w - 1, cx + d); x++) {
          if (Math.hypot(x - cx, y - cy) < d) spots[y * r.w + x] = 1
        }
      }
    }
    const near = wideBlur(spots, r.w, r.h, facePx * 0.025)
    const eager = settings.faceDetail
    lookAgain(
      r,
      wideBlur(weight, r.w, r.h, facePx * 0.03),
      // A face needs lines that suit its own size, whatever the rest of the drawing uses.
      { sigma: Math.max(0.6, Math.min(base.sigma, 1.2 * scale, facePx / (90 + eager * 90))), threshold: Math.min(base.threshold, 0.012), calm: Math.min(settings.calm, 0.6) },
      {
        sensitivity: near.map((v) => (1 + eager * 0.4) * (1 - v) + v * (1.4 + eager * 3)),
        // Texture around the eyes and mouth is what we came for.
        calm: skin ? cropField(skin, width, r).map((v, i) => v * (1 - near[i] * 0.8)) : null,
      },
    )
  }

  if (boost) {
    const spots: Point[] = []
    for (let i = 0; i < n; i += 7) if (boost[i] > 0.02) spots.push({ x: i % width, y: Math.floor(i / width) })
    if (spots.length > 0) {
      // Not `Math.min(...xs)`: a large painted area is too many arguments.
      const corner = spots.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), y0: Math.min(a.y0, p.y), x1: Math.max(a.x1, p.x), y1: Math.max(a.y1, p.y) }), { x0: width, y0: height, x1: 0, y1: 0 })
      const r = around([{ x: corner.x0, y: corner.y0 }, { x: corner.x1, y: corner.y1 }], 20 * scale, width, height)
      const { detail = 125, sensitivity = 2 } = input.boost ?? {}
      const finer = 0.4 + 1.2 * (1 - Math.min(1, detail / 150))
      lookAgain(r, cropField(boost, width, r), { sigma: Math.max(0.6, base.sigma * finer), threshold: base.threshold / sensitivity }, { calm: skin ? cropField(skin, width, r).map((v) => v * 0.6) : null })
    }
  }

  if (suppress) {
    const strength = input.maskSuppressStrength ?? 1
    for (let i = 0; i < n; i++) if (suppress[i] > 0) score[i] = suppress[i] * strength > 0.95 ? 0 : score[i] * (1 - suppress[i] * strength)
  }
  if (cut) for (let i = 0; i < n; i++) if (cut[i] > 0.5) score[i] = 0

  // Outlines come from the recognised shapes, so they are whole even where the photo is vague.
  let borders: Uint8Array | null = null
  const wantsParts = settings.partLines && people
  if (wantsParts || (settings.outline && cut)) {
    const labels = new Uint8Array(n)
    if (wantsParts) {
      const [hair, bare, clothes] = [part(people.hair), part(people.skin), part(people.clothes)]
      for (let i = 0; i < n; i++) {
        const best = Math.max(hair[i], bare[i], clothes[i])
        labels[i] = best < 0.4 ? 1 : best === hair[i] ? 2 : best === bare[i] ? 3 : 4
      }
    } else labels.fill(1)
    if (cut) for (let i = 0; i < n; i++) if (cut[i] > 0.5) labels[i] = 0
    borders = borderLines(labels, width, height, (4 / sx) ** 2)
  }

  const paper = (p: Point) => ({ x: p.x * widthMm, y: p.y * heightMm })
  const drawn: Point[][] = []
  for (const { face, pixels, sizeMm, isDrawn } of faces) {
    if (!isDrawn) continue
    const facePx = sizeMm / sx
    const isCut = cut && cut[Math.min(height - 1, Math.max(0, Math.round(pixels[4].y))) * width + Math.min(width - 1, Math.max(0, Math.round(pixels[4].x)))] > 0.5
    if (isCut) continue
    // Painting "fewer lines" over a drawn face takes it out.
    if (suppress && suppress[Math.min(n - 1, Math.max(0, Math.round(pixels[4].y) * width + Math.round(pixels[4].x)))] > 0.5) continue
    // Clear the photo's crumbs from inside the face, but leave its edge to the photo.
    const oval = faceOval(pixels)
    const center = pixels[4]
    const inner = oval.map((p) => ({ x: center.x + (p.x - center.x) * 0.86, y: center.y + (p.y - center.y) * 0.9 }))
    const r = around(inner, 1, width, height)
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inside({ x, y }, inner)) score[y * width + x] = 0
    // Does the photo show the jaw by itself?
    const jaw = oval.slice(8, 29)
    const seen = jaw.filter((p) => {
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (score[Math.round(p.y + y * facePx * 0.02) * width + Math.round(p.x + x * facePx * 0.02)] > 0.8) return true
      return false
    }).length
    drawn.push(...drawFace(face, paper, sizeMm, !borders && seen < jaw.length * 0.5))
  }

  const ridges = ridgeLines(score, width, height)
  // The rim of the photo isn't a line in it.
  const rim = Math.ceil(Math.max(2, base.sigma * 0.9))
  for (let y = 0; y < height; y++) {
    const isRow = y < rim || y >= height - rim
    for (let x = 0; x < width; x++) if (isRow || x < rim || x >= width - rim) ridges[y * width + x] = 0
  }

  const traced = joinGaps(traceEdgePaths(thinEdges(ridges, width, height), width, height, 2), JOIN_MM / sx)
  // The short lines of a face matter however few the rest of the drawing has.
  const ovals = settings.faceDetail > 0 ? faces.map(({ pixels, sizeMm }) => ({ shape: faceOval(pixels), shortest: sizeMm * FACE_SPECK })) : []
  const shortestAt = (path: Point[], wanted: number) => {
    const middle = path[path.length >> 1]
    return ovals.reduce((least, { shape, shortest }) => (shortest < least && inside(middle, shape) ? shortest : least), wanted)
  }
  let kept = dropSpecks(traced, score, width, (path) => shortestAt(path, settings.cleanUp) / sx)
  if (borders) {
    // The photo's own line next to an outline would only double it; lines that lead there stay.
    const reach = Math.max(0.65 / sx, base.sigma * 0.8)
    const close = wideBlur(Float32Array.from(borders), width, height, reach)
    // What a straight line blurred that far has left at two reaches away.
    const isClose = (p: Point) => close[p.y * width + p.x] > 0.054 / reach
    kept = kept.flatMap((path) => {
      const near = path.filter(isClose).length
      if (near < path.length * 0.3 || near < 4) return [path]
      if (near > path.length * 0.75) return []
      // Partly along the outline: keep the parts that go elsewhere.
      const rest: Point[][] = [[]]
      for (const p of path) isClose(p) ? rest.push([]) : rest[rest.length - 1].push(p)
      return rest.filter((part) => part.length * sx > 2)
    })
  }
  const toPaper = (path: Point[], passes: number) => simplifyRdp(smoothPath(path, passes), settings.simplify / sx).map((p) => ({ x: p.x * sx, y: p.y * sy }))
  const paths = kept.flatMap((path) => {
    const line = toPaper(path, 3)
    return line.length > 1 && pathLengthMm(line) >= shortestAt(path, settings.minLineLength) ? [line] : []
  })
  if (borders) {
    const outlines = joinGaps(traceEdgePaths(thinEdges(borders, width, height), width, height, 2 / sx), JOIN_MM / sx)
    paths.push(...outlines.map((path) => toPaper(path, 12)).filter((path) => path.length > 1 && pathLengthMm(path) >= Math.max(2, settings.minLineLength)))
  }

  if (settings.shading > 0) {
    const skip = new Uint8Array(n)
    for (let i = 0; i < n; i++) if ((cut && cut[i] > 0.5) || (suppress && suppress[i] > 0.5)) skip[i] = 1
    // Small drawn faces have no room for strokes between their lines.
    for (const { pixels, isDrawn } of faces) {
      if (!isDrawn) continue
      const oval = faceOval(pixels)
      const r = around(oval, 1, width, height)
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inside({ x, y }, oval)) skip[y * width + x] = 1
    }
    const strokes = shadeStrokes(wideBlur(gray, width, height, 0.7 / sx), skip, width, height, settings.shading, SHADE_MM, sx)
    paths.push(...strokes.map((path) => path.map((p) => ({ x: p.x * sx, y: p.y * sy }))))
  }
  return [...paths, ...drawn.filter((path) => path.length > 1)]
}
