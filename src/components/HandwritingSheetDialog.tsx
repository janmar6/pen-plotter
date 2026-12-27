import { useMemo } from 'react'
import { printHtml } from '@/core/print-html'
import {
  handwritingSheetPages,
  handwritingSheetPrintHtml,
  handwritingSheetSvg,
} from '@/core/handwriting-sheet'

export function HandwritingSheetDialog({ onClose }: Readonly<{ onClose: () => void }>) {
  const pages = useMemo(
    () =>
      handwritingSheetPages().map((page) => ({
        number: page.number,
        title: page.title,
        src: `data:image/svg+xml,${encodeURIComponent(handwritingSheetSvg(page))}`,
      })),
    [],
  )

  return (
    <div className="text-dialog-overlay" onClick={onClose}>
      <div className="text-dialog handwriting-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Handwriting sheet</h3>
        <p className="text-dialog-pos">
          This is for a regular printer, not the plotter. Print both pages on A4, fill them in with a dark pen, then photograph each page from
          straight above with all four black squares visible.
        </p>
        <div className="handwriting-pages">
          {pages.map((page) => (
            <img key={page.number} src={page.src} alt={`Page ${page.number}: ${page.title}`} />
          ))}
        </div>
        <div className="text-dialog-actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => printHtml(handwritingSheetPrintHtml())}
          >
            Print
          </button>
        </div>
      </div>
    </div>
  )
}
