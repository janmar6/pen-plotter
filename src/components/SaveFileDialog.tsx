import { useEffect, useRef, useState } from 'react'
import { cleanFileName } from '@/core/file-name'
import { DialogOverlay } from './DialogOverlay'

type Props = {
  title: string
  initialName: string
  extension: string
  onSave: (name: string) => void
  onCancel: () => void
}

export function SaveFileDialog({ title, initialName, extension, onSave, onCancel }: Props) {
  const [name, setName] = useState(initialName)
  const inputRef = useRef<HTMLInputElement>(null)
  const cleaned = cleanFileName(name)

  useEffect(() => inputRef.current?.select(), [])

  return (
    <DialogOverlay onClose={onCancel}>
      <form
        className="text-dialog save-dialog"
        onSubmit={(e) => {
          e.preventDefault()
          if (cleaned) onSave(cleaned)
        }}
      >
        <h3>{title}</h3>
        <label className="save-dialog-name">
          <input
            ref={inputRef}
            type="text"
            aria-label="File name"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          <span>{extension}</span>
        </label>
        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!cleaned}>
            Save
          </button>
        </div>
      </form>
    </DialogOverlay>
  )
}
