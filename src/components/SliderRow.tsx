type SliderRowProps = {
  label: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  onReset: () => void
  format?: (value: number) => string
}

export function SliderRow({
  label,
  min,
  max,
  step,
  value,
  onChange,
  onReset,
  format = (v) => String(v),
}: SliderRowProps) {
  return (
    <div className="slider-label">
      <span>{label}</span>
      <div className="range-slider-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
        <span className="range-slider-value">{format(value)}</span>
        <button type="button" className="reset-btn" onClick={onReset} title="Reset to default">
          ↺
        </button>
      </div>
    </div>
  )
}
