import { useRef, useState } from 'react'
import { ALT_KEY, MOD_KEY, shortcutLabel } from '@/core/shortcut-label'
import {
  DEFAULT_CIRCLE_SIZE_MM,
  DEFAULT_DOT_SIZE_MM,
  DEFAULT_PATTERN_SIZE_MM,
  type FillPatternId,
  isRandomFill,
  isSashiko,
} from '@/core/fill-patterns'
import { DEFAULT_ERASER_MM, MAX_ERASER_MM, MIN_ERASER_MM } from '@/core/eraser'
import { loadHandwritingFont } from '@/core/handwriting-font'
import { HERSHEY_FONTS } from '@/fonts/hershey'
import {
  isFillable,
  MIN_FONT_SIZE_MM,
  DEFAULT_MESSINESS,
  defaultLineSpacing,
  type EraserShape,
  type TextObject,
  type Tool,
} from '@/core/scene-model'
import { formatPlotDuration } from '@/core/plot-timing'
import { useEditorStore } from '@/hooks/useEditorStore'
import { useCoarsePointer } from '@/hooks/useMedia'
import { usePlotPlayback } from '@/hooks/usePlotPlayback'
import {
  rotateSelection,
  setEraserMm,
  setEraserShape,
  selectObject,
  setFillPattern,
  setFontSize,
  setHideOutline,
  setStitched,
  regenerateLabyrinthFill,
  setLineSpacing,
  setMessiness,
  setTextFont,
  setPatternCircleSize,
  setPatternDotSize,
  updateTextFont,
  varyHandwriting,
  resetTextWrap,
  updateTextFontSize,
  setPatternSize,
  setTool,
  updateTextLineSpacing,
  updateTextMessiness,
} from '@/store/editor-store'
import { PlotDurationButton, PlotSidebar } from './PlotSidebar'
import { PatternOffsetPad } from './PatternOffsetPad'
import { RetroCalendarIcon, RetroImageIcon, RetroSpeedIcon, RetroTargetIcon } from './RetroIcons'
import { SliderRow } from './SliderRow'

const DEFAULT_FONT_SIZE_MM = 4

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'select', label: 'Select', icon: '↖\uFE0E' },
  { id: 'line', label: 'Line', icon: '╱' },
  { id: 'polyline', label: 'Polyline', icon: '⌁' },
  { id: 'circle', label: 'Circle', icon: '○' },
  { id: 'rectangle', label: 'Rect', icon: '▭' },
  { id: 'polygon', label: 'Polygon', icon: '⬡' },
  { id: 'freehand', label: 'Freehand', icon: '✎' },
  { id: 'eraser', label: 'Eraser', icon: '▱' },
  { id: 'text', label: 'Text', icon: 'T' },
]

const ERASER_SHAPES: { id: EraserShape; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: 'line', label: 'Line' },
  { id: 'box', label: 'Box' },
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

const SASHIKO_PATTERNS: { id: FillPatternId; label: string }[] = [
  { id: 'asanoha', label: 'Asanoha · hemp leaf' },
  { id: 'seigaiha', label: 'Seigaiha · sea waves' },
  { id: 'shippo', label: 'Shippo · seven treasures' },
  { id: 'kikko', label: 'Kikko · tortoiseshell' },
  { id: 'higaki', label: 'Higaki · cypress fence' },
  { id: 'yabane', label: 'Yabane · arrow feathers' },
  { id: 'masu', label: 'Masu · nested boxes' },
  { id: 'nowaki', label: 'Nowaki · grasses' },
  { id: 'hitomezashi', label: 'Hitomezashi · one stitch' },
]

type ToolbarProps = {
  previewOpen?: boolean
  onTogglePreview: () => void
  onExportGcode: () => void
  onEditText?: (id: string, position: { x: number; y: number }, content: string, fontSize: number) => void
  onImportPng?: (file: File) => void
  onOpenPatterns?: () => void
  onOpenStructures?: () => void
  onOpenBlueprint?: () => void
  onOpenHandwriting?: () => void
  onOpenNotebookGenerator?: () => void
  onOpenDotCalibration?: () => void
  onOpenSpeedCalibration?: () => void
}

type ToolbarPart = 'draw' | 'create' | 'options'

export function Toolbar({
  previewOpen = false,
  onTogglePreview,
  onExportGcode,
  onEditText,
  onImportPng,
  onOpenPatterns,
  onOpenStructures,
  onOpenBlueprint,
  onOpenHandwriting,
  onOpenNotebookGenerator,
  onOpenDotCalibration,
  onOpenSpeedCalibration,
}: Readonly<ToolbarProps>) {
  const {
    tool,
    fontSize,
    textFont,
    lineSpacing,
    messiness,
    fillPattern,
    patternSize,
    patternCircleSize,
    patternDotSize,
    patternOffsetX,
    patternOffsetY,
    hideOutline,
    isStitched,
    eraserMm,
    eraserShape,
    selectedIds,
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
  const displayDotSize = selectedFillable?.fill?.dotSizeMm ?? patternDotSize
  const displayOffsetX = selectedFillable?.fill?.offsetX ?? patternOffsetX
  const displayOffsetY = selectedFillable?.fill?.offsetY ?? patternOffsetY
  const displayHideOutline = selectedFillable?.fill?.hideOutline ?? hideOutline
  const displayLineSpacing = selectedText?.lineSpacing ?? lineSpacing
  const displayFont = selectedText?.fontFamily ?? textFont
  const displayFontSize = selectedText?.fontSize ?? fontSize
  const pngInputRef = useRef<HTMLInputElement>(null)
  const { preview } = usePlotPlayback()
  const isCoarse = useCoarsePointer()
  const click = isCoarse ? 'Tap' : 'Click'
  // Only narrow screens show one part at a time; on others the tabs are hidden.
  const [part, setPart] = useState<ToolbarPart | null>('draw')
  const hasOptions = tool === 'eraser' || tool === 'text' || !!selectedText || showFillControls
  const shownPart = part === 'options' && !hasOptions ? 'draw' : part
  const partTabs: { id: ToolbarPart; label: string; disabled?: boolean }[] = [
    { id: 'draw', label: 'Draw' },
    { id: 'create', label: 'Create' },
    { id: 'options', label: tool === 'eraser' ? 'Eraser' : tool === 'text' || selectedText ? 'Text' : 'Fill', disabled: !hasOptions },
  ]

  return (
    <aside className={`toolbar ${previewOpen ? 'toolbar--preview-focus' : ''}`} data-part={shownPart ?? 'none'}>
      <header className="toolbar-brand">
        <h1 className="toolbar-title">
          <span className="toolbar-title-accent">Pen</span> Plotter
        </h1>
        <p className="toolbar-tagline">draw · plot · print</p>
      </header>
      <PlotDurationButton previewOpen={previewOpen} onClick={onTogglePreview} />

      {!previewOpen && (
        <section className="toolbar-section">
          <div className="toolbar-part part-draw">
          <h2>Draw</h2>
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

          </div>
          <div className="toolbar-part part-create" onClick={(e) => {
            // The page gets its room back once something was picked.
            if ((e.target as HTMLElement).closest('button')) setPart('draw')
          }}>
          <h2 className="tool-group-title">Create</h2>
          <div className="tool-grid tool-grid-wide">
            <button
              type="button"
              className="tool-btn tool-btn-import"
              title={`Import an image · ${shortcutLabel('V')} to paste`}
              onClick={() => pngInputRef.current?.click()}
            >
              <span className="tool-icon tool-icon-svg">
                <RetroImageIcon size={18} />
              </span>
              <span className="tool-label">Import</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Generate mountains, moiré, spirographs and more"
              onClick={() => onOpenPatterns?.()}
            >
              <span className="tool-icon">≋</span>
              <span className="tool-label">Pattern</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Draw villages, temples and other Minecraft structures"
              onClick={() => onOpenStructures?.()}
            >
              <span className="tool-icon">⬢</span>
              <span className="tool-label">Structure</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Make a technical drawing or an engraving from a 3D file"
              onClick={() => onOpenBlueprint?.()}
            >
              <span className="tool-icon">⊕</span>
              <span className="tool-label">3D part</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Turn your handwriting into pen strokes"
              onClick={() => onOpenHandwriting?.()}
            >
              <span className="tool-icon">ℓ</span>
              <span className="tool-label">Writing</span>
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Generate a monthly notebook page"
              onClick={() => onOpenNotebookGenerator?.()}
            >
              <span className="tool-icon tool-icon-svg">
                <RetroCalendarIcon size={18} />
              </span>
              <span className="tool-label">Notebook</span>
            </button>
          </div>

          <details className="tool-group-details">
            <summary>Calibrate plotter</summary>
            <div className="tool-grid tool-grid-wide">
              <button
                type="button"
                className="tool-btn"
                title="Print a dot-size calibration chart"
                onClick={() => onOpenDotCalibration?.()}
              >
                <span className="tool-icon tool-icon-svg">
                  <RetroTargetIcon size={18} />
                </span>
                <span className="tool-label">Dot size</span>
              </button>
              <button
                type="button"
                className="tool-btn"
                title="Download a speed calibration G-code chart"
                onClick={() => onOpenSpeedCalibration?.()}
              >
                <span className="tool-icon tool-icon-svg">
                  <RetroSpeedIcon size={18} />
                </span>
                <span className="tool-label">Speed</span>
              </button>
            </div>
          </details>
          </div>
        </section>
      )}

      {!previewOpen && tool === 'eraser' && (
        <section className="toolbar-section toolbar-group-section toolbar-part part-options">
          <h2>Eraser</h2>
          <div className="look-picker eraser-shapes" role="group" aria-label="Eraser shape">
            {ERASER_SHAPES.map(({ id, label }) => (
              <button key={id} type="button" className={`png-compare-toggle${eraserShape === id ? ' active' : ''}`} aria-pressed={eraserShape === id} onClick={() => setEraserShape(id)}>
                {label}
              </button>
            ))}
          </div>
          {eraserShape !== 'box' && (
            <SliderRow label="Size" min={MIN_ERASER_MM} max={MAX_ERASER_MM} step={0.5} value={eraserMm} defaultValue={DEFAULT_ERASER_MM} onChange={setEraserMm} format={(v) => `${Math.round(v * 10) / 10} mm`} />
          )}
          <p className="hint eraser-target">
            {selectedIds.length > 0 ? 'Erases only what is selected.' : 'Erases everything it touches. Select something first to erase only from that.'}
          </p>
          {selectedIds.length > 0 && (
            <button type="button" className="action-btn eraser-all" onClick={() => selectObject(null)}>
              Erase from everything
            </button>
          )}
          {!isCoarse && eraserShape !== 'box' && (
            <p className="hint">
              {ALT_KEY} + scroll changes the size.{eraserShape === 'free' ? ' Hold Shift for a straight line.' : ` Hold ${MOD_KEY} to snap the angle.`}
            </p>
          )}
          <p className="hint">Text and filled shapes turn into plain lines where you erase.</p>
        </section>
      )}

      {!previewOpen && (
        tool !== 'eraser' && (tool === 'text' || selectedText) && (
          <section className="toolbar-section toolbar-group-section toolbar-part part-options">
            <h2>Text</h2>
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
                  {(displayFont === 'handwriting' || loadHandwritingFont()) && (
                    <option value="handwriting">My handwriting</option>
                  )}
                </select>
                {selectedText?.fontFamily === 'handwriting' && (
                  <button
                    type="button"
                    className="png-compare-toggle"
                    title="Write it again with other versions of your letters"
                    onClick={() => varyHandwriting(selectedText.id)}
                  >
                    New variation
                  </button>
                )}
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
                  if (selectedText) updateTextLineSpacing(selectedText.id, defaultLineSpacing(displayFont))
                  else setLineSpacing(defaultLineSpacing(displayFont))
                }}
                format={(v) => v.toFixed(2)}
              />
              {displayFont === 'handwriting' && (
                <SliderRow
                  label="Neat to messy"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(
                    (selectedText ? (selectedText.messiness ?? DEFAULT_MESSINESS) : messiness) * 100,
                  )}
                  onChange={(value) => {
                    if (selectedText) updateTextMessiness(selectedText.id, value / 100)
                    else setMessiness(value / 100)
                  }}
                  onReset={() => {
                    if (selectedText) updateTextMessiness(selectedText.id, DEFAULT_MESSINESS)
                    else setMessiness(DEFAULT_MESSINESS)
                  }}
                  format={(v) => `${v}%`}
                />
              )}
              {selectedText?.wrapWidth !== undefined && (
                <button
                  type="button"
                  className="png-compare-toggle"
                  onClick={() => resetTextWrap(selectedText.id)}
                >
                  Reset wrapping
                </button>
              )}
              {!selectedText && (
                <p className="hint hint-flush">{isCoarse ? 'Tap the page to place · Double-tap text to edit' : 'Click canvas to place · Double-click text to edit'}</p>
              )}
            </div>
          </section>
        )
      )}

      {!previewOpen && (
      tool !== 'eraser' && showFillControls && (
        <section className="toolbar-section toolbar-group-section toolbar-part part-options">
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
              <optgroup label="Sashiko cloth">
                {SASHIKO_PATTERNS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </optgroup>
            </select>
            {isRandomFill(displayFillPattern) && (
              <button
                type="button"
                className="icon-btn"
                title="Another one"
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
          {isSashiko(displayFillPattern) && (
            <label className="slider-label">
              <input
                type="checkbox"
                checked={selectedFillable?.fill ? selectedFillable.fill.isStitched === true : isStitched}
                onChange={(e) => setStitched(e.target.checked)}
              />
              Sew it in stitches
            </label>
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
          {displayFillPattern !== 'none' && (displayFillPattern === 'dots' || displayFillPattern === 'hex') && (
            <SliderRow
              label="Dot size (mm)"
              min={0.05}
              max={0.5}
              step={0.05}
              value={displayDotSize}
              onChange={setPatternDotSize}
              onReset={() => setPatternDotSize(DEFAULT_DOT_SIZE_MM)}
              format={(v) => v.toFixed(2)}
            />
          )}
          {tool === 'polygon' && (
            <p className="hint" style={{ marginTop: '0.35rem' }}>
              {click} corners · {click.toLowerCase()} first point to close{isCoarse ? '' : ` · ${MOD_KEY} snaps to 0°/45°/90°`}
            </p>
          )}
          {tool === 'polyline' && (
            <p className="hint" style={{ marginTop: '0.35rem' }}>
              {isCoarse ? 'Tap points, then Finish' : `Click points · double-click canvas to finish · ${MOD_KEY} snaps to 0°/45°/90°`}
            </p>
          )}
        </section>
      )
      )}

      {!previewOpen && (
        (selectedText && onEditText) || selectedIds.length > 0 ? (
          <section className="toolbar-section toolbar-edit">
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
        ) : null
      )}

      {previewOpen && <PlotSidebar onExportGcode={onExportGcode} />}

      {!previewOpen && (
        <nav className="toolbar-tabs-bar" aria-label="Tools">
          {partTabs.map(({ id, label, disabled }) => (
            <button
              key={id}
              type="button"
              className={shownPart === id ? 'active' : ''}
              aria-expanded={shownPart === id}
              disabled={disabled}
              onClick={() => setPart(shownPart === id ? null : id)}
            >
              {label}
            </button>
          ))}
          <button type="button" className="preview" disabled={preview.totalDurationSec <= 0} onClick={onTogglePreview}>
            Preview
            {preview.totalDurationSec > 0 && <small>{formatPlotDuration(preview.totalDurationSec)}</small>}
          </button>
        </nav>
      )}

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
