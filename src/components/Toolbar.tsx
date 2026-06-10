import { useRef } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { downloadProject, deserializeProject } from '@/core/persistence'
import type { FillPatternId } from '@/core/fill-patterns'
import { isFillable, MIN_FONT_SIZE_MM, type TextObject, type Tool } from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import {
  clearScene,
  loadProject,
  redo,
  removeSelected,
  rotateSelection,
  rotatePage,
  setCanvasSize,
  setFillPattern,
  setFatText,
  setFontSize,
  setLineSpacing,
  setPatternCircleSize,
  updateTextFat,
  setPatternSize,
  setTool,
  undo,
  updateTextLineSpacing,
} from '@/store/editor-store'
import { PatternOffsetPad } from './PatternOffsetPad'

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'select', label: 'Select', icon: '↖' },
  { id: 'line', label: 'Line', icon: '╱' },
  { id: 'circle', label: 'Circle', icon: '○' },
  { id: 'rectangle', label: 'Rect', icon: '▭' },
  { id: 'polygon', label: 'Polygon', icon: '⬡' },
  { id: 'freehand', label: 'Freehand', icon: '✎' },
  { id: 'text', label: 'Text', icon: 'T' },
]

const FILL_PATTERNS: { id: FillPatternId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'dots', label: 'Dots' },
  { id: 'hex', label: 'Hex dots' },
  { id: 'hexLines', label: 'Hex lines' },
  { id: 'square', label: 'Square grid' },
  { id: 'circles', label: 'Circles' },
]

type ToolbarProps = {
  onEditText?: (id: string, position: { x: number; y: number }, content: string, fontSize: number) => void
}

export function Toolbar({ onEditText }: ToolbarProps) {
  const {
    tool,
    fontSize,
    lineSpacing,
    fatText,
    fillPattern,
    patternSize,
    patternCircleSize,
    patternOffsetX,
    patternOffsetY,
    canvasSize,
    pageRotation,
    selectedIds,
    canUndo,
    canRedo,
    scene,
  } = useEditorStore()
  const selectedObject =
    selectedIds.length === 1 ? scene.objects.find((o) => o.id === selectedIds[0]) : undefined
  const selectedText =
    selectedObject?.type === 'text' ? (selectedObject as TextObject) : undefined
  const selectedFillable = selectedObject && isFillable(selectedObject) ? selectedObject : undefined
  const showFillControls =
    tool === 'circle' || tool === 'rectangle' || tool === 'polygon' || !!selectedFillable
  const displayFillPattern = selectedFillable?.fill?.pattern ?? fillPattern
  const displayPatternSize = selectedFillable?.fill?.sizeMm ?? patternSize
  const displayCircleSize = selectedFillable?.fill?.circleSizeMm ?? patternCircleSize
  const displayOffsetX = selectedFillable?.fill?.offsetX ?? patternOffsetX
  const displayOffsetY = selectedFillable?.fill?.offsetY ?? patternOffsetY
  const displayLineSpacing = selectedText?.lineSpacing ?? lineSpacing
  const displayFat = selectedText?.fat ?? fatText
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

      {(tool === 'text' || selectedText) && (
        <section className="toolbar-section">
          <h2>Text (Hershey)</h2>
          <label className="slider-label">
            Font size (mm)
            <input
              type="range"
              min={MIN_FONT_SIZE_MM}
              max={30}
              step={0.5}
              value={selectedText?.fontSize ?? fontSize}
              onChange={(e) => setFontSize(parseFloat(e.target.value))}
              disabled={!!selectedText}
            />
            <span>{selectedText?.fontSize ?? fontSize}</span>
          </label>
          <label className="slider-label">
            Line spacing (×)
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={displayLineSpacing}
              onChange={(e) => {
                const value = parseFloat(e.target.value)
                if (selectedText) updateTextLineSpacing(selectedText.id, value)
                else setLineSpacing(value)
              }}
            />
            <span>{displayLineSpacing.toFixed(2)}</span>
          </label>
          <label className="slider-label" style={{ marginTop: '0.35rem' }}>
            <input
              type="checkbox"
              checked={displayFat}
              onChange={(e) => {
                const fat = e.target.checked
                if (selectedText) updateTextFat(selectedText.id, fat)
                else setFatText(fat)
              }}
            />
            Fat text (double stroke)
          </label>
          <p className="hint">Click canvas to place · Double-click text to edit</p>
        </section>
      )}

      {showFillControls && (
        <section className="toolbar-section">
          <h2>Fill pattern</h2>
          <select
            className="select-input"
            value={displayFillPattern}
            onChange={(e) => setFillPattern(e.target.value as FillPatternId)}
          >
            {FILL_PATTERNS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {displayFillPattern !== 'none' && (
            <label className="slider-label" style={{ marginTop: '0.5rem' }}>
              Pattern spacing (mm)
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={displayPatternSize}
                onChange={(e) => setPatternSize(parseFloat(e.target.value))}
              />
              <span>{displayPatternSize}</span>
            </label>
          )}
          {displayFillPattern === 'circles' && (
            <label className="slider-label" style={{ marginTop: '0.5rem' }}>
              Circle size (mm)
              <input
                type="range"
                min={0.5}
                max={10}
                step={0.25}
                value={displayCircleSize}
                onChange={(e) => setPatternCircleSize(parseFloat(e.target.value))}
              />
              <span>{displayCircleSize}</span>
            </label>
          )}
          {displayFillPattern !== 'none' && (
            <PatternOffsetPad
              offsetX={displayOffsetX}
              offsetY={displayOffsetY}
              rangeMm={displayPatternSize * 2}
            />
          )}
          <p className="hint">
            {tool === 'polygon'
              ? 'Click corners · click first point to close'
              : 'Applies to circle, rect, polygon'}
          </p>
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
        <button
          className="action-btn primary-export"
          style={{ marginTop: '0.5rem', width: '100%' }}
          disabled={scene.objects.length === 0}
          onClick={() => {
            const { gcode, plan } = compileSceneToGcode(scene, canvasSize, pageRotation)
            if (plan.warnings.length > 0) {
              const proceed = window.confirm(
                `Export warnings:\n\n${plan.warnings.join('\n')}\n\nExport G-code anyway?`,
              )
              if (!proceed) return
            }
            const paper = CANVAS_SIZES[canvasSize].label.toLowerCase()
            downloadGcode(gcode, `plot-${paper}.gcode`)
          }}
        >
          Export G-code
        </button>
        <p className="hint">Tape paper top-right corner of bed · flush, no gap</p>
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
