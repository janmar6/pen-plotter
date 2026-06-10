import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  distance,
  formatMmNumber,
  normalizeRectangle,
  parseMmInput,
  setLineLength,
  setRectangleSize,
} from '@/core/geometry'
import type { DimensionEdit } from '@/store/editor-store'
import {
  cancelDimensionEdit,
  commitDimensionEdit,
  updateDimensionEdit,
} from '@/store/editor-store'
import { mmToScreen } from './canvas-utils'
import { DimensionInput } from './DimensionInput'

type Props = {
  edit: DimensionEdit
  zoom: number
  pan: { x: number; y: number }
  containerRect: DOMRect
}

function getAnchor(
  edit: DimensionEdit,
  step: 'width' | 'height' | 'single',
): { x: number; y: number } {
  switch (edit.type) {
    case 'line':
      return {
        x: (edit.start.x + edit.end.x) / 2,
        y: (edit.start.y + edit.end.y) / 2 - 5,
      }
    case 'circle':
      return { x: edit.center.x, y: edit.center.y - edit.radius - 5 }
    case 'rectangle': {
      const rect = normalizeRectangle(edit.corner1, edit.corner2)
      if (step === 'width') {
        return { x: rect.x + rect.width / 2, y: rect.y - 5 }
      }
      return { x: rect.x - 6, y: rect.y + rect.height / 2 }
    }
  }
}

export function DimensionOverlay({ edit, zoom, pan, containerRect }: Props) {
  const [step, setStep] = useState<'width' | 'height' | 'single'>(
    edit.type === 'rectangle' ? 'width' : 'single',
  )
  const [inputValue, setInputValue] = useState('')

  const syncInput = () => {
    switch (edit.type) {
      case 'line':
        setInputValue(formatMmNumber(distance(edit.start, edit.end)))
        break
      case 'circle':
        setInputValue(formatMmNumber(edit.radius * 2))
        break
      case 'rectangle': {
        const rect = normalizeRectangle(edit.corner1, edit.corner2)
        setInputValue(formatMmNumber(step === 'width' ? rect.width : rect.height))
        break
      }
    }
  }

  useEffect(() => {
    syncInput()
  }, [edit, step])

  const applyValue = (raw: string): boolean => {
    const value = parseMmInput(raw)
    if (value === null) return false

    switch (edit.type) {
      case 'line':
        updateDimensionEdit({ ...edit, end: setLineLength(edit.start, edit.end, value) })
        return true
      case 'circle':
        updateDimensionEdit({ ...edit, radius: value / 2 })
        return true
      case 'rectangle': {
        const rect = normalizeRectangle(edit.corner1, edit.corner2)
        const w = step === 'width' ? value : rect.width
        const h = step === 'height' ? value : rect.height
        const sized = setRectangleSize(edit.corner1, edit.corner2, w, h)
        updateDimensionEdit({
          ...edit,
          corner2: { x: sized.x + sized.width, y: sized.y + sized.height },
        })
        return true
      }
    }
  }

  const handleSubmit = () => {
    const value = parseMmInput(inputValue)

    if (edit.type === 'rectangle' && step === 'width' && value !== null) {
      const rect = normalizeRectangle(edit.corner1, edit.corner2)
      const sized = setRectangleSize(edit.corner1, edit.corner2, value, rect.height)
      updateDimensionEdit({
        ...edit,
        corner2: { x: sized.x + sized.width, y: sized.y + sized.height },
      })
      setStep('height')
      setInputValue(formatMmNumber(sized.height))
      return
    }

    if (applyValue(inputValue)) {
      commitDimensionEdit()
    } else {
      commitDimensionEdit()
    }
  }

  const anchor = getAnchor(edit, step)
  const screen = mmToScreen(anchor.x, anchor.y, containerRect, pan, zoom)

  return createPortal(
    <div
      className="dimension-overlay"
      style={{ left: screen.left, top: screen.top }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <DimensionInput
        key={edit.type === 'rectangle' ? step : 'single'}
        value={inputValue}
        onChange={setInputValue}
        onSubmit={handleSubmit}
        onCancel={cancelDimensionEdit}
        autoFocus
        label={edit.type === 'rectangle' ? (step === 'width' ? 'W' : 'H') : undefined}
      />
    </div>,
    document.body,
  )
}
