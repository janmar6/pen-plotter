import type { CSSProperties } from 'react'

type SliderRowProps = {
  label: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  /** Marked on the slider, with a button to go back to it. */
  defaultValue?: number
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
  defaultValue,
  onReset,
  format = (v) => String(v),
  disabled,
}: SliderRowProps) {
  // Sliders land on their own steps, which can be next to the default.
  const isDefault = defaultValue != null && Math.abs(value - defaultValue) < step * 0.51
  const reset = defaultValue != null ? () => onChange(defaultValue) : onReset
  return (
    <div className="slider-label">
      <span>{label}</span>
      <div className="range-slider-row">
        <span className="range-slider-track">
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
          {defaultValue != null && (
            <span className="range-slider-default" style={{ '--at': (defaultValue - min) / (max - min) } as CSSProperties} aria-hidden="true" />
          )}
        </span>
        <span className="range-slider-value">{format(value)}</span>
        {reset && (
          <button type="button" className="reset-btn" onClick={reset} disabled={isDefault} aria-label={`Reset ${label.toLowerCase()}`} title={isDefault ? 'This is the default' : 'Reset to default'}>
            ↺
          </button>
        )}
      </div>
    </div>
  )
}
