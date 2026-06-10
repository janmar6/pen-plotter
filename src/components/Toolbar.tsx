import { useRef } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { downloadProject, deserializeProject } from '@/core/persistence'
import type { TextObject, Tool } from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import {
  clearScene,
  loadProject,
  redo,
  removeSelected,
  rotateSelection,
  rotatePage,
  setCanvasSize,
  setFontSize,
  setTool,
  undo,
} from '@/store/editor-store'

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'select', label: 'Select', icon: '↖' },
  { id: 'line', label: 'Line', icon: '╱' },
  { id: 'circle', label: 'Circle', icon: '○' },
  { id: 'rectangle', label: 'Rect', icon: '▭' },
  { id: 'freehand', label: 'Freehand', icon: '✎' },
  { id: 'text', label: 'Text', icon: 'T' },
]

type ToolbarProps = {
  onEditText?: (id: string, position: { x: number; y: number }, content: string, fontSize: number) => void
}

export function Toolbar({ onEditText }: ToolbarProps) {
  const { tool, fontSize, canvasSize, pageRotation, selectedIds, canUndo, canRedo, scene } =
    useEditorStore()
  const selectedText: TextObject | undefined =
    selectedIds.length === 1
      ? (scene.objects.find((o) => o.id === selectedIds[0] && o.type === 'text') as TextObject | undefined)
      : undefined
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleLoad = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const result = deserializeProject(reader.result as string)
      if (result) {
        loadProject(result.scene, result.canvasSize, result.pageRotation)
      } else {
        alert('Could not load project file.')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  return (
    <aside className="toolbar">
      <h1 className="toolbar-title">Pen Plotter</h1>

      <section className="toolbar-section">
        <h2>Tools</h2>
        <div className="tool-grid">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`tool-btn ${tool === t.id ? 'active' : ''}`}
              onClick={() => setTool(t.id)}
              title={t.label}
            >
              <span className="tool-icon">{t.icon}</span>
              <span className="tool-label">{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="toolbar-section">
        <h2>Canvas</h2>
        <select
          className="select-input"
          value={canvasSize}
          onChange={(e) => setCanvasSize(e.target.value as typeof canvasSize)}
        >
          {Object.values(CANVAS_SIZES).map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({s.widthMm}×{s.heightMm} mm)
            </option>
          ))}
        </select>
        <p className="hint" style={{ marginTop: '0.35rem' }}>
          Page rotation: <strong>{pageRotation}°</strong>
        </p>
        <div className="btn-row" style={{ marginTop: '0.5rem' }}>
          <button
            className="action-btn"
            onClick={() => rotatePage(-90)}
            title="Rotate page 90° counter-clockwise (content turns with page)"
          >
            ↺ Page left
          </button>
          <button
            className="action-btn"
            onClick={() => rotatePage(90)}
            title="Rotate page 90° clockwise (content turns with page)"
          >
            ↻ Page right
          </button>
        </div>
        <p className="hint">Rotate page to landscape, upside-down, etc.</p>
      </section>

      {tool === 'text' && (
        <section className="toolbar-section">
          <h2>Text (Hershey)</h2>
          <label className="slider-label">
            Font size (mm)
            <input
              type="range"
              min={3}
              max={30}
              step={1}
              value={fontSize}
              onChange={(e) => setFontSize(parseFloat(e.target.value))}
            />
            <span>{fontSize}</span>
          </label>
          <p className="hint">Click canvas to place · Double-click text to edit</p>
        </section>
      )}

      <section className="toolbar-section">
        <h2>Edit</h2>
        <div className="btn-row">
          <button className="action-btn" onClick={undo} disabled={!canUndo} title="Ctrl+Z">
            Undo
          </button>
          <button className="action-btn" onClick={redo} disabled={!canRedo} title="Ctrl+Shift+Z">
            Redo
          </button>
        </div>
        {selectedText && onEditText && (
          <button
            className="action-btn"
            style={{ marginTop: '0.5rem', width: '100%' }}
            onClick={() =>
              onEditText(selectedText.id, selectedText.position, selectedText.content, selectedText.fontSize)
            }
          >
            Edit text
          </button>
        )}
        {selectedIds.length > 0 && (
          <div className="btn-row" style={{ marginTop: '0.5rem' }}>
            <button
              className="action-btn"
              onClick={() => rotateSelection(-90)}
              title="Rotate selection 90° counter-clockwise"
            >
              ↺ Selection
            </button>
            <button
              className="action-btn"
              onClick={() => rotateSelection(90)}
              title="Rotate selection 90° clockwise"
            >
              ↻ Selection
            </button>
          </div>
        )}
        <p className="hint">Ctrl+click select · Space+drag pan · Scroll zoom</p>
      </section>

      <section className="toolbar-section">
        <h2>Project</h2>
        <div className="btn-row">
          <button
            className="action-btn"
            onClick={() => downloadProject(scene, canvasSize, pageRotation)}
          >
            Save
          </button>
          <button className="action-btn" onClick={() => fileInputRef.current?.click()}>
            Load
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleLoad}
        />
      </section>

      <section className="toolbar-section toolbar-actions">
        {selectedIds.length > 0 && (
          <button className="action-btn danger" onClick={removeSelected}>
            Delete selected ({selectedIds.length})
          </button>
        )}
        <button className="action-btn" onClick={clearScene}>
          Clear canvas
        </button>
      </section>
    </aside>
  )
}
