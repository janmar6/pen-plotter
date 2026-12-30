import { useEffect, useRef, type ReactNode } from 'react'
import { DIALOG_OVERLAY_CLASS } from '@/hooks/dialog-open'

type Props = {
  onClose: () => void
  children: ReactNode
}

/** Backdrop of every dialog. Escape closes the topmost one; a click outside doesn't, so it can't lose settings. */
export function DialogOverlay({ onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const overlay = ref.current
    // Otherwise the button that opened the dialog keeps the focus, and Enter would press it again.
    if (overlay && !overlay.contains(document.activeElement)) overlay.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      const overlays = document.querySelectorAll(`.${DIALOG_OVERLAY_CLASS}`)
      if (overlays[overlays.length - 1] !== overlay) return
      e.preventDefault()
      e.stopImmediatePropagation()
      closeRef.current()
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => globalThis.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div ref={ref} className={DIALOG_OVERLAY_CLASS} role="dialog" aria-modal="true" tabIndex={-1}>
      {children}
    </div>
  )
}
