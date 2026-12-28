import { useEffect, useMemo, useRef, useState } from 'react'
import {
  bestPages,
  buildHandwritingFont,
  cellKey,
  loadHandwritingFont,
  parseHandwriting,
  saveHandwritingFont,
  serializeHandwriting,
} from '@/core/handwriting-font'
import type { Glyph, ReadPage } from '@/core/handwriting-reader'
import {
  handwritingSheetPages,
  handwritingSheetPrintHtml,
  handwritingSheetSvg,
} from '@/core/handwriting-sheet'
import { downloadJson } from '@/core/persistence'
import { printHtml } from '@/core/print-html'

/** Drawn at the same scale for every letter, with room for tails and accents. */
function GlyphView({ glyph }: Readonly<{ glyph: Glyph }>) {
  const width = Math.max(10, glyph.width + 2)
  return (
    <svg viewBox={`${glyph.width / 2 - width / 2} -11 ${width} 16`} aria-hidden>
      <path className="glyph-baseline" d={`M${glyph.width / 2 - width / 2} 0h${width}`} />
      {glyph.strokes.map((stroke, i) => (
        <path
          key={i}
          className="glyph-stroke"
          d={`M${stroke.map((p) => `${p.x} ${p.y}`).join('L')}${stroke.length === 1 ? 'h0' : ''}`}
        />
      ))}
    </svg>
  )
}

type Props = Readonly<{
  onClose: () => void
  /** Start placing text in the saved handwriting. */
  onWrite: () => void
}>

export function HandwritingDialog({ onClose, onWrite }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const fontFileRef = useRef<HTMLInputElement>(null)
  const workerRef = useRef<Worker | null>(null)
  const [pages, setPages] = useState<ReadPage[]>([])
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set())
  const [progress, setProgress] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [saved, setSaved] = useState(loadHandwritingFont)

  useEffect(() => () => workerRef.current?.terminate(), [])

  const sheets = useMemo(
    () =>
      handwritingSheetPages().map((page) => ({
        number: page.number,
        title: page.title,
        src: `data:image/svg+xml,${encodeURIComponent(handwritingSheetSvg(page))}`,
      })),
    [],
  )

  const readPhotos = async (files: File[]) => {
    if (files.length === 0) return
    workerRef.current?.terminate()
    const worker = new Worker(new URL('../core/handwriting.worker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker
    setMessage(null)
    const found: ReadPage[] = [...pages]
    const failed: string[] = []
    for (const [i, file] of files.entries()) {
      setProgress(`Reading photo ${i + 1} of ${files.length}…`)
      const page = await new Promise<ReadPage | null>((resolve) => {
        worker.onmessage = ({ data }: MessageEvent<ReadPage | null>) => resolve(data)
        worker.onerror = () => resolve(null)
        worker.postMessage(file)
      })
      if (page) found.push(page)
      else failed.push(file.name)
    }
    worker.terminate()
    setProgress(null)
    setPages(bestPages(found))
    setExcluded(new Set())
    if (failed.length > 0) {
      setMessage(
        `Couldn't read ${failed.join(', ')}. Check that all four black squares are visible and the page is evenly lit.`,
      )
    }
  }

  const cells = pages.flatMap((p) => p.cells)
  const empty = cells.filter((c) => !c.glyph).length
  const missingPages = sheets.filter((s) => !pages.some((p) => p.number === s.number))

  const toggle = (key: string) => {
    const next = new Set(excluded)
    if (!next.delete(key)) next.add(key)
    setExcluded(next)
  }

  const save = () => {
    const font = buildHandwritingFont(pages, excluded)
    if (saveHandwritingFont(font)) {
      setSaved(font)
      setPages([])
      setMessage(null)
    } else {
      setMessage('The browser would not store the handwriting. Its storage may be full.')
    }
  }

  const loadFile = async (file: File) => {
    const font = parseHandwriting(await file.text().catch(() => ''))
    if (!font) {
      setMessage(`${file.name} isn't a handwriting file, or it's damaged.`)
      return
    }
    if (saved && !globalThis.confirm('Replace your saved handwriting with the one in this file?')) return
    if (saveHandwritingFont(font)) {
      setSaved(font)
      setMessage(`Loaded ${file.name}.`)
    } else {
      setMessage('The browser would not store the handwriting. Its storage may be full.')
    }
  }

  return (
    <div className="text-dialog-overlay" onClick={onClose}>
      <div className="text-dialog handwriting-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Handwriting</h3>
        {pages.length === 0 && saved ? (
          <>
            <p className="text-dialog-pos">
              Your saved handwriting: {Object.keys(saved.glyphs).length} characters. Press “Write
              with it”, then click on the page.
            </p>
            <div className="glyph-grid">
              {Object.entries(saved.glyphs).flatMap(([char, glyphs]) =>
                glyphs.map((glyph, i) => (
                  <div key={`${char}${i}`} className="glyph-cell saved">
                    <span>{char}</span>
                    <GlyphView glyph={glyph} />
                  </div>
                )),
              )}
            </div>
          </>
        ) : pages.length === 0 ? (
          <>
            <p className="text-dialog-pos">
              Print both pages on a regular printer (A4), fill them in with a dark pen, then
              photograph each one from straight above with all four black squares visible.
            </p>
            <div className="handwriting-pages">
              {sheets.map((page) => (
                <img key={page.number} src={page.src} alt={`Page ${page.number}: ${page.title}`} />
              ))}
            </div>
          </>
        ) : (
          <>
            <p className="text-dialog-pos">
              Click a letter to leave it out. {cells.length - empty - excluded.size} in use
              {empty > 0 && `, ${empty} empty`}.
              {missingPages.length > 0 &&
                ` Still missing: ${missingPages.map((p) => `page ${p.number}`).join(', ')}.`}
            </p>
            <div className="glyph-grid">
              {cells.map((cell) => {
                const key = cellKey(cell)
                const off = excluded.has(key)
                return (
                  <button
                    key={key}
                    type="button"
                    className={`glyph-cell${off ? ' off' : ''}`}
                    disabled={!cell.glyph}
                    aria-pressed={!off}
                    aria-label={`${cell.char}, version ${cell.variant + 1}`}
                    onClick={() => toggle(key)}
                  >
                    <span>{cell.char}</span>
                    {cell.glyph && <GlyphView glyph={cell.glyph} />}
                  </button>
                )
              })}
            </div>
          </>
        )}
        {(progress ?? message) && <p className="text-dialog-pos">{progress ?? message}</p>}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Handwriting photos"
          onChange={(e) => {
            void readPhotos([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <input
          ref={fontFileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Handwriting file"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void loadFile(file)
            e.target.value = ''
          }}
        />
        <div className="text-dialog-actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
          <button type="button" onClick={() => printHtml(handwritingSheetPrintHtml())}>
            Print sheet
          </button>
          {pages.length === 0 && (
            <button
              type="button"
              disabled={progress !== null}
              onClick={() => fontFileRef.current?.click()}
            >
              Load file
            </button>
          )}
          {pages.length === 0 && saved && (
            <button
              type="button"
              title="Keep a copy, or move your handwriting to another browser"
              onClick={() => downloadJson(serializeHandwriting(saved), 'my-handwriting.json')}
            >
              Save file
            </button>
          )}
          <button
            type="button"
            className={pages.length === 0 && !saved ? 'primary' : undefined}
            disabled={progress !== null}
            onClick={() => fileRef.current?.click()}
          >
            {pages.length === 0 ? 'Read photos' : 'Add photos'}
          </button>
          {pages.length > 0 && (
            <button type="button" className="primary" disabled={progress !== null} onClick={save}>
              Save handwriting
            </button>
          )}
          {pages.length === 0 && saved && (
            <button type="button" className="primary" disabled={progress !== null} onClick={onWrite}>
              Write with it
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
