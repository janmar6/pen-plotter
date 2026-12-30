import { useEffect, useRef } from 'react'
import { DialogOverlay } from './DialogOverlay'

type Props = {
  title: string
  message: string
  yesLabel: string
  noLabel?: string
  onYes: () => void
  onNo?: () => void
  onCancel: () => void
}

export function ConfirmDialog({ title, message, yesLabel, noLabel, onYes, onNo, onCancel }: Props) {
  const yesRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    yesRef.current?.focus()
  }, [])

  return (
    <DialogOverlay onClose={onCancel}>
      <div className="text-dialog">
        <h3>{title}</h3>
        <p className="text-dialog-pos">{message}</p>
        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          {noLabel && (
            <button type="button" onClick={onNo}>
              {noLabel}
            </button>
          )}
          <button type="button" className="primary" ref={yesRef} onClick={onYes}>
            {yesLabel}
          </button>
        </div>
      </div>
    </DialogOverlay>
  )
}
