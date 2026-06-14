import { useRef } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { downloadProject, deserializeProject } from '@/core/persistence'
import type { FillPatternId } from '@/core/fill-patterns'
import { HERSHEY_FONTS } from '@/fonts/hershey'
import { isFillable, MIN_FONT_SIZE_MM, type TextObject, type Tool } from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import {
  clearScene,
  loadProject,
  redo,
  rotateSelection,
  rotatePage,
  setCanvasSize,
  setFillPattern,
  setFatText,
  setFontSize,
  setGridSizeMm,
  setGridSnapEnabled,
  setHideOutline,
  regenerateLabyrinthFill,
  setLineSpacing,
  setTextFont,
  setPatternCircleSize,
  updateTextFat,
  updateTextFont,
  updateTextFontSize,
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
  { id: 'labyrinth', label: 'Labyrinth' },
]

type ToolbarProps = {
  onEditText?: (id: string, position: { x: number; y: number }, content: string, fontSize: number) => void
  onImportPng?: (file: File) => void
}

export function Toolbar({ onEditText, onImportPng }: ToolbarProps) {
  const {
    tool,
    fontSize,
    textFont,
    lineSpacing,
    fatText,
    fillPattern,
    patternSize,
    patternCircleSize,
    patternOffsetX,
    patternOffsetY,
    hideOutline,
    gridSnapEnabled,
    gridSizeMm,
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
  const displayHideOutline = selectedFillable?.fill?.hideOutline ?? hideOutline
  const displayLineSpacing = selectedText?.lineSpacing ?? lineSpacing
  const displayFont = selectedText?.fontFamily ?? textFont
  const displayFat = selectedText?.fat ?? fatText
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pngInputRef = useRef<HTMLInputElement>(null)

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

      <section className="toolbar-section toolbar-group-section">
        <div className="toolbar-section-header">
          <h2>Canvas</h2>
          <div className="toolbar-section-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => rotatePage(-90)}
              title="Rotate page 90° counter-clockwise"
            >
              ↺
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => rotatePage(90)}
              title="Rotate page 90° clockwise"
            >
              ↻
            </button>
          </div>
        </div>
        <select
          className="select-input"
          value={canvasSize}
          onChange={(e) => setCanvasSize(e.target.value as typeof canvasSize)}
        >
          {Object.values(CANVAS_SIZES).map((s) => (
            <option key={s.id} value={s.id}>
              {s.id === canvasSize ? s.label : `${s.label} (${s.widthMm}×${s.heightMm} mm)`}
            </option>
          ))}
        </select>
        <label className="slider-label" style={{ marginTop: '0.5rem' }}>
          <input
            type="checkbox"
            checked={gridSnapEnabled}
            onChange={(e) => setGridSnapEnabled(e.target.checked)}
          />
          Snap to grid
        </label>
        {gridSnapEnabled && (
          <label className="slider-label" style={{ marginTop: '0.35rem' }}>
            Grid size (mm)
            <div className="range-slider-row">
              <input
                type="range"
                min={0.5}
                max={20}
                step={0.5}
                value={gridSizeMm}
                onChange={(e) => setGridSizeMm(parseFloat(e.target.value))}
              />
              <span className="range-slider-value">{gridSizeMm}</span>
            </div>
          </label>
        )}
      </section>

      {(tool === 'text' || selectedText) && (
        <section className="toolbar-section">
          <h2>Text (Hershey)</h2>
          <label className="slider-label">
            Font
            <select
              className="select-input"
              value={displayFont}
              onChange={(e) => {
                const font = e.target.value as typeof displayFont
                if (selectedText) updateTextFont(selectedText.id, font)
                else setTextFont(font)
              }}
            >
              {HERSHEY_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="slider-label">
            Font size (mm)
            <input
              type="range"
              min={MIN_FONT_SIZE_MM}
              max={30}
              step={0.5}
              value={selectedText?.fontSize ?? fontSize}
              onChange={(e) => {
                const value = parseFloat(e.target.value)
                if (selectedText) updateTextFontSize(selectedText.id, value)
                else setFontSize(value)
              }}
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
            Fat text (extra stroke)
          </label>
          <p className="hint">Click canvas to place · Double-click text to edit</p>
        </section>
      )}

      {showFillControls && (
        <section className="toolbar-section toolbar-group-section">
          <div className="fill-pattern-header">
            <h2>Fill pattern</h2>
            {displayFillPattern !== 'none' && (
              <button
                type="button"
                className={`icon-btn ${displayHideOutline ? 'active' : ''}`}
                title="Hide outline (pattern only)"
                onClick={() => setHideOutline(!displayHideOutline)}
              >
                ◻
              </button>
            )}
          </div>
          <div className="fill-pattern-row">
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
            {displayFillPattern === 'labyrinth' && (
              <button
                type="button"
                className="icon-btn"
                title="Regenerate labyrinth"
                onClick={() => regenerateLabyrinthFill()}
              >
                ↻
              </button>
            )}
          </div>
          {displayFillPattern !== 'none' && (
            <div className="fill-pattern-controls">
              <label className="slider-label">
                Pattern spacing (mm)
                <div className="range-slider-row">
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={0.5}
                    value={displayPatternSize}
                    onChange={(e) => setPatternSize(parseFloat(e.target.value))}
                  />
                  <span className="range-slider-value">{displayPatternSize}</span>
                </div>
              </label>
              <PatternOffsetPad
                offsetX={displayOffsetX}
                offsetY={displayOffsetY}
                rangeMm={displayPatternSize * 2}
              />
            </div>
          )}
          {displayFillPattern !== 'none' && displayFillPattern === 'circles' && (
            <label className="slider-label" style={{ marginTop: '0.5rem' }}>
              Circle size (mm)
              <div className="range-slider-row">
                <input
                  type="range"
                  min={0.5}
                  max={10}
                  step={0.25}
                  value={displayCircleSize}
                  onChange={(e) => setPatternCircleSize(parseFloat(e.target.value))}
                />
                <span className="range-slider-value">{displayCircleSize}</span>
              </div>
            </label>
          )}
          {tool === 'polygon' && (
            <p className="hint" style={{ marginTop: '0.35rem' }}>
              Click corners · click first point to close · Ctrl snaps to 0°/45°/90°
            </p>
          )}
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
      </section>

      <section className="toolbar-section">
        <h2>Project</h2>
        <button
          type="button"
          className="action-btn action-btn-icon-text"
          style={{ width: '100%', marginBottom: '0.5rem' }}
          title="Import PNG as pixel art"
          onClick={() => pngInputRef.current?.click()}
        >
          <span className="action-btn-icon" aria-hidden>
            ▦
          </span>
          Import PNG
        </button>
        <div className="btn-row">
          <button
            type="button"
            className="action-btn action-btn-icon-text"
            title="Save project"
            onClick={() => downloadProject(scene, canvasSize, pageRotation)}
          >
            <span className="action-btn-icon" aria-hidden>
              ⤓
            </span>
            Save
          </button>
          <button
            type="button"
            className="action-btn action-btn-icon-text"
            title="Load project"
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="action-btn-icon" aria-hidden>
              ⤒
            </span>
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
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleLoad}
        />
        <input
          ref={pngInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file && onImportPng) onImportPng(file)
            e.target.value = ''
          }}
        />
      </section>

      <section className="toolbar-section toolbar-actions">
        <button className="action-btn" onClick={clearScene}>
          Clear canvas
        </button>
      </section>
    </aside>
  )
}
