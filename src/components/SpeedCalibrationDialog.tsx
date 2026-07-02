import { useState } from 'react'
import { downloadGcode } from '@/core/plot-pipeline'
import {
  calibrationSpeeds,
  generateSpeedCalibrationGcode,
  speedChartSizeMm,
  type SpeedCalibrationOptions,
} from '@/core/speed-calibration'

type Props = {
  onCancel: () => void
}

export function SpeedCalibrationDialog({ onCancel }: Props) {
  const [startSpeedMmS, setStartSpeedMmS] = useState(20)
  const [endSpeedMmS, setEndSpeedMmS] = useState(200)
  const [stepMmS, setStepMmS] = useState(20)

  const options: SpeedCalibrationOptions = { startSpeedMmS, endSpeedMmS, stepMmS }
  const speeds = calibrationSpeeds(options)
  const { widthMm, heightMm } = speedChartSizeMm(options)
  const canGenerate = speeds.length > 0

  const handleDownload = () => {
    const { gcode, warnings } = generateSpeedCalibrationGcode(options)
    if (!gcode) return
    downloadGcode(gcode, `speed-test-${startSpeedMmS}-${endSpeedMmS}mms.gcode`)
    if (warnings.length > 0) {
      alert(warnings.join('\n'))
    }
  }

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (canGenerate) handleDownload()
        }}
      >
        <h3>Speed calibration chart</h3>
        <p className="text-dialog-pos">
          One row per draw speed, each drawing a line, zigzag, square and circle — sharp corners,
          reversals and curves fail before straight lines do, so this shows where the machine
          actually starts skipping or ringing. Downloads straight to G-code, nothing added to the
          canvas.
        </p>

        <div className="toolbar-fields">
          <div className="toolbar-field">
            <span className="toolbar-field-label">Start speed (mm/s)</span>
            <input
              className="select-input"
              type="number"
              min={1}
              step={1}
              value={startSpeedMmS}
              onChange={(e) => setStartSpeedMmS(parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">End speed (mm/s)</span>
            <input
              className="select-input"
              type="number"
              min={1}
              step={1}
              value={endSpeedMmS}
              onChange={(e) => setEndSpeedMmS(parseFloat(e.target.value) || 0)}
            />
          </div>
          <div className="toolbar-field">
            <span className="toolbar-field-label">Step (mm/s)</span>
            <input
              className="select-input"
              type="number"
              min={1}
              step={1}
              value={stepMmS}
              onChange={(e) => setStepMmS(parseFloat(e.target.value) || 0)}
            />
          </div>
        </div>

        <p className="text-dialog-pos">
          {canGenerate
            ? `${speeds.length} rows (${speeds[0]}–${speeds[speeds.length - 1]} mm/s) · chart size ${widthMm.toFixed(0)}×${heightMm.toFixed(0)}mm`
            : 'Enter a valid speed range and step.'}
        </p>

        <div className="text-dialog-actions notebook-dialog-footer">
          <button type="button" onClick={onCancel}>
            Close
          </button>
          <button type="submit" className="primary" disabled={!canGenerate}>
            Download G-code
          </button>
        </div>
      </form>
    </div>
  )
}
