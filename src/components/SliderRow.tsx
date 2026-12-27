type SliderRowProps = {
  label: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  onReset?: () => void
  format?: (value: number) => string
  disabled?: boolean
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
  disabled,
}: SliderRowProps) {
  return (
    <div className="slider-label">
      <span>{label}</span>
      <div className="range-slider-row">
        <input
          type="range"
          aria-label={label}
          disabled={disabled}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
        <span className="range-slider-value">{format(value)}</span>
        {onReset && (
          <button type="button" className="reset-btn" onClick={onReset} title="Reset to default">
            ↺
          </button>
        )}
      </div>
    </div>
  )
}
