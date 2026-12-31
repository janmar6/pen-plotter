import { beforeEach, describe, expect, it } from 'vitest'
import { addObject, eraseAlong, getState, redo, restoreProject, selectObjects, setTool, undo } from '../editor-store'

const across = { points: [{ x: 50, y: -10 }, { x: 50, y: 60 }], radius: 2 }
const ids = () => getState().scene.objects.map((o) => o.id)

describe('erasing with a selection', () => {
  beforeEach(() => {
    const { scene, canvasSize } = getState()
    restoreProject({ ...scene, objects: [] }, canvasSize, 0, null)
    for (const y of [10, 20]) addObject({ type: 'line', start: { x: 0, y }, end: { x: 100, y } })
    setTool('line')
  })

  it('only takes from what is selected, and keeps every piece selected', () => {
    const [first, second] = ids()
    selectObjects([first])
    setTool('eraser')
    expect(getState().selectedIds).toEqual([first])
    eraseAlong(across)
    expect(ids()).toHaveLength(3)
    expect(ids()).toContain(second)
    expect(getState().selectedIds).toHaveLength(2)
    expect(getState().selectedIds).not.toContain(second)
    undo()
    expect(getState().selectedIds).toEqual([first])
    redo()
    expect(getState().selectedIds).toHaveLength(2)
    setTool('select')
    expect(getState().selectedIds).toHaveLength(2)
  })

  it('takes from everything without one', () => {
    setTool('eraser')
    eraseAlong(across)
    expect(ids()).toHaveLength(4)
    expect(getState().selectedIds).toEqual([])
    undo()
    expect(ids()).toHaveLength(2)
    expect(getState().selectedIds).toEqual([])
  })
})
