import { describe, expect, it } from 'vitest'
import { contours, dropDots, inkLines } from '../line-art-ink'
import { closeUps } from '../photo-parts'

const [W, H, MM] = [120, 80, 0.1]
const shape = (isInk: (x: number, y: number) => boolean) => Uint8Array.from({ length: W * H }, (_, i) => (isInk(i % W, Math.floor(i / W)) ? 1 : 0))

/** The share of `ink` that a 0.4 mm pen covers, and how far (mm) it strays outside. */
function plot(ink: Uint8Array) {
  const lines = inkLines(ink, W, H, MM)
  const spots = lines.flatMap((line) => line.slice(1).flatMap((p, i) => Array.from({ length: 21 }, (_, t) => ({ x: line[i].x + ((p.x - line[i].x) * t) / 20, y: line[i].y + ((p.y - line[i].y) * t) / 20 }))))
  let [inked, covered] = [0, 0]
  ink.forEach((v, i) => {
    if (!v) return
    inked++
    if (spots.some((p) => Math.hypot(p.x - (i % W), p.y - Math.floor(i / W)) * MM <= 0.24)) covered++
  })
  const isNear = (x: number, y: number) => ink.some((v, i) => v === 1 && Math.hypot((i % W) - x, Math.floor(i / W) - y) < 2)
  return { lines, covered: covered / inked, strays: spots.filter((p) => !isNear(p.x, p.y)).length }
}

describe('ink', () => {
  it('fills a round shape without holes and stays inside', () => {
    const { covered, strays } = plot(shape((x, y) => Math.hypot(x - 60, y - 40) < 17))
    expect(covered).toBeGreaterThan(0.97)
    expect(strays).toBe(0)
  })

  it('draws a shape thinner than the pen as one line', () => {
    const { lines, covered } = plot(shape((x, y) => x > 20 && x < 100 && Math.abs(y - 40) <= 1))
    expect(lines).toHaveLength(1)
    expect(covered).toBeGreaterThan(0.95)
  })

  it('goes around holes', () => {
    const ring = Float32Array.from({ length: W * H }, (_, i) => 10 - Math.abs(Math.hypot((i % W) - 60, Math.floor(i / W) - 40) - 20))
    const lines = contours(ring, W, H, 5)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line[0]).toEqual(line[line.length - 1])
  })

  it('drops dots but keeps the rest', () => {
    const ink = shape((x, y) => (x === 5 && y === 5) || (x > 40 && x < 60 && y > 20 && y < 40))
    dropDots(ink, W, H, 10)
    expect(ink[5 * W + 5]).toBe(0)
    expect(ink[30 * W + 50]).toBe(1)
  })
})

describe('close-ups of people', () => {
  const isShown = (h: { x: number; y: number; size: number }, parts: ReturnType<typeof closeUps>) =>
    parts.some((p) => h.x - h.size / 2 >= p.x && h.x + h.size / 2 <= p.x + p.w && h.y - h.size / 2 >= p.y && h.y + h.size / 2 <= p.y + p.h)

  it('are shared by people who stand together', () => {
    const row = Array.from({ length: 9 }, (_, i) => ({ x: 40 + i * 65, y: 150 + (i % 2) * 20, size: 40 }))
    const parts = closeUps(row, 640, 480)
    expect(parts.length).toBeLessThanOrEqual(5)
    for (const head of row) expect(isShown(head, parts)).toBe(true)
  })

  it('show a head at the edge of the photo', () => {
    const head = { x: 20, y: 25, size: 40 }
    const parts = closeUps([head], 640, 480)
    expect(parts).toHaveLength(1)
    expect(isShown(head, parts)).toBe(true)
  })
})
