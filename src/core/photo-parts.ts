import loaderUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { FaceDetector, FaceLandmarker, ImageSegmenter, InteractiveSegmenter } from '@mediapipe/tasks-vision'
import type { Point } from './scene-model'

/**
 * Finds people, faces and things in a photo. Everything runs in the browser with models that
 * come with the app: the photo never leaves the computer.
 */

/** A soft mask, 0–1 per pixel, over the whole photo at its own resolution. */
export type PhotoMask = { width: number; height: number; values: Float32Array }

export type PhotoPeople = {
  /** The faces that are on a person; a dog can look enough like one to be found. */
  faces: PhotoFace[]
  /** Everything that isn't background. */
  person: PhotoMask
  skin: PhotoMask
  hair: PhotoMask
  clothes: PhotoMask
}

const model = (name: string) => `${import.meta.env.BASE_URL}vision/${name}`

async function library() {
  const vision = await import('@mediapipe/tasks-vision')
  return { vision, files: { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl } }
}

/** Starts a model on first use; a failed start can be tried again. */
function once<T>(start: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null
  return () => {
    running ??= start().catch((error) => {
      running = null
      throw error
    })
    return running
  }
}

const peopleModel = once<ImageSegmenter>(async () => {
  const { vision, files } = await library()
  return vision.ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: model('selfie_multiclass_256x256.tflite'), delegate: 'CPU' },
    runningMode: 'IMAGE',
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  })
})

/** Only tells where faces are, but that in no time. */
const spotModel = once<FaceDetector>(async () => {
  const { vision, files } = await library()
  return vision.FaceDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: model('face_detector.tflite'), delegate: 'CPU' },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.45,
  })
})

const faceModel = once<FaceLandmarker>(async () => {
  const { vision, files } = await library()
  return vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model('face_landmarker.task'), delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 2,
    minFaceDetectionConfidence: 0.45,
    minFacePresenceConfidence: 0.45,
  })
})

const thingModel = once<InteractiveSegmenter>(async () => {
  const { vision, files } = await library()
  return vision.InteractiveSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: model('magic_touch.tflite'), delegate: 'CPU' },
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  })
})

/** The models want pictures without holes, and don't gain from more than this. */
const MODEL_MAX_PX = 1280

type Canvas = HTMLCanvasElement | OffscreenCanvas

/** Workers have no document to make a canvas with. */
function newCanvas(width: number, height: number): { canvas: Canvas; ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  const canvas: Canvas = typeof document === 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height })
  return { canvas, ctx: canvas.getContext('2d') as CanvasRenderingContext2D }
}

function photoCanvas(image: ImageData): Canvas {
  const { canvas, ctx } = newCanvas(image.width, image.height)
  ctx.putImageData(image, 0, 0)
  return canvas
}

function toCanvas(image: ImageData): Canvas {
  const whole = photoCanvas(image)
  const scale = Math.min(1, MODEL_MAX_PX / Math.max(image.width, image.height))
  const { canvas, ctx } = newCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(whole, 0, 0, canvas.width, canvas.height)
  return canvas
}

const PARTS = ['background', 'hair', 'body', 'face', 'clothes'] as const

/** A face must be mostly skin. */
const FACE_SKIN = 0.35

/** Masks are soft, so they don't need the photo's resolution. */
const MASK_MAX_PX = 640

/** Faces that take up this much of the photo are clear enough in the first look. */
const LARGE_FACE = 0.3
/** Every look takes a phone about a second. */
const MAX_CLOSE_UPS = 8

type Head = { x: number; y: number; size: number }

/** Squares that show every head with its shoulders. People close together share one. */
export function closeUps(heads: Head[], width: number, height: number): { x: number; y: number; w: number; h: number }[] {
  const left = [...heads].sort((a, b) => b.size - a.size)
  const parts: { x: number; y: number; w: number; h: number }[] = []
  while (left.length > 0 && parts.length < MAX_CLOSE_UPS) {
    const first = left[0]
    const side = first.size * 5
    // Everyone who fits in with the first one, nearest first.
    const near = left.filter((h) => h.size > first.size * 0.55).sort((a, b) => Math.hypot(a.x - first.x, a.y - first.y) - Math.hypot(b.x - first.x, b.y - first.y))
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const h of near) {
      const [nx0, nx1, ny0, ny1] = [Math.min(x0, h.x - h.size), Math.max(x1, h.x + h.size), Math.min(y0, h.y - h.size * 1.1), Math.max(y1, h.y + h.size * 1.4)]
      if (h !== first && (nx1 - nx0 > side || ny1 - ny0 > side)) continue
      ;[x0, x1, y0, y1] = [nx0, nx1, ny0, ny1]
      left.splice(left.indexOf(h), 1)
    }
    // What is left over goes to both sides, and below for the bodies.
    const x = Math.max(0, Math.min(width - side, (x0 + x1 - side) / 2))
    const y = Math.max(0, Math.min(height - side, y0))
    parts.push({ x, y, w: Math.min(width - x, side), h: Math.min(height - y, side) })
  }
  return parts
}

/**
 * Sorts a photo into skin, hair, clothes and background. The model only sees a small picture,
 * so everyone whose face is known gets looked at again up close.
 */
export async function findPeople(image: ImageData, faces: PhotoFace[] = []): Promise<PhotoPeople> {
  const segmenter = await peopleModel()
  const photo = toCanvas(image)
  const scale = Math.min(1, MASK_MAX_PX / Math.max(photo.width, photo.height))
  const [width, height] = [Math.max(1, Math.round(photo.width * scale)), Math.max(1, Math.round(photo.height * scale))]
  const fields = PARTS.map(() => new Float32Array(width * height))

  /** `x` to `h` in pixels of the masks. */
  const look = (x: number, y: number, w: number, h: number, isWhole: boolean) => {
    const { canvas, ctx } = newCanvas(512, 512)
    ctx.drawImage(photo, x / scale, y / scale, w / scale, h / scale, 0, 0, 512, 512)
    const result = segmenter.segment(canvas as HTMLCanvasElement)
    const masks = result.confidenceMasks!.map((m) => m.getAsFloat32Array())
    const size = result.confidenceMasks![0].width
    for (let py = Math.floor(y); py < y + h; py++) {
      for (let px = Math.floor(x); px < x + w; px++) {
        if (px < 0 || py < 0 || px >= width || py >= height) continue
        const [u, v] = [(px + 0.5 - x) / w, (py + 0.5 - y) / h]
        const from = Math.min(size - 1, Math.max(0, Math.floor(v * size))) * size + Math.min(size - 1, Math.max(0, Math.floor(u * size)))
        const i = py * width + px
        // Fade out at the rim of a close-up, except where it is the rim of the photo.
        const rim = Math.min(x <= 0 ? 1 : u * 8, x + w >= width ? 1 : (1 - u) * 8, y <= 0 ? 1 : v * 8, y + h >= height ? 1 : (1 - v) * 8)
        const weight = isWhole ? 1 : Math.max(0, Math.min(1, rim))
        // Neighbours overlap: whoever one look saw is still there in the next.
        const isBetter = isWhole || masks[0][from] < fields[0][i]
        if (isBetter) fields.forEach((field, k) => (field[i] += (masks[k][from] - field[i]) * weight))
      }
    }
    result.close()
  }

  look(0, 0, width, height, true)
  const isPerson = (face: PhotoFace) => {
    const spots = [1, 4, 6, 50, 280, 117, 346, 199, 151, 205, 425].map((i) => {
      const [x, y] = [Math.round(face[i].x * (width - 1)), Math.round(face[i].y * (height - 1))]
      if (x < 0 || y < 0 || x >= width || y >= height) return 0
      return fields[2][y * width + x] + fields[3][y * width + x]
    })
    return spots.reduce((a, b) => a + b, 0) / spots.length > FACE_SKIN
  }
  const heads = faces.map((face) => {
    const [xs, ys] = [face.map((p) => p.x * width), face.map((p) => p.y * height)]
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return { face, x: (x0 + x1) / 2, y: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) }
  })
  for (const part of closeUps(heads.filter((h) => h.size / Math.max(width, height) <= LARGE_FACE), width, height)) look(part.x, part.y, part.w, part.h, false)
  const people = faces.filter(isPerson)
  const field = (values: Float32Array): PhotoMask => ({ width, height, values })
  const [background, hair, body, bare, clothes] = fields
  return {
    faces: people,
    person: field(background.map((v) => 1 - v)),
    skin: field(body.map((v, i) => Math.min(1, v + bare[i]))),
    hair: field(hair),
    clothes: field(clothes),
  }
}

/** The thing at a spot (0–1 across and down), as a mask. */
export async function findThing(image: ImageData, at: Point): Promise<PhotoMask> {
  const segmenter = await thingModel()
  const result = segmenter.segment(toCanvas(image) as HTMLCanvasElement, { keypoint: { x: at.x, y: at.y } })
  const mask = result.confidenceMasks![0]
  const values = mask.getAsFloat32Array().slice()
  const { width, height } = mask
  result.close()
  return { width, height, values }
}

/** Face points as the model numbers them, 0–1 across and down the photo. */
export type PhotoFace = Point[]

const middle = (face: PhotoFace) => face[1]
const faceWidth = (face: PhotoFace) => Math.hypot(face[454].x - face[234].x, face[454].y - face[234].y)

/** Looks at the whole photo and then at pieces of it, since small faces are missed at first. */
export async function findFaces(image: ImageData): Promise<PhotoFace[]> {
  const [spotter, finder] = await Promise.all([spotModel(), faceModel()])
  const full = photoCanvas(image)
  const { width, height } = image
  const piece = (x: number, y: number, w: number, h: number, size: number): Canvas => {
    const scale = Math.min(3, size / Math.max(w, h))
    const { canvas, ctx } = newCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(full, x, y, w, h, 0, 0, canvas.width, canvas.height)
    return canvas
  }

  /** Middle and width in pixels of the photo. */
  type Spot = { x: number; y: number; size: number; score: number }
  const spots: Spot[] = []
  const spot = (x: number, y: number, w: number, h: number) => {
    const canvas = piece(x, y, w, h, 384)
    const scale = w / canvas.width
    for (const { boundingBox: box, categories } of spotter.detect(canvas as HTMLCanvasElement).detections) {
      if (!box) continue
      const found = { x: x + (box.originX + box.width / 2) * scale, y: y + (box.originY + box.height / 2) * scale, size: Math.max(box.width, box.height) * scale, score: categories[0]?.score ?? 0 }
      if (found.size < Math.max(width, height) * 0.008) continue
      const known = spots.findIndex((s) => Math.hypot(s.x - found.x, s.y - found.y) < Math.max(s.size, found.size) * 0.5)
      if (known < 0) spots.push(found)
      // The piece that shows a face best counts.
      else if (found.score > spots[known].score) spots[known] = found
    }
  }
  spot(0, 0, width, height)
  for (const parts of [2, 3, 5]) {
    const side = (Math.max(width, height) / parts) * 1.35
    const [w, h] = [Math.min(width, side), Math.min(height, side)]
    if (Math.max(w, h) < 120) break
    const across = Math.max(1, Math.ceil(width / (w * 0.75)))
    const down = Math.max(1, Math.ceil(height / (h * 0.75)))
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) spot(across > 1 ? ((width - w) * i) / (across - 1) : 0, down > 1 ? ((height - h) * j) / (down - 1) : 0, w, h)
    }
  }

  // The points of a face are the slow part, so that is done once for each, up close.
  const faces: PhotoFace[] = []
  for (const { x, y, size } of spots) {
    const side = size * 2.2
    const [x0, y0] = [x - side / 2, y - side / 2]
    const found = finder
      .detect(piece(x0, y0, side, side, 640) as HTMLCanvasElement)
      .faceLandmarks.map((points) => points.map((p) => ({ x: (x0 + p.x * side) / width, y: (y0 + p.y * side) / height })))
    const away = (f: PhotoFace) => Math.hypot(middle(f).x * width - x, middle(f).y * height - y)
    const face = found.sort((a, b) => away(a) - away(b))[0]
    if (!face || away(face) > size * 0.6) continue
    const isKnown = faces.some((f) => Math.hypot(middle(f).x - middle(face).x, middle(f).y - middle(face).y) < Math.max(faceWidth(face), faceWidth(f)) * 0.6)
    if (!isKnown && faceWidth(face) > 0.008) faces.push(face)
  }
  return faces
}
