import type { LineArtProcessInput } from './line-art'
import { eyesAndMouth, faceOval, faceSize, faceSpots, inkSpots, insideMouth } from './line-art-faces'
import { dropSpecks, flowScore, joinGaps, ridgeLines, wideBlur, type FlowMaps, type FlowSettings } from './line-art-flow'
import { sampleLineArtMask } from './line-art-mask'
import { buildGrayscale, pathLengthMm, scaleImageDataToProc, simplifyRdp, smoothPath, thinEdges, traceEdgePaths } from './line-art-pixels'
import { borderLines, resizeField, snapToPhoto } from './photo-regions'
import { faceInk, inkLines } from './line-art-ink'
import { shadeStrokes } from './line-art-shading'
import { toneLines } from './line-art-tone'
import { PEN_VISUAL_WIDTH, type LineArtSettings, type Point } from './scene-model'

/** Sizes in the settings are for an image this large, so they look the same at any size. */
const REFERENCE_PX = 480
const MAX_PX = 1300
/** Gaps up to this many mm between strokes that point at each other are closed. */
const JOIN_MM = 1.6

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
  // Dark glasses: everything around the eyes is dark too, not only the eyes themselves.
  const around = tone([223, 443, 230, 450, 119, 348])
  return Math.abs(depth) > skin * 0.08 && around > skin * 0.55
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

/**
 * The tones of a face against its own light and dark, so shading shows its form whatever the
 * colour of the skin or the light. Takes the face out of `soft`, by making it white there.
 */
function shadeByFace(soft: Float32Array, oval: Point[], hair: Float32Array | null, width: number, height: number, facePx: number) {
  const rect = around(oval, 1, width, height)
  const inFace = new Uint8Array(rect.w * rect.h)
  const tone = cropField(soft, width, rect)
  const seen: number[] = []
  for (let i = 0; i < tone.length; i++) {
    if (!inside({ x: rect.x + (i % rect.w), y: rect.y + Math.floor(i / rect.w) }, oval)) continue
    // A fringe is shaded like the rest of the hair.
    if (hair && hair[(rect.y + Math.floor(i / rect.w)) * width + rect.x + (i % rect.w)] > 0.4) continue
    inFace[i] = 1
    if (i % 5 === 0) seen.push(tone[i])
    soft[(rect.y + Math.floor(i / rect.w)) * width + rect.x + (i % rect.w)] = 1
  }
  seen.sort((a, b) => a - b)
  const [dark, light] = [seen[Math.floor(seen.length * 0.04)] ?? 0, seen[Math.floor(seen.length * 0.93)] ?? 1]
  const range = Math.max(0.12, light - dark)
  const form = wideBlur(tone, rect.w, rect.h, facePx * 0.012)
  return { rect, inFace, tone: form.map((v) => 0.08 + 0.92 * Math.max(0, Math.min(1, (v - dark) / range)) ** 1.25) }
}

/** Marks the pixels inside a shape. */
function fillShape(area: Uint8Array, shape: Point[], width: number, height: number) {
  const box = around(shape, 1, width, height)
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) if (inside({ x, y }, shape)) area[y * width + x] = 1
}

/** Distance from a spot to the line between two points. */
function nearSide(x: number, y: number, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a.x - dx * t, y - a.y - dy * t)
}

/** Pixels of a face are this large on paper, between a fine and a coarse end. */
const INK_MM = [0.06, 0.14]

/** One part of the photo in shades of gray, straight from its own pixels. */
function closeUp(image: ImageData, r: Rect, width: number, height: number, input: LineArtProcessInput): Float32Array {
  const data = new Uint8ClampedArray(r.w * r.h * 4)
  for (let y = 0; y < r.h; y++) data.set(image.data.subarray(((r.y + y) * image.width + r.x) * 4, ((r.y + y) * image.width + r.x + r.w) * 4), y * r.w * 4)
  const small = scaleImageDataToProc({ data, width: r.w, height: r.h } as ImageData, Math.max(width, height))
  const { gamma, blackPoint, whitePoint } = input.settings
  const values = buildGrayscale(small.data, small.width, small.height, 1, 0, input.invert, gamma, blackPoint, whitePoint)
  const gray = small.width === width && small.height === height ? values : resizeField({ ...small, values }, width, height)
  return wideBlur(gray, width, height, (width / small.width) * 0.45)
}

/** The dark shapes of one face, in mm. `isFree` tells where drawing is allowed. */
function inkFace(image: ImageData, input: LineArtProcessInput, face: Point[], sizeMm: number, hasEyes: boolean, isFree: (p: Point) => boolean) {
  const { widthMm, heightMm, settings } = input
  const r = around(face.map((p) => ({ x: p.x * image.width, y: p.y * image.height })), (sizeMm / widthMm) * image.width * 0.1, image.width, image.height)
  if (r.w < 8 || r.h < 8) return null
  const mm = Math.max(INK_MM[0], Math.min(INK_MM[1], sizeMm / 420))
  const [width, height] = [Math.round(((r.w / image.width) * widthMm) / mm), Math.round(((r.h / image.height) * heightMm) / mm)]
  const toPatch = (p: Point) => ({ x: ((p.x * image.width - r.x) / r.w) * width, y: ((p.y * image.height - r.y) / r.h) * height })
  const facePx = sizeMm / mm
  const outline = faceOval(face).map(toPatch)
  const [oval, part] = [new Float32Array(width * height), new Uint8Array(width * height)]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (inside({ x, y }, outline)) oval[y * width + x] = 1
  const features = inkSpots(face, hasEyes)
  for (const [n, { shape, reach }] of features.entries()) {
    const points = shape.map(toPatch)
    const box = around(points, reach * facePx + 1, width, height)
    const d = Math.ceil(reach * facePx)
    // As wide as the shape and a bit around it.
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        const i = y * width + x
        if (inside({ x, y }, points) || points.some((p, k) => nearSide(x, y, p, points[(k + 1) % points.length]) < d)) {
          // Where two meet, a pixel belongs to the one it lies in.
          if (!part[i] || inside({ x, y }, points)) part[i] = n + 1
        }
      }
    }
  }
  const ink = faceInk({ gray: closeUp(image, r, width, height, input), width, height, mm, facePx, oval, part, cutoffs: features.map((f) => f.cutoff) }, settings.faceDetail)
  const toPhoto = (p: Point) => ({ x: (r.x + ((p.x + 0.5) / width) * r.w) / image.width, y: (r.y + ((p.y + 0.5) / height) * r.h) / image.height })
  for (let i = 0; i < ink.length; i++) if (ink[i] && !isFree(toPhoto({ x: i % width, y: Math.floor(i / width) }))) ink[i] = 0
  const lines = inkLines(ink, width, height, mm).map((line) => simplifyRdp(line, 0.05 / mm).map(toPhoto).map((p) => ({ x: p.x * widthMm, y: p.y * heightMm })))
  const covered: Point[] = []
  for (let i = 0; i < ink.length; i++) if (ink[i]) covered.push(toPhoto({ x: i % width, y: Math.floor(i / width) }))
  return { lines, covered }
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
  const score = settings.lines ? flowScore(gray, width, height, base, { calm: skin }) : new Float32Array(n)
  if (settings.lines) addColourEdges(score, small, tones, width, height, base, skin)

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
    return { face, pixels, sizeMm, fits }
  })
  for (const { face, pixels, sizeMm } of faces) {
    if (settings.faceDetail <= 0 || !settings.lines) continue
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
    // The upper half of the slider brings out faint folds, cheekbones and wrinkles.
    const faint = 1 + eager * 0.4 + Math.max(0, eager - 0.5) * 4
    lookAgain(
      r,
      wideBlur(weight, r.w, r.h, facePx * 0.03),
      // A face needs lines that suit its own size, whatever the rest of the drawing uses.
      { sigma: Math.max(0.6, Math.min(base.sigma, 1.2 * scale, facePx / (90 + eager * 90))), threshold: Math.min(base.threshold, 0.012), calm: Math.min(settings.calm, 0.6) * Math.min(1, 1.6 - eager) },
      {
        sensitivity: near.map((v) => faint * (1 - v) + v * Math.max(faint, 1.4 + eager * 3)),
        // Texture around the eyes and mouth is what we came for.
        calm: skin ? cropField(skin, width, r).map((v, i) => v * (1 - near[i] * 0.8) * Math.min(1, 1.7 - eager * 1.2)) : null,
      },
    )
  }

  if (boost && settings.lines) {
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

  const inked: Point[][] = []
  /** Eyes and mouths: shading would make them muddy. */
  const clear = new Uint8Array(n)
  const hair = people ? resizeField(people.hair, width, height) : null
  const inkedArea = new Float32Array(n)
  for (const { face, pixels, sizeMm, fits } of faces) {
    if (!settings.lines || settings.faceDetail <= 0) continue
    const found = inkFace(image, input, face, sizeMm, fits, (p) => {
      const i = Math.min(height - 1, Math.floor(p.y * height)) * width + Math.min(width - 1, Math.floor(p.x * width))
      // A fringe over a brow isn't part of it.
      return !(cut && cut[i] > 0.5) && !(suppress && suppress[i] > 0.5) && !(hair && hair[i] > 0.45)
    })
    if (!found) continue
    inked.push(...found.lines)
    if (fits) for (const shape of eyesAndMouth(pixels)) fillShape(clear, shape, width, height)
    const teeth = new Uint8Array(n)
    fillShape(teeth, insideMouth(pixels), width, height)
    for (let i = 0; i < n; i++) if (teeth[i]) score[i] = 0
    for (const p of found.covered) inkedArea[Math.min(height - 1, Math.floor(p.y * height)) * width + Math.min(width - 1, Math.floor(p.x * width))] = 1
  }
  if (inkedArea.some((v) => v > 0)) {
    // Right beside ink the photo's own lines would only double its rim.
    const close = wideBlur(inkedArea, width, height, 0.3 / sx)
    for (let i = 0; i < n; i++) if (close[i] > 0.12) score[i] = 0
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
  const ovals = settings.faceDetail > 0 ? faces.map(({ pixels, sizeMm }) => ({ shape: faceOval(pixels), shortest: sizeMm * FACE_SPECK * (1.5 - settings.faceDetail) })) : []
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
    // A white rim keeps the features readable.
    const beside = wideBlur(inkedArea, width, height, 0.35 / sx)
    for (let i = 0; i < n; i++) if (beside[i] > 0.1 || clear[i]) skip[i] = 1
    const soft = wideBlur(gray, width, height, 0.7 / sx)
    const faceTones = faces.map(({ pixels, sizeMm }) => ({ sizeMm, ...shadeByFace(soft, faceOval(pixels), hair, width, height, sizeMm / sx) }))
    const strokes = shadeStrokes(soft, skip, width, height, settings.shading, SHADE_MM, sx)
    // Strokes that suit the whole picture are too coarse for a small face, so faces get their own.
    for (const { rect: r, inFace, tone, sizeMm } of faceTones) {
      const none = Uint8Array.from(inFace, (v, i) => (v ? skip[(r.y + Math.floor(i / r.w)) * width + r.x + (i % r.w)] : 1))
      strokes.push(...shadeStrokes(tone, none, r.w, r.h, settings.shading, Math.min(SHADE_MM, sizeMm * 0.045), sx, true).map((path) => path.map((p) => ({ x: p.x + r.x, y: p.y + r.y }))))
    }
    paths.push(...strokes.map((path) => path.map((p) => ({ x: p.x * sx, y: p.y * sy }))))
  }
  if (settings.tone !== 'none') {
    paths.push(...toneLines(image, input, { width, height, suppress, boost, cut: cut ?? null, clear }))
  }
  return [...paths, ...inked.filter((path) => path.length > 1)]
}
