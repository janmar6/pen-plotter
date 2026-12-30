import { wideBlur } from './line-art-flow'

type Field = { width: number; height: number; values: Float32Array }

/** The same field at another size, smoothly in between. */
export function resizeField(from: Field, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(from.height - 1, ((y + 0.5) / height) * from.height - 0.5))
    const y0 = Math.floor(fy)
    const [row, next, ty] = [y0 * from.width, Math.min(from.height - 1, y0 + 1) * from.width, fy - y0]
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(from.width - 1, ((x + 0.5) / width) * from.width - 0.5))
      const x0 = Math.floor(fx)
      const [x1, tx] = [Math.min(from.width - 1, x0 + 1), fx - x0]
      const v = from.values
      out[y * width + x] = (v[row + x0] * (1 - tx) + v[row + x1] * tx) * (1 - ty) + (v[next + x0] * (1 - tx) + v[next + x1] * tx) * ty
    }
  }
  return out
}

/**
 * Pulls the blurry edge of a mask onto the real edge in the photo next to it (a guided
 * filter): inside a small neighbourhood the mask becomes whatever the tones best explain.
 */
export function snapToPhoto(mask: Float32Array, gray: Float32Array, width: number, height: number, reach: number): Float32Array {
  const blur = (f: Float32Array) => wideBlur(f, width, height, reach)
  const [meanGray, meanMask] = [blur(gray), blur(mask)]
  const both = blur(gray.map((v, i) => v * mask[i]))
  const square = blur(gray.map((v) => v * v))
  const slope = new Float32Array(gray.length)
  const base = new Float32Array(gray.length)
  for (let i = 0; i < gray.length; i++) {
    slope[i] = (both[i] - meanGray[i] * meanMask[i]) / (square[i] - meanGray[i] ** 2 + 0.0015)
    base[i] = meanMask[i] - slope[i] * meanGray[i]
  }
  const [a, b] = [blur(slope), blur(base)]
  return gray.map((v, i) => Math.max(0, Math.min(1, a[i] * v + b[i])))
}

/** Lines between areas with different labels, one pixel wide. Bits smaller than `minPixels` are ignored. */
export function borderLines(labels: Uint8Array, width: number, height: number, minPixels: number): Uint8Array {
  const clean = labels.slice()
  const seen = new Uint8Array(labels.length)
  for (let start = 0; start < labels.length; start++) {
    if (seen[start]) continue
    const area = [start]
    seen[start] = 1
    let around = -1
    for (let k = 0; k < area.length; k++) {
      const i = area[k]
      const x = i % width
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= labels.length) continue
        if (labels[j] !== labels[start]) around = clean[j]
        else if (!seen[j]) {
          seen[j] = 1
          area.push(j)
        }
      }
    }
    if (area.length < minPixels && around >= 0) for (const i of area) clean[i] = around
  }
  const out = new Uint8Array(labels.length)
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x
      if (clean[i] !== clean[i + 1] || clean[i] !== clean[i + width]) out[i] = 1
    }
  }
  return out
}

/**
 * Turns a found shape into what to cut away, 0–1: sharp along the photo's own edges, without
 * loose crumbs of background or pinholes in the subject.
 */
export function cutAround(keep: Field, gray: Float32Array, width: number, height: number): Float32Array {
  const scale = Math.max(width, height) / 512
  const soft = snapToPhoto(resizeField(keep, width, height), gray, width, height, 3.5 * scale)
  const labels = Uint8Array.from(soft, (v) => (v > 0.5 ? 1 : 0))
  const seen = new Uint8Array(labels.length)
  const areas: number[][] = []
  for (let start = 0; start < labels.length; start++) {
    if (seen[start]) continue
    const area = [start]
    seen[start] = 1
    for (let k = 0; k < area.length; k++) {
      const i = area[k]
      const x = i % width
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= labels.length || seen[j] || labels[j] !== labels[start]) continue
        seen[j] = 1
        area.push(j)
      }
    }
    areas.push(area)
  }
  const largest = Math.max(0, ...areas.filter((a) => labels[a[0]]).map((a) => a.length))
  for (const area of areas) {
    const isKept = labels[area[0]] === 1
    if (area.length < (isKept ? largest * 0.06 : largest * 0.004)) for (const i of area) labels[i] = isKept ? 0 : 1
  }
  const smooth = wideBlur(Float32Array.from(labels), width, height, 1.1 * scale)
  return smooth.map((v) => Math.max(0, Math.min(1, 0.5 - (v - 0.5) * 2)))
}
