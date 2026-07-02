import { useState } from 'react'
import {
  calibrationChartSizeMm,
  calibrationSizes,
  type DotCalibrationOptions,
} from '@/core/dot-calibration'

type Props = {
  onGenerate: (options: DotCalibrationOptions) => void
  onCancel: () => void
}

export function DotCalibrationDialog({ onGenerate, onCancel }: Props) {
  const [startSizeMm, setStartSizeMm] = useState(0.1)
  const [endSizeMm, setEndSizeMm] = useState(0.5)
  const [stepMm, setStepMm] = useState(0.05)
  const [dotsPerRow, setDotsPerRow] = useState(5)

  const options: DotCalibrationOptions = { startSizeMm, endSizeMm, stepMm, dotsPerRow }
  const sizes = calibrationSizes(options)
  const { widthMm, heightMm } = calibrationChartSizeMm(options)
  const canGenerate = sizes.length > 0 && dotsPerRow > 0

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (canGenerate) onGenerate(options)
        }}
      >
        <h3>Dot calibration chart</h3>
        <p className="text-dialog-pos">
          Draws one row of same-size dots per diameter, so you can see the smallest size your pen
          actually deposits ink for.
        </p>

        <div className="toolbar-fields">
          <div className="toolbar-field">
            <span className="toolbar-field-label">Start size (mm)</span>
            <input
              className="select-input"
              type="number"
              min={0.01}
              step={0.01}
              value={startSizeMm}
              onChange={(e) => setStartSizeMm(parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">End size (mm)</span>
            <input
              className="select-input"
              type="number"
              min={0.01}
              step={0.01}
              value={endSizeMm}
              onChange={(e) => setEndSizeMm(parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">Step (mm)</span>
            <input
              className="select-input"
              type="number"
              min={0.01}
              step={0.01}
              value={stepMm}
              onChange={(e) => setStepMm(parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">Dots per row</span>
            <input
              className="select-input"
              type="number"
              min={1}
              step={1}
              value={dotsPerRow}
              onChange={(e) => setDotsPerRow(parseInt(e.target.value, 10) || 0)}
            />
          </div>
        </div>

        <p className="text-dialog-pos">
          {canGenerate
            ? `${sizes.length} rows (Ø ${sizes[0].toFixed(2)}–${sizes[sizes.length - 1].toFixed(2)}mm) · chart size ${widthMm.toFixed(0)}×${heightMm.toFixed(0)}mm`
            : 'Enter a valid size range and step.'}
        </p>

        <div className="text-dialog-actions notebook-dialog-footer">
          <button type="button" onClick={onCancel}>
            Close
          </button>
          <button type="submit" className="primary" disabled={!canGenerate}>
            Generate
          </button>
        </div>
      </form>
    </div>
  )
}
