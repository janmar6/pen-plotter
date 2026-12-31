import type { PhotoFace } from './photo-parts'
import type { Point } from './scene-model'

/** Where things are among the 478 points the face model gives. */
const EYES = [
  { upper: [33, 246, 161, 160, 159, 158, 157, 173, 133], lower: [33, 7, 163, 144, 145, 153, 154, 155, 133] },
  { upper: [263, 466, 388, 387, 386, 385, 384, 398, 362], lower: [263, 249, 390, 373, 374, 380, 381, 382, 362] },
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
const NOSTRILS = [[59, 218, 79, 239], [289, 438, 309, 459]]
const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234,
  127, 162, 21, 54, 103, 67, 109,
]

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

const ring = (face: Point[], upper: number[], lower: number[]) => [...upper, ...[...lower].reverse()].map((i) => face[i])

/**
 * Features to ink, how dark a spot in them has to be (0 is skin, 1 their darkest), and how far
 * around them to look in face sizes. Dark glasses
 * hide the eyes; there only the nose and mouth count.
 */
export function inkSpots(face: Point[], hasEyes: boolean): { shape: Point[]; cutoff: number; reach: number }[] {
  const nostril = (list: number[]) => ({ shape: list.map((i) => face[i]), cutoff: 0.68, reach: 0.018 })
  return [
    ...(hasEyes ? EYES.map((e) => ({ shape: ring(face, e.upper, e.lower), cutoff: 0.56, reach: 0.025 })) : []),
    ...(hasEyes ? BROWS.map((b) => ({ shape: ring(face, b.upper, b.lower), cutoff: 0.5, reach: 0.018 })) : []),
    ...NOSTRILS.map(nostril),
    { shape: ring(face, OUTER_UPPER_LIP, OUTER_LOWER_LIP), cutoff: 0.6, reach: 0.008 },
  ]
}

/** What shading leaves white. */
export function eyesAndMouth(face: Point[]): Point[][] {
  return [...EYES.map((e) => ring(face, e.upper, e.lower)), ring(face, OUTER_UPPER_LIP, OUTER_LOWER_LIP)]
}

/** Between the lips: teeth look best left white. */
export function insideMouth(face: Point[]): Point[] {
  return ring(face, INNER_UPPER_LIP, INNER_LOWER_LIP)
}
