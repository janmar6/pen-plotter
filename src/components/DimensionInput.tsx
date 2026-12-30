import { useRef } from 'react'

type Props = {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
  autoFocus?: boolean
  label?: string
}

/** Numeric dimension input — first keystroke replaces the whole value. */
export function DimensionInput({ value, onChange, onSubmit, onCancel, autoFocus, label }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const replaceNext = useRef(true)
  const submitting = useRef(false)

  const handleFocus = () => {
    replaceNext.current = true
    requestAnimationFrame(() => inputRef.current?.select())
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      submitting.current = true
      onSubmit()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
      return
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (replaceNext.current) {
        e.preventDefault()
        replaceNext.current = false
        if (/[0-9.,]/.test(e.key)) {
          onChange(e.key)
        } else {
          onChange('')
        }
        requestAnimationFrame(() => {
          const input = inputRef.current
          if (input) {
            input.selectionStart = input.selectionEnd = input.value.length
          }
        })
      }
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      replaceNext.current = false
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        className="dimension-input"
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => {
          replaceNext.current = false
          onChange(e.target.value)
        }}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (submitting.current) {
            submitting.current = false
            return
          }
          onSubmit()
        }}
      />
      {label && <span className="dimension-step">{label}</span>}
    </>
  )
}
