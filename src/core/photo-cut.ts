import { buildGrayscale, scaleImageDataToProc } from './line-art-pixels'
import type { PhotoMask } from './photo-parts'
import { cutAround, resizeField } from './photo-regions'

/** What to cut away so that only `keep` is left, at the size of a painted mask. */
export function cutMask(image: ImageData, keep: PhotoMask, width: number, height: number): Float32Array {
  const small = scaleImageDataToProc(image, Math.max(width, height))
  const gray = buildGrayscale(small.data, small.width, small.height, 1, 0, false, 1, 0, 255)
  const cut = cutAround(keep, gray, small.width, small.height)
  return small.width === width && small.height === height ? cut : resizeField({ width: small.width, height: small.height, values: cut }, width, height)
}
