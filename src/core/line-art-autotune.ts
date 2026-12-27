type ImageStats = {
  mean: number
  std: number
}

function analyzeImage(imageData: ImageData): ImageStats {
  const { data, width, height } = imageData
  let sum = 0
  let sumSq = 0
  const step = Math.max(1, Math.floor((width * height) / 12000))
  let count = 0
  for (let i = 0; i < width * height; i += step) {
    const o = i * 4
    const alpha = data[o + 3] / 255
    const r = data[o] * alpha + 255 * (1 - alpha)
    const g = data[o + 1] * alpha + 255 * (1 - alpha)
    const b = data[o + 2] * alpha + 255 * (1 - alpha)
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    sum += lum
    sumSq += lum * lum
    count++
  }
  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  return { mean, std: Math.sqrt(variance) }
}

function brightnessForImage(stats: ImageStats): number {
  if (stats.mean > 170) return -40
  if (stats.mean > 145) return -20
  if (stats.mean < 85) return 40
  if (stats.mean < 110) return 20
  return 0
}

function contrastForImage(stats: ImageStats): number {
  if (stats.std < 35) return 2.3
  if (stats.std > 70) return 1.8
  return 2.0
}

/** Starting contrast and brightness that suit the photo. */
export function suggestTone(imageData: ImageData): { contrast: number; brightness: number } {
  const stats = analyzeImage(imageData)
  return { contrast: contrastForImage(stats), brightness: brightnessForImage(stats) }
}
