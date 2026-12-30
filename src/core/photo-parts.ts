import loaderUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmUrl from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { FaceLandmarker, ImageSegmenter, InteractiveSegmenter } from '@mediapipe/tasks-vision'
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

const faceModel = once<FaceLandmarker>(async () => {
  const { vision, files } = await library()
  return vision.FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model('face_landmarker.task'), delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 12,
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

function toCanvas(image: ImageData): HTMLCanvasElement {
  const whole = document.createElement('canvas')
  whole.width = image.width
  whole.height = image.height
  whole.getContext('2d')!.putImageData(image, 0, 0)
  const scale = Math.min(1, MODEL_MAX_PX / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d')!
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
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    canvas.getContext('2d')!.drawImage(photo, x / scale, y / scale, w / scale, h / scale, 0, 0, 512, 512)
    const result = segmenter.segment(canvas)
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
  const people: PhotoFace[] = []
  for (const face of faces) {
    const [xs, ys] = [face.map((p) => p.x * width), face.map((p) => p.y * height)]
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const size = Math.max(x1 - x0, y1 - y0)
    const share = size / Math.max(width, height)
    // Small faces are too vague to judge before the close-up.
    if (share > 0.1 && !isPerson(face)) continue
    if (share > 0.3) {
      people.push(face)
      continue
    }
    // Head and shoulders first, then most of the body.
    for (const [side, above] of [[2.6, 0.8], [6, 1.2]]) {
      const x = Math.max(0, (x0 + x1) / 2 - (size * side) / 2)
      const y = Math.max(0, y0 - size * above)
      look(x, y, Math.min(width - x, size * side), Math.min(height - y, size * side), false)
    }
    if (isPerson(face)) people.push(face)
  }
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
  const result = segmenter.segment(toCanvas(image), { keypoint: { x: at.x, y: at.y } })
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
  const finder = await faceModel()
  const full = document.createElement('canvas')
  full.width = image.width
  full.height = image.height
  full.getContext('2d')!.putImageData(image, 0, 0)
  const look = (x: number, y: number, w: number, h: number): PhotoFace[] => {
    const scale = Math.min(3, 720 / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(full, x, y, w, h, 0, 0, canvas.width, canvas.height)
    return finder.detect(canvas).faceLandmarks.map((points) =>
      points.map((p) => ({ x: (x + p.x * w) / image.width, y: (y + p.y * h) / image.height })),
    )
  }
  const faces: PhotoFace[] = []
  const add = (found: PhotoFace[]) => {
    for (const face of found) {
      const size = faceWidth(face)
      const isKnown = faces.some((f) => Math.hypot(middle(f).x - middle(face).x, middle(f).y - middle(face).y) < Math.max(size, faceWidth(f)) * 0.6)
      if (!isKnown && size > 0.008) faces.push(face)
    }
  }
  const { width, height } = image
  add(look(0, 0, width, height))
  for (const parts of [2, 3, 5]) {
    const side = (Math.max(width, height) / parts) * 1.35
    const [w, h] = [Math.min(width, side), Math.min(height, side)]
    if (Math.max(w, h) < 120) break
    const across = Math.max(1, Math.ceil(width / (w * 0.75)))
    const down = Math.max(1, Math.ceil(height / (h * 0.75)))
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) add(look(across > 1 ? ((width - w) * i) / (across - 1) : 0, down > 1 ? ((height - h) * j) / (down - 1) : 0, w, h))
    }
  }
  // Look at every face again up close, for better points.
  return faces.map((face) => {
    const [xs, ys] = [face.map((p) => p.x * width), face.map((p) => p.y * height)]
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const side = Math.max(x1 - x0, y1 - y0) * 2
    const [x, y] = [(x0 + x1 - side) / 2, (y0 + y1 - side) / 2]
    return look(x, y, side, side).find((f) => Math.hypot(middle(f).x - middle(face).x, middle(f).y - middle(face).y) < faceWidth(face) * 0.5) ?? face
  })
}
