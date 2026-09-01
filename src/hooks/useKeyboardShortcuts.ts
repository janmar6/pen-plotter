import { useEffect } from 'react'
import {
  cancelDimensionEdit,
  getState,
  redo,
  removeSelected,
  setGridSnapEnabled,
  setTool,
  undo,
} from '@/store/editor-store'

type ShortcutOptions = {
  onEscape?: () => void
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

export function handleKeyboardShortcut(e: KeyboardEvent, options: ShortcutOptions = {}): void {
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

  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (typing || isDimensionInputTarget(e.target)) return
    e.preventDefault()
    removeSelected()
  }

  if (key === 'g' && !mod && !e.altKey) {
    if (typing) return
    e.preventDefault()
    setGridSnapEnabled(!getState().gridSnapEnabled)
  }
}

export function useKeyboardShortcuts(options: ShortcutOptions = {}) {
  const { onEscape } = options

  useEffect(() => {
    const handler = (e: KeyboardEvent) => handleKeyboardShortcut(e, { onEscape })
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [onEscape])
}
