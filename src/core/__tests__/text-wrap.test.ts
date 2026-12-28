import { describe, expect, it } from 'vitest'
import { textToPaths } from '@/fonts/hershey'
import { wrapLines, type CharBox } from '../text-wrap'

const chars = (text: string): CharBox[] =>
  [...text].map((char) => ({ char, inkStart: 0, inkEnd: 1, advance: 1 }))
const wrap = (text: string, width?: number) =>
  wrapLines(chars(text), width).map((line) => line.map((i) => text[i]).join(''))

describe('wrapping text', () => {
  it('breaks at spaces and keeps the user’s own line breaks', () => {
    expect(wrap('the quick brown fox', 10)).toEqual(['the quick', 'brown fox'])
    expect(wrap('one\n\ntwo three', 5)).toEqual(['one', '', 'two', 'three'])
    expect(wrap('the quick brown fox')).toEqual(['the quick brown fox'])
  })

  it('splits only words that are too long for the box', () => {
    expect(wrap('a handwriting b', 5)).toEqual(['a', 'handw', 'riting'.slice(0, 5), 'g b'])
  })

  it('never loses a letter, however narrow the box is', () => {
    const text = 'Hello there wide world'
    for (let width = 0; width < 25; width++) {
      const lines = wrap(text, width)
      expect(lines.join('').replace(/ /g, '')).toBe(text.replace(/ /g, ''))
      if (width >= 1) for (const line of lines) expect(line.length).toBeLessThanOrEqual(width)
    }
  })

  it('keeps built-in fonts inside the box and evenly spaced', () => {
    const paths = textToPaths('mmm Hlt mmm Hlt mmm', 10, 1.5, false, 'sans', 0, 30)
    const xs = paths.flat().map((p) => p.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(30.1)
    expect(paths.length).toBe(textToPaths('mmm Hlt mmm Hlt mmm', 10).length)
    // Lines without tall letters sit on the same grid as the others.
    const [first, second] = ['H\nn', 'H\nH'].map((t) =>
      Math.max(...textToPaths(t, 10, 1.5).flat().map((p) => p.y)),
    )
    expect(first).toBeCloseTo(second)
  })
})
