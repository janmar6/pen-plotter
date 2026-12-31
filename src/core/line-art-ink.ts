import { wideBlur } from './line-art-flow'
import { smoothPath, thinEdges, traceEdgePaths } from './line-art-pixels'
import { PEN_VISUAL_WIDTH, type Point } from './scene-model'

/** Next to each other, pen lines this far apart (mm) look like solid ink. */
const FILL_MM = 0.31
const HALF_PEN = PEN_VISUAL_WIDTH / 2

/** Distance in pixels from every inked pixel to the nearest one without ink. */
export function inkDepth(ink: Uint8Array, width: number, height: number): Float32Array {
  const depth = Float32Array.from(ink, (v) => (v ? 1e6 : 0))
  const pass = (from: number, to: number, step: number) => {
    for (let y = from; y !== to; y += step) {
      for (let k = 0; k < width; k++) {
        const x = step > 0 ? k : width - 1 - k
        const i = y * width + x
        if (!depth[i]) continue
        const [hasRow, hasBefore, hasAfter] = [y - step >= 0 && y - step < height, x - step >= 0 && x - step < width, x + step >= 0 && x + step < width]
        const row = i - step * width
        // Beyond the rim counts as no ink.
        const side = hasBefore ? depth[i - step] : 0
        const above = hasRow ? depth[row] : 0
        const corner = hasRow && hasBefore ? depth[row - step] : 0
        const other = hasRow && hasAfter ? depth[row + step] : 0
        depth[i] = Math.min(depth[i], side + 1, above + 1, corner + Math.SQRT2, other + Math.SQRT2)
      }
    }
  }
  pass(0, height, 1)
  pass(height - 1, -1, -1)
  return depth
}

/** Closed lines where a field passes `level`, between the pixels. */
export function contours(field: Float32Array, width: number, height: number, level: number): Point[][] {
  const next = new Map<number, number>()
  // A point is named after the pixel left of or above it, and whether it lies across or down.
  const across = (x: number, y: number) => (y * width + x) * 2
  const down = (x: number, y: number) => (y * width + x) * 2 + 1
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x
      const [a, b, c, d] = [field[i] >= level, field[i + 1] >= level, field[i + width + 1] >= level, field[i + width] >= level]
      if (a === b && b === c && c === d) continue
      const [top, right, bottom, left] = [across(x, y), down(x + 1, y), across(x, y + 1), down(x, y)]
      // With the ink always on the same side, every line leads on to the next.
      const sides: [boolean, boolean, number][] = [[a, b, top], [b, c, right], [c, d, bottom], [d, a, left]]
      const outs = sides.filter(([p, q]) => p && !q).map((s) => s[2])
      const ins = sides.filter(([p, q]) => !p && q).map((s) => s[2])
      if (outs.length === 1) next.set(outs[0], ins[0])
      else for (const out of outs) next.set(out, sides[(sides.findIndex((s) => s[2] === out) + 3) % 4][2])
    }
  }
  const at = (name: number): Point => {
    const i = name >> 1
    const j = name % 2 ? i + width : i + 1
    const t = (level - field[i]) / (field[j] - field[i] || 1)
    const [x, y] = [i % width, Math.floor(i / width)]
    return name % 2 ? { x, y: y + t } : { x: x + t, y }
  }
  const lines: Point[][] = []
  for (const start of [...next.keys()]) {
    const line: Point[] = []
    for (let k: number | undefined = start; k !== undefined && next.has(k); ) {
      line.push(at(k))
      const following: number = next.get(k)!
      next.delete(k)
      k = following
    }
    if (line.length > 2) lines.push([...line, line[0]])
  }
  return lines
}

/** Leaves out patches of ink smaller than `least` pixels. */
export function dropDots(ink: Uint8Array, width: number, height: number, least: number) {
  const seen = new Uint8Array(ink.length)
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue
    const patch = [start]
    seen[start] = 1
    for (let k = 0; k < patch.length; k++) {
      const [x, y] = [patch[k] % width, Math.floor(patch[k] / width)]
      for (const [px, py] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const j = py * width + px
        if (px < 0 || py < 0 || px >= width || py >= height || !ink[j] || seen[j]) continue
        seen[j] = 1
        patch.push(j)
      }
    }
    if (patch.length < least) for (const i of patch) ink[i] = 0
  }
}

/**
 * Inks dark shapes with a pen: lines around and around inside wide ones, a single line along
 * thin ones. Takes and gives pixels; `mm` is the size of one.
 */
export function inkLines(ink: Uint8Array, width: number, height: number, mm: number): Point[][] {
  const depth = inkDepth(ink, width, height)
  const soft = wideBlur(depth, width, height, 0.06 / mm)
  const lines: Point[][] = []
  const deepest = depth.reduce((a, b) => Math.max(a, b), 0)
  for (let d = HALF_PEN / mm; d < deepest; d += FILL_MM / mm) {
    lines.push(...contours(soft, width, height, d).map((line) => smoothPath(line, 2)))
  }
  // Where the pen doesn't fit inside.
  const wide = Uint8Array.from(soft, (v) => (v >= HALF_PEN / mm ? 0 : 1))
  const away = inkDepth(wide, width, height)
  const middle = thinEdges(ink.slice(), width, height)
  for (let i = 0; i < middle.length; i++) if (away[i] * mm < HALF_PEN * 0.9 || !wide[i]) middle[i] = 0
  lines.push(...traceEdgePaths(middle, width, height, 2).filter((line) => line.length * mm > 0.45).map((line) => smoothPath(line, 3)))
  // The heart of a shape, if the innermost line leaves it open.
  const open = new Uint8Array(ink.length).fill(1)
  for (const line of lines) {
    for (let k = 1; k < line.length; k++) {
      const steps = Math.ceil(Math.hypot(line[k].x - line[k - 1].x, line[k].y - line[k - 1].y) * 2) || 1
      for (let t = 0; t <= steps; t++) {
        const [x, y] = [line[k - 1].x + ((line[k].x - line[k - 1].x) * t) / steps, line[k - 1].y + ((line[k].y - line[k - 1].y) * t) / steps]
        open[Math.max(0, Math.min(height - 1, Math.round(y))) * width + Math.max(0, Math.min(width - 1, Math.round(x)))] = 0
      }
    }
  }
  const gap = inkDepth(open, width, height)
  const heart = thinEdges(Uint8Array.from(gap, (v, i) => (depth[i] * mm > HALF_PEN && v * mm > HALF_PEN * 0.85 ? 1 : 0)), width, height)
  for (const line of traceEdgePaths(heart, width, height, 0)) {
    const end = line[line.length - 1]
    // A single spot still needs a stroke to be drawn.
    lines.push(line.length * mm > 0.3 ? smoothPath(line, 3) : [line[0], { x: end.x + 0.15 / mm, y: end.y }])
  }
  return lines
}

export type FaceTone = {
  /** Brightness 0–1, over the face and a little around it. */
  gray: Float32Array
  width: number
  height: number
  /** Size of a pixel on paper. */
  mm: number
  /** Width of the face in pixels. */
  facePx: number
  /** The face itself, 0–1. */
  oval: Float32Array
  /** Which feature a pixel belongs to: 0 for none, else its place in `cutoffs` plus one. */
  part: Uint8Array
  /** From skin (0) to the darkest spot of a feature (1): where its ink starts. */
  cutoffs: number[]
}

/**
 * What an artist would ink in a face: the darkest part of every feature. The shapes are the
 * photo's own, so the lids, the brows and the mouth stay this person's.
 */
export function faceInk({ gray, width, height, mm, facePx, oval, part, cutoffs }: FaceTone, detail: number): Uint8Array {
  const tones: number[] = []
  for (let i = 0; i < gray.length; i += 5) if (oval[i] > 0.5) tones.push(gray[i])
  tones.sort((a, b) => a - b)
  const [dark, light] = [tones[Math.floor(tones.length * 0.03)] ?? 0, tones[Math.floor(tones.length * 0.9)] ?? 1]
  const range = Math.max(0.1, light - dark)
  // The pen can't follow anything finer than about half its width.
  const fine = wideBlur(gray, width, height, Math.max(0.08 / mm, facePx * 0.004))
  // Only bare skin counts: next to a fringe or a big brow the average would be dark already.
  const isSkin = Float32Array.from(part, (v, i) => (v === 0 && oval[i] > 0.5 && gray[i] > dark + range * 0.25 ? 1 : 1e-4))
  const reach = facePx * 0.06
  const [skin, share] = [wideBlur(gray.map((v, i) => v * isSkin[i]), width, height, reach), wideBlur(isSkin, width, height, reach)]
  const darker = fine.map((v, i) => skin[i] / share[i] - v)
  const seen: number[][] = cutoffs.map(() => [])
  for (let i = 0; i < part.length; i++) if (part[i]) seen[part[i] - 1].push(darker[i])
  const darkest = seen.map((values) => values.sort((a, b) => a - b)[Math.floor(values.length * 0.96)] ?? 0)
  // Nothing there: a light brow, or lips the colour of the skin.
  const from = darkest.map((d, k) => (d < range * 0.1 ? Infinity : d * Math.min(0.9, cutoffs[k] * (1.25 - detail * 0.5))))
  const inkOf = () => Uint8Array.from(part, (v, i) => (v && oval[i] > 0.5 && darker[i] > from[v - 1] ? 1 : 0))
  let ink = inkOf()
  // Among single lines, a filled brow or eye looks far too black. So the smaller the face and
  // the paler the feature, the thinner its ink.
  const sizeMm = facePx * mm
  const allowed = 0.02 + 0.03 * Math.max(0, Math.min(1, (sizeMm - 20) / 25))
  const widest = darkest.map((d) => Math.max(PEN_VISUAL_WIDTH * 1.1, sizeMm * allowed * Math.min(1, d / range / 0.5)))
  for (let round = 0; round < 8; round++) {
    const depth = inkDepth(ink, width, height)
    const [sums, counts] = [new Float64Array(cutoffs.length), new Float64Array(cutoffs.length)]
    for (let i = 0; i < ink.length; i++) {
      if (!ink[i]) continue
      sums[part[i] - 1] += depth[i]
      counts[part[i] - 1]++
    }
    // Across a stripe, the distance to its rim averages a quarter of its width.
    const heavy = widest.map((most, k) => counts[k] > 0 && ((sums[k] / counts[k]) * 4 - 1) * mm > most)
    if (!heavy.includes(true)) break
    if (round === 7) {
      const thin = thinEdges(ink, width, height)
      ink = ink.map((v, i) => (v && heavy[part[i] - 1] ? thin[i] : v))
      // One pixel wide, so the size of the patch says nothing any more.
      return ink
    }
    heavy.forEach((isHeavy, k) => {
      if (isHeavy) from[k] = Math.min(darkest[k] * 0.92, from[k] + darkest[k] * 0.07)
    })
    ink = inkOf()
  }
  dropDots(ink, width, height, Math.max(0.1, (facePx * mm) ** 2 * 0.00016) / mm ** 2)
  return ink
}
