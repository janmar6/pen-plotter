import { describe, expect, it } from 'vitest'
import { baseName, cleanFileName, suggestFileName } from '../file-name'
import type { Drawable, Scene } from '../scene-model'

const scene = (...objects: object[]): Scene => ({ objects: objects as Drawable[] })

describe('file names', () => {
  it('strips folders and extensions', () => {
    expect(baseName('photos/My owl.final.png')).toBe('My owl.final')
    expect(baseName('plot.project.json')).toBe('plot')
  })

  it('removes characters file systems reject but keeps letters like õ', () => {
    expect(cleanFileName(' a/b: "jõulud"? ')).toBe('a b jõulud')
  })

  it('prefers images, then text, then shapes', () => {
    const image = { type: 'lineArt', source: { name: 'owl' } }
    const text = { type: 'text', content: 'Happy new year to everyone' }
    const circle = { type: 'circle' }
    expect(suggestFileName(scene(circle, text, image))).toBe('owl')
    expect(suggestFileName(scene(circle, text))).toBe('Happy new year to')
    expect(suggestFileName(scene(circle, circle, { type: 'rectangle' }))).toBe('circle + rectangle')
    expect(suggestFileName(scene())).toBe('plot')
  })
})
