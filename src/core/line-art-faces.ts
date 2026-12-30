import { smooth } from './draw-shapes'
import type { PhotoFace } from './photo-parts'
import type { Point } from './scene-model'

/** Where things are among the 478 points the face model gives. */
const EYES = [
  { upper: [33, 246, 161, 160, 159, 158, 157, 173, 133], lower: [33, 7, 163, 144, 145, 153, 154, 155, 133], iris: [468, 469, 470, 471, 472] },
  { upper: [263, 466, 388, 387, 386, 385, 384, 398, 362], lower: [263, 249, 390, 373, 374, 380, 381, 382, 362], iris: [473, 474, 475, 476, 477] },
]
const BROWS = [
  { upper: [70, 63, 105, 66, 107], lower: [46, 53, 52, 65, 55] },
  { upper: [300, 293, 334, 296, 336], lower: [276, 283, 282, 295, 285] },
]
const OUTER_UPPER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291]
const OUTER_LOWER_LIP = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291]
const INNER_UPPER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
const INNER_LOWER_LIP = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]
const NOSE_BASE = [129, 64, 98, 97, 2, 326, 327, 294, 358]
const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234,
  127, 162, 21, 54, 103, 67, 109,
]
const JAW = OVAL.slice(8, 29)

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const between = (a: Point, b: Point, t = 0.5): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export function faceSize(face: PhotoFace, width: number, height: number): number {
  return Math.hypot((face[454].x - face[234].x) * width, (face[152].y - face[10].y) * height) / Math.SQRT2
}

export function faceOval(face: PhotoFace): Point[] {
  return OVAL.map((i) => face[i])
}

/** Spots that make a face recognisable, with how far around each one counts, in face sizes. */
export function faceSpots(face: PhotoFace): { at: Point; reach: number }[] {
  const all = (list: number[], reach: number) => list.map((i) => ({ at: face[i], reach }))
  return [
    ...EYES.flatMap((e) => [...all(e.upper, 0.06), ...all(e.lower, 0.05)]),
    ...BROWS.flatMap((b) => [...all(b.upper, 0.05), ...all(b.lower, 0.04)]),
    ...all(OUTER_UPPER_LIP, 0.06),
    ...all(OUTER_LOWER_LIP, 0.07),
    ...all(NOSE_BASE, 0.06),
  ]
}

/**
 * A face as a few pen lines, for faces so small that tracing leaves only crumbs. The points
 * come from the photo, so the look and the expression are still that person's.
 * `size` is how wide the face is on paper in mm: smaller faces get fewer lines.
 */
export function drawFace(face: PhotoFace, toPaper: (p: Point) => Point, size: number, hasJaw: boolean): Point[][] {
  const points = face.map(toPaper)
  const pick = (list: number[]) => list.map((i) => points[i])
  const paths: Point[][] = []
  const curve = (list: Point[]) => paths.push(smooth(list, 4))
  // Which half is nearer the camera: a head turned away hides the far side of the nose.
  const [left, right] = [distance(points[4], points[234]), distance(points[4], points[454])]
  const turn = (right - left) / (right + left)

  for (const [i, eye] of EYES.entries()) {
    const [upper, lower] = [pick(eye.upper), pick(eye.lower)]
    const wide = distance(upper[0], upper[8])
    if (wide < size * 0.07) continue
    const open = distance(upper[4], lower[4])
    curve(upper)
    if (open > 0.7) {
      if (size > 16) curve(lower.slice(1, 8))
      // The iris, cut off by the lids.
      const center = points[eye.iris[0]]
      const radius = Math.max(0.28, Math.min(distance(points[eye.iris[1]], points[eye.iris[3]]) / 2, wide * 0.24))
      const isOpen = (p: Point) => {
        const at = (line: Point[]) => {
          const k = Math.max(1, line.findIndex((q, n) => n > 0 && (q.x - p.x) * (line[n - 1].x - p.x) <= 0))
          const [a, b] = [line[k - 1], line[k]]
          return a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x || 1)
        }
        return p.y >= at(upper) - 0.05 && p.y <= at(lower) + 0.1
      }
      const rings = radius > 0.75 ? [radius, radius * 0.4] : [radius]
      for (const r of rings) {
        let part: Point[] = []
        for (let k = 0; k <= 24; k++) {
          const a = (k / 24) * Math.PI * 2 - Math.PI / 2
          const p = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r }
          if (isOpen(p)) part.push(p)
          else if (part.length > 1) paths.push(part)
          if (!isOpen(p)) part = []
        }
        if (part.length > 1) paths.push(part)
      }
    }
    // The fold above the eye.
    if (size > 24) curve(upper.slice(1, 8).map((p, k) => between(p, points[BROWS[i].lower[Math.min(4, Math.round(k * 0.7))]], 0.3)))
  }

  for (const brow of BROWS) {
    const [upper, lower] = [pick(brow.upper), pick(brow.lower)]
    if (distance(upper[0], upper[4]) < size * 0.08) continue
    const thick = distance(upper[2], lower[2])
    if (thick < 0.9) curve(upper.map((p, i) => between(p, lower[i])))
    else {
      // Out along the top and back along the bottom, as one stroke.
      curve([lower[0], between(upper[0], lower[0], 0.3), ...upper.slice(1), between(upper[4], lower[4], 0.6), ...lower.slice(1).reverse(), lower[0]])
      if (thick > 1.6) curve(upper.map((p, i) => between(p, lower[i])))
    }
  }

  const nose = pick(NOSE_BASE)
  curve(turn > 0.25 ? nose.slice(2) : turn < -0.25 ? nose.slice(0, 7) : size > 12 ? nose : nose.slice(1, 8))
  if (size > 12 && Math.abs(turn) > 0.08) {
    // The side of the bridge that is turned away.
    const side = turn > 0 ? [193, 122, 196, 236, 198] : [417, 351, 419, 456, 420]
    curve(pick(side).slice(0, size > 20 ? 5 : 4))
  }

  const [top, bottom] = [pick(INNER_UPPER_LIP), pick(INNER_LOWER_LIP)]
  const mouthOpen = distance(top[5], bottom[5])
  const corners = [points[61], points[291]]
  if (mouthOpen < 0.55) curve([corners[0], ...top.map((p, i) => between(p, bottom[i])).slice(1, 10), corners[1]])
  else {
    curve([corners[0], ...top.slice(1, 10), corners[1]])
    curve([corners[0], ...bottom.slice(1, 10), corners[1]])
  }
  if (size > 18) {
    curve(pick(OUTER_UPPER_LIP).slice(1, 10))
    curve(pick(OUTER_LOWER_LIP).slice(2, 9))
  } else curve(pick(OUTER_LOWER_LIP).slice(3, 8))
  if (hasJaw) curve(pick(JAW))
  return paths
}
