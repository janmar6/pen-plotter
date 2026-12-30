import type { Drawable } from '@/core/scene-model'
import { addCopies, addObject, getDefaultFill, getSelectedObjects, removeSelected, rotateSelection, selectAfterDrawing, selectAll, setDraft, type DraftShape } from '@/store/editor-store'

type Props = {
  draft: DraftShape | null
  selected: Drawable[]
  /** Opens what a double tap would; missing when there is nothing to edit. */
  onEdit?: () => void
  /** While on, tapping adds to the selection. */
  isAdding: boolean
  onAdding: (isAdding: boolean) => void
}

/** What the keyboard does on a computer: deleting, copying, finishing a shape. */
export function TouchActions({ draft, selected, onEdit, isAdding, onAdding }: Props) {
  if (draft?.type === 'polygon' || draft?.type === 'polylinePath') {
    const { points } = draft
    const isPolygon = draft.type === 'polygon'
    const finish = () => {
      addObject(isPolygon ? { type: 'polygon', points, fill: getDefaultFill() } : { type: 'polyline', points })
      selectAfterDrawing()
    }
    const back = () => {
      const rest = points.slice(0, -1)
      setDraft(rest.length > 0 ? { ...draft, points: rest, cursor: rest[rest.length - 1] } : null)
    }
    return (
      <div className="touch-actions" role="toolbar" aria-label="Shape">
        <button type="button" className="primary" disabled={points.length < (isPolygon ? 3 : 2)} onClick={finish}>
          Finish
        </button>
        <button type="button" onClick={back}>
          Undo point
        </button>
        <button type="button" onClick={() => setDraft(null)}>
          Cancel
        </button>
      </div>
    )
  }

  if (selected.length === 0) return null
  return (
    <div className="touch-actions" role="toolbar" aria-label="Selection">
      {onEdit && (
        <button type="button" className="primary" onClick={onEdit}>
          Edit
        </button>
      )}
      <button type="button" aria-label="Rotate 90° clockwise" onClick={() => rotateSelection(90)}>
        ↻ 90°
      </button>
      <button type="button" onClick={() => addCopies(getSelectedObjects())}>
        Copy
      </button>
      <button type="button" className={isAdding ? 'active' : ''} aria-pressed={isAdding} onClick={() => onAdding(!isAdding)}>
        + Select
      </button>
      {isAdding && (
        <button type="button" onClick={selectAll}>
          All
        </button>
      )}
      <button type="button" className="danger" onClick={removeSelected}>
        Delete
      </button>
    </div>
  )
}
