import { useState } from 'react'
import { NEPTUNE4_PEN } from '@/core/gcode/machine-profiles'
import { downloadGcode, compileSceneToGcode } from '@/core/plot-pipeline'
import { filterSceneByYRange } from '@/core/scene-split'
import { applySpeedPreset } from '@/core/speed-presets'
import {
  daysInMonth,
  ESTONIAN_MONTHS,
  NOTEBOOK_HALF_HEIGHT_MM,
  NOTEBOOK_PAGE_HEIGHT_MM,
} from '@/core/notebook-generator'
import { useEditorStore } from '@/hooks/useEditorStore'
import type { CanvasSizeId, PageRotation } from '@/core/canvas-sizes'
import type { Scene } from '@/core/scene-model'

type Props = {
  scene: Scene
  canvasSize: CanvasSizeId
  pageRotation: PageRotation
  onGenerate: (year: number, month: number) => Promise<boolean>
  onCancel: () => void
}

const now = new Date()

export function NotebookGeneratorDialog({ scene, canvasSize, pageRotation, onGenerate, onCancel }: Props) {
  const { speedPreset } = useEditorStore()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const hasContent = scene.objects.length > 0

  const needsCanvasSwitch = canvasSize !== 'A5'
  const needsRotationFix = pageRotation !== 0
  const label = `${ESTONIAN_MONTHS[month - 1]} ${year} · ${daysInMonth(year, month)} days`

  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const isPicked = (d: Date) => year === d.getFullYear() && month === d.getMonth() + 1
  const pickMonth = (d: Date) => {
    setYear(d.getFullYear())
    setMonth(d.getMonth() + 1)
  }

  const handleGenerate = async () => {
    await onGenerate(year, month)
  }

  const exportHalf = (half: 'top' | 'bottom') => {
    const minY = half === 'top' ? 0 : NOTEBOOK_HALF_HEIGHT_MM
    const maxY = half === 'top' ? NOTEBOOK_HALF_HEIGHT_MM : NOTEBOOK_PAGE_HEIGHT_MM
    const filtered = filterSceneByYRange(scene, minY, maxY)
    const profile = applySpeedPreset(NEPTUNE4_PEN, speedPreset)
    const { gcode } = compileSceneToGcode(filtered, canvasSize, pageRotation, { profile })
    downloadGcode(gcode, `notebook-${year}-${String(month).padStart(2, '0')}-${half}.gcode`)
  }

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          void handleGenerate()
        }}
      >
        <h3>Notebook page</h3>
        <p className="text-dialog-pos">
          A5 (148×210mm), folded into two A6 halves · {label}
        </p>

        <div className="toolbar-fields">
          <div className="toolbar-field">
            <span className="toolbar-field-label">Month</span>
            <select
              className="select-input"
              value={month}
              onChange={(e) => setMonth(parseInt(e.target.value, 10))}
            >
              {ESTONIAN_MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">Year</span>
            <input
              className="select-input"
              type="number"
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value, 10) || now.getFullYear())}
            />
          </div>
          <div className="theme-toggle-row">
            <button
              type="button"
              className={`theme-toggle-btn${isPicked(thisMonth) ? ' active' : ''}`}
              onClick={() => pickMonth(thisMonth)}
            >
              This month
            </button>
            <button
              type="button"
              className={`theme-toggle-btn${isPicked(nextMonth) ? ' active' : ''}`}
              onClick={() => pickMonth(nextMonth)}
            >
              Next month
            </button>
          </div>
        </div>

        {needsCanvasSwitch && (
          <p className="text-dialog-pos">Canvas will be switched to A5 before generating.</p>
        )}
        {needsRotationFix && (
          <p className="text-dialog-pos">
            Page rotation is {pageRotation}° — reset it to 0° from the Canvas menu first, or the
            layout won't line up.
          </p>
        )}

        {hasContent && (
          <div className="toolbar-fields">
            <p className="text-dialog-pos">
              Export the canvas split into top/bottom halves for plotting.
            </p>
            <div className="text-dialog-actions">
              <button type="button" onClick={() => exportHalf('top')}>
                Export top half (G-code)
              </button>
              <button type="button" onClick={() => exportHalf('bottom')}>
                Export bottom half (G-code)
              </button>
            </div>
          </div>
        )}

        <div className="text-dialog-actions notebook-dialog-footer">
          <button type="button" onClick={onCancel}>
            Close
          </button>
          <button type="submit" className="primary">
            {hasContent ? 'Regenerate' : 'Generate'}
          </button>
        </div>
      </form>
    </div>
  )
}
