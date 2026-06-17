import { useRef, useState } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { DEFAULT_GRID_SIZE_MM } from '@/core/geometry'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { downloadProject, deserializeProject } from '@/core/persistence'
import { DEFAULT_CIRCLE_SIZE_MM, DEFAULT_PATTERN_SIZE_MM, type FillPatternId } from '@/core/fill-patterns'
import { HERSHEY_FONTS } from '@/fonts/hershey'
import {
  isFillable,
  MIN_FONT_SIZE_MM,
  DEFAULT_LINE_SPACING,
  type TextObject,
  type Tool,
} from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import {
  clearScene,
  loadProject,
  redo,
  rotateSelection,
  rotatePage,
  setCanvasSize,
  setFillPattern,
  setFontSize,
  setGridSizeMm,
  setGridSnapEnabled,
  setHideOutline,
  regenerateLabyrinthFill,
  setLineSpacing,
  setTextFont,
  setPatternCircleSize,
  updateTextFont,
  updateTextFontSize,
  setPatternSize,
  setTool,
  undo,
  updateTextLineSpacing,
} from '@/store/editor-store'
import { PatternOffsetPad } from './PatternOffsetPad'
import { RetroCanvasIcon, RetroFileIcon, RetroImageIcon } from './RetroIcons'
import { SliderRow } from './SliderRow'
import { useColorScheme } from '@/hooks/useColorScheme'
import type { ColorSchemePreference } from '@/color-scheme'

const DEFAULT_FONT_SIZE_MM = 4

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

const THEME_OPTIONS: { id: ColorSchemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

type SidebarTab = 'file' | 'canvas'

type ToolbarProps = {
  onEditText?: (id: string, position: { x: number; y: number }, content: string, fontSize: number) => void
  onImportPng?: (file: File) => void
}

export function Toolbar({ onEditText, onImportPng }: ToolbarProps) {
  const [openTab, setOpenTab] = useState<SidebarTab | null>('file')
  const { preference: themePreference, setPreference: setThemePreference } = useColorScheme()

  const toggleTab = (next: SidebarTab) => {
    setOpenTab((current) => (current === next ? null : next))
  }
  const {
    tool,
    fontSize,
    textFont,
    lineSpacing,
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
  const displayFontSize = selectedText?.fontSize ?? fontSize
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
      <header className="toolbar-brand">
        <h1 className="toolbar-title">
          <span className="toolbar-title-accent">Pen</span> Plotter
        </h1>
        <p className="toolbar-tagline">draw · plot · print</p>
      </header>

      <div className="toolbar-tab-group">
        <div className={`toolbar-tabs ${openTab ? 'panel-open' : ''}`} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={openTab === 'file'}
            aria-expanded={openTab === 'file'}
            className={`toolbar-tab ${openTab === 'file' ? 'active' : ''}`}
            onClick={() => toggleTab('file')}
          >
            <RetroFileIcon size={14} />
            File
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={openTab === 'canvas'}
            aria-expanded={openTab === 'canvas'}
            className={`toolbar-tab ${openTab === 'canvas' ? 'active' : ''}`}
            onClick={() => toggleTab('canvas')}
          >
            <RetroCanvasIcon size={14} />
            Canvas
          </button>
        </div>

        {openTab === 'file' && (
          <section className="toolbar-tab-panel toolbar-group-section" role="tabpanel">
            <div className="btn-row">
            <button className="action-btn" onClick={undo} disabled={!canUndo} title="Ctrl+Z">
              ↶ Undo
            </button>
            <button className="action-btn" onClick={redo} disabled={!canRedo} title="Ctrl+Shift+Z">
              ↷ Redo
            </button>
          </div>
          <div className="btn-row" style={{ marginTop: '0.4rem' }}>
            <button
              type="button"
              className="action-btn action-btn-icon-text"
              title="Save project"
              onClick={() => downloadProject(scene, canvasSize, pageRotation)}
            >
              <RetroFileIcon size={13} />
              Save
            </button>
            <button
              type="button"
              className="action-btn action-btn-icon-text"
              title="Load project"
              onClick={() => fileInputRef.current?.click()}
            >
              <span aria-hidden>⤒</span>
              Load
            </button>
          </div>
          <button
            className="action-btn primary-export"
            style={{ marginTop: '0.4rem', width: '100%' }}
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
          <button className="action-btn danger" style={{ marginTop: '0.4rem', width: '100%' }} onClick={clearScene}>
            Clear canvas
          </button>
          </section>
        )}

        {openTab === 'canvas' && (
          <section className="toolbar-tab-panel toolbar-group-section" role="tabpanel">
            <div className="toolbar-fields">
              <div className="toolbar-section-header">
                <h2>Paper</h2>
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
              <label className="slider-label slider-label-check">
                <input
                  type="checkbox"
                  checked={gridSnapEnabled}
                  onChange={(e) => setGridSnapEnabled(e.target.checked)}
                />
                Snap to grid
              </label>
              <SliderRow
                label="Grid size (mm)"
                min={0.5}
                max={20}
                step={0.5}
                value={gridSizeMm}
                onChange={setGridSizeMm}
                onReset={() => setGridSizeMm(DEFAULT_GRID_SIZE_MM)}
              />
              <div className="toolbar-field">
                <span className="toolbar-field-label">Theme</span>
                <div className="theme-toggle-row">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`theme-toggle-btn ${themePreference === opt.id ? 'active' : ''}`}
                      onClick={() => setThemePreference(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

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
          <button
            type="button"
            className="tool-btn tool-btn-import"
            title="Import PNG"
            onClick={() => pngInputRef.current?.click()}
          >
            <span className="tool-icon tool-icon-svg">
              <RetroImageIcon size={18} />
            </span>
            <span className="tool-label">Import</span>
          </button>
        </div>
      </section>

      {(tool === 'text' || selectedText) && (
        <section className="toolbar-section toolbar-group-section">
          <h2>Text (Hershey)</h2>
          <div className="toolbar-fields">
            <div className="toolbar-field">
              <span className="toolbar-field-label">Font</span>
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
            </div>
            <SliderRow
              label="Font size (mm)"
              min={MIN_FONT_SIZE_MM}
              max={30}
              step={0.5}
              value={displayFontSize}
              onChange={(value) => {
                if (selectedText) updateTextFontSize(selectedText.id, value)
                else setFontSize(value)
              }}
              onReset={() => {
                if (selectedText) updateTextFontSize(selectedText.id, DEFAULT_FONT_SIZE_MM)
                else setFontSize(DEFAULT_FONT_SIZE_MM)
              }}
            />
            <SliderRow
              label="Line spacing (×)"
              min={1}
              max={3}
              step={0.05}
              value={displayLineSpacing}
              onChange={(value) => {
                if (selectedText) updateTextLineSpacing(selectedText.id, value)
                else setLineSpacing(value)
              }}
              onReset={() => {
                if (selectedText) updateTextLineSpacing(selectedText.id, DEFAULT_LINE_SPACING)
                else setLineSpacing(DEFAULT_LINE_SPACING)
              }}
              format={(v) => v.toFixed(2)}
            />
            <p className="hint hint-flush">Click canvas to place · Double-click text to edit</p>
          </div>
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
              <SliderRow
                label="Pattern spacing (mm)"
                min={1}
                max={20}
                step={0.5}
                value={displayPatternSize}
                onChange={setPatternSize}
                onReset={() => setPatternSize(DEFAULT_PATTERN_SIZE_MM)}
              />
              <PatternOffsetPad
                offsetX={displayOffsetX}
                offsetY={displayOffsetY}
                rangeMm={displayPatternSize * 2}
              />
            </div>
          )}
          {displayFillPattern !== 'none' && displayFillPattern === 'circles' && (
            <SliderRow
              label="Circle size (mm)"
              min={0.5}
              max={10}
              step={0.25}
              value={displayCircleSize}
              onChange={setPatternCircleSize}
              onReset={() => setPatternCircleSize(DEFAULT_CIRCLE_SIZE_MM)}
            />
          )}
          {tool === 'polygon' && (
            <p className="hint" style={{ marginTop: '0.35rem' }}>
              Click corners · click first point to close · Ctrl snaps to 0°/45°/90°
            </p>
          )}
        </section>
      )}

      {(selectedText && onEditText) || selectedIds.length > 0 ? (
        <section className="toolbar-section">
          <h2>Edit</h2>
          {selectedText && onEditText && (
            <button
              className="action-btn"
              style={{ width: '100%', marginBottom: selectedIds.length > 0 ? '0.4rem' : undefined }}
              onClick={() =>
                onEditText(selectedText.id, selectedText.position, selectedText.content, selectedText.fontSize)
              }
            >
              Edit text
            </button>
          )}
          {selectedIds.length > 0 && (
            <div className="btn-row">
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
      ) : null}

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
    </aside>
  )
}
