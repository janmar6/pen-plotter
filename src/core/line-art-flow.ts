import type { Point } from './scene-model'

/** Per-pixel fields that steer the line finder; all are optional multipliers. */
export type FlowMaps = {
  /** Above 1 finds fainter lines, below 1 fewer. */
  sensitivity?: Float32Array | null
  /** 1 = treat as skin: only lines that clearly stand out from the texture. */
  calm?: Float32Array | null
}

export type FlowSettings = {
  /** Line fineness in pixels of the image being traced. */
  sigma: number
  k: number
  /** How strong an edge must be; the strengths are 0–1 tones. */
  threshold: number
  /** 0–1: how much texture (skin, fabric, noise) is ignored. */
  calm: number
  /** 0–1: how far weak areas are lifted and strong ones held back. */
  even: number
  /** 0–2: how readily lines appear in the dark and the light parts; 1 = neutral. */
  shadows: number
  highlights: number
  /** Pixel size against the reference size. */
  scale: number
  /** Strength that grain reaches; measured when left out. */
  grain?: number
}

/** How far above the average response of grain its strongest accidental lines reach. */
const GRAIN_FACTOR = 1.8

/** The texture in the calmest fifth of the picture. */
function grainLevel(texture: Float32Array): number {
  const sample = texture.filter((_, i) => i % 37 === 0).sort()
  return sample.length > 0 ? sample[Math.floor(sample.length * 0.2)] : 0
}

/** Gaussian blur by three running averages, so a wide blur costs no more than a narrow one. */
export function wideBlur(src: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma < 0.3) return src.slice()
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1)
  const radius = Math.max(1, Math.round((ideal - 1) / 2))
  const size = radius * 2 + 1
  let from = src
  let to = new Float32Array(src.length)
  let spare = new Float32Array(src.length)
  const swap = () => {
    const used = from === src ? spare : from
    from = to
    to = used
    spare = used
  }
  const sums = new Float64Array(width)
  for (let n = 0; n < 3; n++) {
    for (let y = 0; y < height; y++) {
      const [first, last] = [y * width, y * width + width - 1]
      let sum = from[first] * (radius + 1)
      for (let i = 1; i <= radius; i++) sum += from[Math.min(last, first + i)]
      for (let i = first; i <= last; i++) {
        to[i] = sum / size
        const [ahead, behind] = [i + radius + 1, i - radius]
        sum += from[ahead > last ? last : ahead] - from[behind < first ? first : behind]
      }
    }
    swap()
    // Whole rows at a time: walking down columns would jump all over the memory.
    const bottom = (height - 1) * width
    for (let x = 0; x < width; x++) sums[x] = from[x] * (radius + 1)
    for (let i = 1; i <= radius; i++) {
      const row = Math.min(height - 1, i) * width
      for (let x = 0; x < width; x++) sums[x] += from[row + x]
    }
    for (let y = 0; y < height; y++) {
      const row = y * width
      const [ahead, behind] = [Math.min(bottom, row + (radius + 1) * width), Math.max(0, row - radius * width)]
      for (let x = 0; x < width; x++) {
        to[row + x] = sums[x] / size
        sums[x] += from[ahead + x] - from[behind + x]
      }
    }
    swap()
  }
  return from
}

function gaussian(src: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3))
  const kernel = new Float32Array(radius * 2 + 1)
  let total = 0
  for (let i = -radius; i <= radius; i++) total += kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < kernel.length; i++) kernel[i] /= total
  const [half, out] = [new Float32Array(src.length), new Float32Array(src.length)]
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let i = -radius; i <= radius; i++) sum += src[row + Math.max(0, Math.min(width - 1, x + i))] * kernel[i + radius]
      half[row + x] = sum
    }
  }
  for (let i = -radius; i <= radius; i++) {
    const weight = kernel[i + radius]
    for (let y = 0; y < height; y++) {
      const [row, from] = [y * width, Math.max(0, Math.min(height - 1, y + i)) * width]
      for (let x = 0; x < width; x++) out[row + x] += half[from + x] * weight
    }
  }
  return out
}

/** Which way the lines run at every pixel, and how sure that is (0–1). */
function lineDirections(gray: Float32Array, width: number, height: number, inner: number, outer: number) {
  const soft = gaussian(gray, width, height, inner)
  const [xx, yy, xy] = [new Float32Array(gray.length), new Float32Array(gray.length), new Float32Array(gray.length)]
  for (let y = 0; y < height; y++) {
    const [up, row, down] = [Math.max(0, y - 1) * width, y * width, Math.min(height - 1, y + 1) * width]
    for (let x = 0; x < width; x++) {
      const [l, r] = [Math.max(0, x - 1), Math.min(width - 1, x + 1)]
      const gx = soft[up + r] + 2 * soft[row + r] + soft[down + r] - soft[up + l] - 2 * soft[row + l] - soft[down + l]
      const gy = soft[down + l] + 2 * soft[down + x] + soft[down + r] - soft[up + l] - 2 * soft[up + x] - soft[up + r]
      xx[row + x] = gx * gx
      yy[row + x] = gy * gy
      xy[row + x] = gx * gy
    }
  }
  const [a, b, c] = [xx, yy, xy].map((field) => wideBlur(field, width, height, outer))
  const [tx, ty, sure] = [xx, yy, xy]
  for (let i = 0; i < gray.length; i++) {
    const spread = Math.hypot(a[i] - b[i], 2 * c[i])
    // Across the line is where the tone changes most; along it is a quarter turn further.
    const angle = 0.5 * Math.atan2(2 * c[i], a[i] - b[i]) + Math.PI / 2
    tx[i] = Math.cos(angle)
    ty[i] = Math.sin(angle)
    sure[i] = spread / (a[i] + b[i] + 1e-7)
  }
  return { tx, ty, sure }
}

/**
 * Finds lines by averaging the edge response along the direction the lines run in. A real
 * line gets the same answer all along and stays; skin, fabric and noise cancel out.
 * Gives the edge strength against what was needed at each pixel: 1 is just enough.
 */
export function flowScore(gray: Float32Array, width: number, height: number, s: FlowSettings, maps: FlowMaps = {}): Float32Array {
  const n = gray.length
  const { tx, ty, sure } = lineDirections(gray, width, height, Math.max(0.7, s.sigma * 0.8), Math.max(1.5, s.sigma * 2.2))
  const [narrow, wide] = [gaussian(gray, width, height, s.sigma), gaussian(gray, width, height, s.sigma * s.k)]
  const response = new Float32Array(n)
  for (let i = 0; i < n; i++) response[i] = wide[i] - narrow[i]

  // How lively the surroundings are, in tone and in line texture.
  const near = 26 * s.scale
  const mean = wideBlur(gray, width, height, near)
  const spread = wideBlur(gray.map((v) => v * v), width, height, near)
  const texture = wideBlur(response.map((v, i) => Math.abs(v) * (1.15 - sure[i])), width, height, 7 * s.scale)

  // What the calmest parts of the picture still show is grain; an edge has to beat that anywhere.
  const grain = s.grain ?? grainLevel(texture) * GRAIN_FACTOR

  // The edge strength that is needed at every pixel.
  const needed = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const contrast = Math.sqrt(Math.max(0, spread[i] - mean[i] * mean[i]))
    const gain = 1 + s.even * (Math.min(3.2, 0.2 / (contrast + 0.035)) - 1)
    const tone = mean[i] * 0.4 + narrow[i] * 0.6
    const dark = Math.max(0, 1 - tone / 0.5)
    const light = Math.max(0, tone / 0.5 - 1)
    const byTone = s.shadows ** (dark * 2) * s.highlights ** (light * 2)
    const calm = Math.max(s.calm, maps.calm ? maps.calm[i] : 0)
    const wanted = gain * Math.max(0.02, byTone) * (maps.sensitivity ? maps.sensitivity[i] : 1)
    needed[i] = s.threshold / Math.max(1e-3, wanted) + texture[i] * calm * 1.6 + grain
  }

  // Follow the line both ways from every promising pixel.
  const reach = Math.max(2, Math.round(s.sigma * 4.5))
  const weights = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-(i * i) / (2 * (reach / 2.2) ** 2)))
  const score = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (response[i] < needed[i] * 0.15) continue
    let [sum, total] = [response[i], 1]
    for (const side of [1, -1]) {
      let [x, y] = [i % width, (i / width) | 0]
      let [dx, dy] = [tx[i] * side, ty[i] * side]
      for (let step = 1; step <= reach; step++) {
        x += dx
        y += dy
        const [px, py] = [Math.round(x), Math.round(y)]
        if (px < 0 || py < 0 || px >= width || py >= height) break
        const j = py * width + px
        sum += response[j] * weights[step]
        total += weights[step]
        const flip = tx[j] * dx + ty[j] * dy < 0 ? -1 : 1
        dx = tx[j] * flip
        dy = ty[j] * flip
      }
    }
    score[i] = Math.max(0, sum / total) / needed[i]
  }
  return score
}

/** Crests of the score: strong ones, and weaker ones that carry a strong one on. */
export function ridgeLines(score: Float32Array, width: number, height: number): Uint8Array {
  const WEAK = 0.5
  const state = new Uint8Array(score.length)
  const queue: number[] = []
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const c = score[i]
      if (c < WEAK) continue
      const [dxx, dyy] = [score[i + 1] - 2 * c + score[i - 1], score[i + width] - 2 * c + score[i - width]]
      const dxy = (score[i + width + 1] - score[i + width - 1] - score[i - width + 1] + score[i - width - 1]) / 4
      const [middle, spread] = [(dxx + dyy) / 2, Math.hypot((dxx - dyy) / 2, dxy)]
      if (middle - spread >= -1e-6 || spread - middle < (middle + spread) * 0.5) continue
      const angle = 0.5 * Math.atan2(2 * dxy, dxx - dyy) + Math.PI / 2
      const [nx, ny] = [Math.cos(angle), Math.sin(angle)]
      const at = (sx: number, sy: number) => {
        const [x0, y0] = [Math.floor(sx), Math.floor(sy)]
        const [fx, fy, o] = [sx - x0, sy - y0, y0 * width + x0]
        const below = y0 + 1 < height ? width : 0
        const right = x0 + 1 < width ? 1 : 0
        return (score[o] * (1 - fx) + score[o + right] * fx) * (1 - fy) + (score[o + below] * (1 - fx) + score[o + below + right] * fx) * fy
      }
      if (c < at(x + nx, y + ny) || c < at(x - nx, y - ny)) continue
      state[i] = 1
      if (c >= 1) {
        state[i] = 2
        queue.push(i)
      }
    }
  }
  while (queue.length > 0) {
    const i = queue.pop()!
    for (const d of [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]) {
      if (state[i + d] !== 1) continue
      state[i + d] = 2
      queue.push(i + d)
    }
  }
  return state.map((v) => (v === 2 ? 1 : 0))
}

/**
 * Drops specks: a stroke has to earn its place by being long or by being strong.
 * `wanted` gives the length in pixels that a stroke of just enough strength needs.
 */
export function dropSpecks(paths: Point[][], score: Float32Array, width: number, wanted: (path: Point[]) => number): Point[][] {
  return paths.filter((path) => {
    let sum = 0
    for (const p of path) sum += Math.min(4, score[p.y * width + p.x])
    return sum >= wanted(path)
  })
}

/** Joins strokes whose ends point at each other across a small gap. Works in pixels. */
export function joinGaps(paths: Point[][], gap: number): Point[][] {
  if (gap <= 0 || paths.length < 2) return paths
  type End = { path: number; atStart: boolean; p: Point; dx: number; dy: number }
  const ends: End[] = []
  paths.forEach((path, i) => {
    const first = path[0]
    const last = path[path.length - 1]
    if (path.length < 3 || Math.hypot(first.x - last.x, first.y - last.y) < 1.5) return
    for (const atStart of [true, false]) {
      const p = atStart ? first : last
      const back = path[atStart ? Math.min(path.length - 1, 7) : Math.max(0, path.length - 8)]
      const length = Math.hypot(p.x - back.x, p.y - back.y) || 1
      ends.push({ path: i, atStart, p, dx: (p.x - back.x) / length, dy: (p.y - back.y) / length })
    }
  })
  const cells = new Map<string, number[]>()
  const cell = (v: number) => Math.floor(v / gap)
  ends.forEach((e, i) => {
    const key = `${cell(e.p.x)},${cell(e.p.y)}`
    cells.set(key, [...(cells.get(key) ?? []), i])
  })
  const pairs: { a: number; b: number; cost: number }[] = []
  ends.forEach((e, i) => {
    for (let cx = -1; cx <= 1; cx++) {
      for (let cy = -1; cy <= 1; cy++) {
        for (const j of cells.get(`${cell(e.p.x) + cx},${cell(e.p.y) + cy}`) ?? []) {
          const f = ends[j]
          if (j <= i || f.path === e.path) continue
          const [vx, vy] = [f.p.x - e.p.x, f.p.y - e.p.y]
          const d = Math.hypot(vx, vy)
          if (d > gap || e.dx * f.dx + e.dy * f.dy > -0.6) continue
          // Very close ends may be a little out of line; far ones may not.
          const [out, into] = d < 2 ? [1, 1] : [(vx * e.dx + vy * e.dy) / d, -(vx * f.dx + vy * f.dy) / d]
          if (Math.min(out, into) < 0.75) continue
          pairs.push({ a: i, b: j, cost: d * (3 - out - into) })
        }
      }
    }
  })
  pairs.sort((a, b) => a.cost - b.cost)
  const partner = new Int32Array(ends.length).fill(-1)
  for (const { a, b } of pairs) {
    if (partner[a] >= 0 || partner[b] >= 0) continue
    partner[a] = b
    partner[b] = a
  }
  const endAt = new Map(ends.map((e, i) => [`${e.path}${e.atStart ? 's' : 'e'}`, i]))
  const used = new Uint8Array(paths.length)
  const joined: Point[][] = []
  const walk = (start: number, fromStart: boolean) => {
    const out: Point[] = []
    let [path, forward] = [start, fromStart]
    while (!used[path]) {
      used[path] = 1
      out.push(...(forward ? paths[path] : [...paths[path]].reverse()))
      const end = endAt.get(`${path}${forward ? 'e' : 's'}`)
      const next = end === undefined ? -1 : partner[end]
      if (next < 0) break
      path = ends[next].path
      forward = ends[next].atStart
      // Back where it began: close the loop.
      if (used[path]) out.push(ends[next].p)
    }
    joined.push(out)
  }
  const isFree = (path: number, atStart: boolean) => {
    const end = endAt.get(`${path}${atStart ? 's' : 'e'}`)
    return end === undefined || partner[end] < 0
  }
  paths.forEach((_, i) => {
    if (!used[i] && isFree(i, true)) walk(i, true)
    else if (!used[i] && isFree(i, false)) walk(i, false)
  })
  paths.forEach((_, i) => !used[i] && walk(i, true))
  return joined
}
