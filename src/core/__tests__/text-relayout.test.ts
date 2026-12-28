import { describe, expect, it } from 'vitest'
import { textToPaths } from '@/fonts/hershey'
import { relayoutText, textFrame } from '../geometry'
import type { TextObject } from '../scene-model'

const text = (rotation = 0): TextObject => ({
  id: 't',
  type: 'text',
  stroke: { type: 'solid' } as TextObject['stroke'],
  content: 'Hello',
  position: { x: 40, y: 60 },
  fontSize: 5,
  fontFamily: 'sans',
  lineSpacing: 1,
  fat: false,
  paths: [[{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 6 }]],
  rotation,
})
const box = ({ position, paths }: Pick<TextObject, 'position' | 'paths'>) => {
  const xs = paths.flat().map((p) => p.x + position.x)
  const ys = paths.flat().map((p) => p.y + position.y)
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

describe('changing placed text', () => {
  it('keeps the top left corner in place', () => {
    const { left, top } = box(relayoutText(text(), textToPaths('Hello there', 9)))
    expect(left).toBeCloseTo(40)
    expect(top).toBeCloseTo(60)
  })

  it('keeps the same corner of turned text in place', () => {
    const before = textFrame(text(30))
    const after = textFrame({ ...text(30), ...relayoutText(text(30), textToPaths('Hello there', 9)) })
    expect(after.left).toBeCloseTo(before.left)
    expect(after.top).toBeCloseTo(before.top)
  })
})
