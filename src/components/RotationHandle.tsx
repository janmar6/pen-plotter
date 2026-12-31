import { useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { MOD_KEY } from '@/core/shortcut-label'
import {
  applyRotationDelta,
  getObjectPivot,
  getObjectRotation,
  getRotationHandleAnchor,
  snapRotation,
} from '@/core/geometry'
import type { Drawable } from '@/core/scene-model'
import { beginGesture, endGesture, updateObjectLive } from '@/store/editor-store'
import { mmToScreen, PINCH_EVENT, screenToMm } from './canvas-utils'

type Props = {
  object: Drawable
  zoom: number
  pan: { x: number; y: number }
  containerRect: DOMRect
}

export function RotationHandle({ object, zoom, pan, containerRect }: Props) {
  const snapshot = useRef<Drawable | null>(null)
  const startPointerAngle = useRef(0)
  const baseRotation = useRef(0)

  const anchor = getRotationHandleAnchor(object)

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      e.stopPropagation()

      snapshot.current = structuredClone(object)
      baseRotation.current = getObjectRotation(object)
      const pivot = getObjectPivot(object)
      const mm = screenToMm(e.clientX, e.clientY, containerRect, pan, zoom)
      startPointerAngle.current = Math.atan2(mm.y - pivot.y, mm.x - pivot.x)

      beginGesture()

      const onMove = (ev: PointerEvent) => {
        const snap = snapshot.current
        if (!snap) return

        const pointer = screenToMm(ev.clientX, ev.clientY, containerRect, pan, zoom)
        const angle = Math.atan2(pointer.y - pivot.y, pointer.x - pivot.x)
        let deltaDeg = ((angle - startPointerAngle.current) * 180) / Math.PI

        if (ev.ctrlKey || ev.metaKey) {
          const target = baseRotation.current + deltaDeg
          deltaDeg = snapRotation(target) - baseRotation.current
        }

        updateObjectLive(snap.id, applyRotationDelta(snap, pivot, deltaDeg))
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        window.removeEventListener(PINCH_EVENT, onUp)
        snapshot.current = null
        endGesture()
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      window.addEventListener(PINCH_EVENT, onUp)
    },
    [object, containerRect, pan, zoom],
  )

  if (!anchor) return null

  const screen = mmToScreen(anchor.x, anchor.y, containerRect, pan, zoom)

  return createPortal(
    <button
      type="button"
      className="rotation-handle"
      style={{ left: screen.left, top: screen.top }}
      title={`Rotate (${MOD_KEY}: snap 45°)`}
      onPointerDown={onPointerDown}
    />,
    document.body,
  )
}
