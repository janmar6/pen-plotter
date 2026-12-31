import { useEffect } from 'react'
import { isDialogOpen } from './dialog-open'
import {
  addCopies,
  applyTranslateSelection,
  beginGesture,
  cancelDimensionEdit,
  endGesture,
  getSelectedObjects,
  getState,
  redo,
  removeSelected,
  selectAll,
  setGridSnapEnabled,
  setTool,
  undo,
} from '@/store/editor-store'

type ShortcutOptions = {
  onEscape?: () => void
  onFitPage?: () => void
}

const NUDGE_MM = 1
const NUDGE_FAR_MM = 10
const NUDGES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

let nudging = false

/** Holding an arrow key down is one undo step. */
function stopNudging() {
  if (!nudging) return
  nudging = false
  endGesture()
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.closest('.text-dialog-input')) return true

  const tag = target.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type
    return type === 'text' || type === 'number' || type === 'search' || type === 'password'
  }
  return false
}

function isDimensionInputTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('.dimension-input')
}

function handleKeyboardShortcut(e: KeyboardEvent, options: ShortcutOptions = {}): void {
  if (isDialogOpen()) return
  const nudge = NUDGES[e.key]
  if (!nudge) stopNudging()
  const typing = isTextEntryTarget(e.target)

  if (e.key === 'Escape') {
    if (typing) return
    e.preventDefault()
    cancelDimensionEdit()
    setTool('select')
    options.onEscape?.()
    return
  }

  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()

  if (mod && key === 'z' && !e.shiftKey) {
    if (typing) return
    e.preventDefault()
    undo()
    return
  }

  if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
    if (typing) return
    e.preventDefault()
    redo()
    return
  }

  if (mod && key === 'a' && !e.shiftKey) {
    if (typing) return
    e.preventDefault()
    selectAll()
    return
  }

  if (mod && key === 'd' && !e.shiftKey) {
    if (typing) return
    e.preventDefault()
    addCopies(getSelectedObjects())
    return
  }

  if (nudge && !mod && !e.altKey) {
    // Sliders use the arrow keys too.
    if (typing || (e.target instanceof HTMLElement && e.target.closest('input'))) return
    const { selectedIds, gridSnapEnabled, gridSizeMm } = getState()
    if (selectedIds.length === 0) return
    e.preventDefault()
    if (!nudging) {
      nudging = true
      beginGesture()
    }
    const step = e.shiftKey ? NUDGE_FAR_MM : gridSnapEnabled ? gridSizeMm : NUDGE_MM
    applyTranslateSelection(nudge[0] * step, nudge[1] * step)
    return
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (typing || isDimensionInputTarget(e.target)) return
    e.preventDefault()
    removeSelected()
  }

  if (key === 'g' && !mod && !e.altKey) {
    if (typing) return
    e.preventDefault()
    setGridSnapEnabled(!getState().gridSnapEnabled)
    return
  }

  if (key === 'e' && !mod && !e.altKey) {
    if (typing) return
    e.preventDefault()
    setTool('eraser')
    return
  }

  if (key === 'f' && !mod && !e.altKey) {
    if (typing) return
    e.preventDefault()
    options.onFitPage?.()
  }
}

export function useKeyboardShortcuts(options: ShortcutOptions = {}) {
  const { onEscape, onFitPage } = options

  useEffect(() => {
    const handler = (e: KeyboardEvent) => handleKeyboardShortcut(e, { onEscape, onFitPage })
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key in NUDGES) stopNudging()
    }
    window.addEventListener('keydown', handler, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('mousedown', stopNudging, true)
    window.addEventListener('blur', stopNudging)
    return () => {
      stopNudging()
      window.removeEventListener('keydown', handler, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('mousedown', stopNudging, true)
      window.removeEventListener('blur', stopNudging)
    }
  }, [onEscape, onFitPage])
}
