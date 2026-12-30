import { useEffect, useRef, useState } from 'react'
import { shortcutLabel } from '@/core/shortcut-label'
import type { Point } from '@/core/scene-model'
import { DialogOverlay } from './DialogOverlay'

export type TextDialogState =
  | { mode: 'place'; position: Point }
  | { mode: 'edit'; id: string; position: Point; content: string; fontSize: number }
  | null

type Props = {
  state: TextDialogState
  fontSize: number
  onConfirmPlace: (position: Point, text: string) => void
  onConfirmEdit: (id: string, text: string) => void
  onCancel: () => void
}

export function TextDialog({
  state,
  fontSize,
  onConfirmPlace,
  onConfirmEdit,
  onCancel,
}: Props) {
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!state) return
    setText(state.mode === 'edit' ? state.content : '')
    const focusInput = () => {
      inputRef.current?.focus()
      if (state.mode === 'place') {
        inputRef.current?.select()
      } else {
        inputRef.current?.setSelectionRange(inputRef.current.value.length, inputRef.current.value.length)
      }
    }
    requestAnimationFrame(focusInput)
    const timer = window.setTimeout(focusInput, 0)
    return () => window.clearTimeout(timer)
  }, [state])

  if (!state) return null

  const displayFontSize = state.mode === 'edit' ? state.fontSize : fontSize

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) {
      onCancel()
      return
    }
    if (state.mode === 'place') {
      onConfirmPlace(state.position, text)
    } else {
      onConfirmEdit(state.id, text)
    }
    onCancel()
  }

  const submitFromKeyboard = () => {
    if (!text.trim()) {
      onCancel()
      return
    }
    if (state.mode === 'place') {
      onConfirmPlace(state.position, text)
    } else {
      onConfirmEdit(state.id, text)
    }
    onCancel()
  }

  return (
    <DialogOverlay onClose={onCancel}>
      <form className="text-dialog text-entry-dialog" onSubmit={handleSubmit}>
        <h3>{state.mode === 'edit' ? 'Edit text' : 'Place text'}</h3>
        <p className="text-dialog-pos">
          {state.mode === 'edit'
            ? `${displayFontSize} mm`
            : `Position: ${state.position.x.toFixed(1)}, ${state.position.y.toFixed(1)} mm · Size ${displayFontSize} mm`}
          <span className="keyboard-hint">
            {state.mode === 'edit'
              ? ` · Enter for new lines · ${shortcutLabel('Enter')} to update`
              : ` · ${shortcutLabel('Enter')} to place`}
          </span>
        </p>
        <textarea
          ref={inputRef}
          className="text-dialog-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              submitFromKeyboard()
            }
          }}
          placeholder="Enter text…"
          rows={14}
          autoFocus
        />
        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            {state.mode === 'edit' ? 'Update' : 'Place'}
          </button>
        </div>
      </form>
    </DialogOverlay>
  )
}
