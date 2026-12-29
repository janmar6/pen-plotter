import { useEffect, useMemo, useRef, useState } from 'react'
import { SliderRow } from '@/components/SliderRow'
import { MODEL_FILE_TYPES } from '@/core/blueprint/model-files'
import { type BlueprintSettings, defaultBlueprint, MATERIALS } from '@/core/blueprint/settings'
import { getPaperDimensions } from '@/core/canvas-sizes'
import { baseName } from '@/core/file-name'
import { renderLineArtPreview } from '@/core/line-art'
import { formatPlotDuration } from '@/core/plot-timing'
import type { LineArt } from '@/core/scene-model'
import { useBlueprint } from '@/hooks/useBlueprint'
import { useEditorStore } from '@/hooks/useEditorStore'
import { usePlotEstimate } from '@/hooks/usePlotEstimate'

type Props = {
  /** A model that was dropped onto the page. */
  file?: File
  onGenerate: (art: Omit<LineArt, 'id' | 'stroke'>) => void
  onCancel: () => void
}

type Model = { file: File | null; fileId: number; settings: BlueprintSettings }

const PREVIEW_MAX_PX = 2000
let fileCount = 0
const open = (file: File | null): Model => ({
  file,
  fileId: file ? ++fileCount : 0,
  settings: defaultBlueprint(file ? baseName(file.name).replaceAll('_', ' ') : 'Example flange'),
})

/** What was open last, so the drawing can be changed and added again without finding the file. */
let lastModel: Model | null = null

export function BlueprintDialog({ file, onGenerate, onCancel }: Props) {
  const { canvasSize, pageRotation } = useEditorStore()
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const [model, setModel] = useState<Model>(() => (file ? open(file) : (lastModel ?? open(null))))
  const [marginMm, setMarginMm] = useState(10)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { settings } = model
  const change = (changes: Partial<BlueprintSettings>) =>
    setModel((now) => ({ ...now, settings: { ...now.settings, ...changes } }))
  useEffect(() => {
    lastModel = model
  }, [model])

  const input = useMemo(
    () => ({ ...model, widthMm: paper.widthMm - marginMm * 2, heightMm: paper.heightMm - marginMm * 2 }),
    [model, marginMm, paper.widthMm, paper.heightMm],
  )
  const { result, busy } = useBlueprint(input)
  const isSameFile = result?.input.fileId === model.fileId
  const error = isSameFile && result && 'error' in result.output ? result.output.error : null

  const art = useMemo((): Omit<LineArt, 'id' | 'stroke'> | null => {
    if (!result || !isSameFile || 'error' in result.output) return null
    const { widthMm, heightMm, settings: drawn } = result.input
    return {
      type: 'lineArt',
      x: (paper.widthMm - widthMm) / 2,
      y: (paper.heightMm - heightMm) / 2,
      widthMm,
      heightMm,
      paths: result.output.paths,
      title: drawn.title.trim() || 'part',
    }
  }, [result, isSameFile, paper.widthMm, paper.heightMm])
  const estimateInput = useMemo(
    () => (art ? { object: art, canvasSize, pageRotation } : null),
    [art, canvasSize, pageRotation],
  )
  const estimate = usePlotEstimate(estimateInput)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { widthMm, heightMm } = art ?? input
    const width = Math.round(PREVIEW_MAX_PX * Math.min(1, widthMm / heightMm))
    if (art) renderLineArtPreview(ctx, art, width)
    else {
      canvas.width = width
      canvas.height = Math.round((width * heightMm) / widthMm)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
  }, [art, input])

  const isEngraving = settings.style === 'engraving'
  const isExploded = settings.style === 'exploded'
  const isDrawing = settings.style === 'drawing'
  const checkbox = (key: 'section' | 'hidden' | 'dimensions' | 'shadow' | 'partsList', label: string) => (
    <label className="slider-label">
      <input type="checkbox" checked={settings[key]} onChange={(e) => change({ [key]: e.target.checked })} />
      {label}
    </label>
  )
  const angle = (key: 'around' | 'above' | 'light', label: string, min: number, max: number) => (
    <SliderRow
      label={label}
      min={min}
      max={max}
      step={1}
      value={settings[key]}
      onChange={(value) => change({ [key]: value })}
      format={(v) => `${v}°`}
    />
  )
  const textField = (key: 'title' | 'drawnBy' | 'date', label: string) => (
    <label>
      {label}{' '}
      <input
        type="text"
        className="select-input structure-name"
        value={settings[key]}
        onChange={(e) => change({ [key]: e.target.value })}
      />
    </label>
  )

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog pattern-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (art && !busy) onGenerate(art)
        }}
      >
        <h3>3D part</h3>
        <div className="pattern-dialog-body">
          <div className="structure-stage">
            <canvas ref={canvasRef} className="pattern-preview" aria-label="Drawing preview" />
            {!art && (
              <div className="structure-status" role="status">
                <p>{error ?? 'Reading the model…'}</p>
              </div>
            )}
          </div>

          <div className="png-import-options">
            <label className="png-compare-toggle blueprint-file">
              Open 3D file
              <input
                type="file"
                accept={MODEL_FILE_TYPES}
                onChange={(e) => {
                  const [chosen] = e.target.files ?? []
                  if (chosen) setModel(open(chosen))
                  e.target.value = ''
                }}
              />
            </label>
            <p className="png-import-grid-hint">
              {model.file ? `Showing ${model.file.name}.` : `Showing an example ${isExploded ? 'assembly' : 'part'}.`} Opens STL, 3MF or OBJ; FreeCAD and Fusion can
              export all three. The file stays on this computer.
            </p>

            <div className="pattern-kinds" role="group" aria-label="Style">
              {(['drawing', 'engraving', 'exploded'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  aria-pressed={settings.style === style}
                  className={`line-art-mask-tool move${settings.style === style ? ' active' : ''}`}
                  onClick={() => change({ style })}
                >
                  {{ drawing: 'Technical drawing', engraving: 'Engraving', exploded: 'Exploded view' }[style]}
                </button>
              ))}
            </div>

            <div className="line-art-mask-toolbar-row">
              <button
                type="button"
                className="png-compare-toggle"
                onClick={() => change({ turns: (settings.turns + 1) % 4 })}
              >
                Turn part
              </button>
              <button
                type="button"
                className="png-compare-toggle"
                onClick={() => change({ tips: (settings.tips + 1) % 4 })}
              >
                Tip over
              </button>
            </div>
            {!isDrawing && (
              <>
                {angle('around', 'Seen from around', -180, 180)}
                {angle('above', 'Seen from above', 0, 85)}
              </>
            )}
            {isExploded && (
              <>
                <SliderRow
                  label="How far apart"
                  min={0}
                  max={150}
                  step={1}
                  value={Math.round(settings.spread * 100)}
                  onChange={(value) => change({ spread: value / 100 })}
                  format={(v) => `${v}%`}
                />
                {checkbox('partsList', 'List of parts')}
              </>
            )}
            {isEngraving && (
              <>
                {angle('light', 'Light from', -180, 180)}
                <SliderRow
                  label="Darkness"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(settings.darkness * 100)}
                  onChange={(value) => change({ darkness: value / 100 })}
                  format={(v) => `${v}%`}
                />
                <SliderRow
                  label="Closest lines"
                  min={0.35}
                  max={2}
                  step={0.05}
                  value={settings.lineMm}
                  onChange={(value) => change({ lineMm: value })}
                  format={(v) => `${v.toFixed(2)} mm`}
                />
                {checkbox('shadow', 'Shadow on the ground')}
              </>
            )}
            {isDrawing && (
              <>
                {checkbox('dimensions', 'Sizes and holes')}
                {checkbox('hidden', 'Hidden edges, dashed')}
                {checkbox('section', 'Cut the side view open')}
                {settings.section && (
                  <SliderRow
                    label="Where to cut"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(settings.sectionAt * 100)}
                    onChange={(value) => change({ sectionAt: value / 100 })}
                    format={(v) => `${v}%`}
                  />
                )}
                {settings.section && (
                  <SliderRow
                    label="Hatch spacing"
                    min={0.6}
                    max={4}
                    step={0.1}
                    value={settings.hatchMm}
                    onChange={(value) => change({ hatchMm: value })}
                    format={(v) => `${v.toFixed(1)} mm`}
                  />
                )}
              </>
            )}
            {!isEngraving && (
              <>
                <SliderRow
                  label="Show edges sharper than"
                  min={1}
                  max={80}
                  step={1}
                  value={settings.edgeAngle}
                  onChange={(value) => change({ edgeAngle: value })}
                  format={(v) => `${v}°`}
                />
                <SliderRow
                  label="Text size"
                  min={1.4}
                  max={4}
                  step={0.1}
                  value={settings.textMm}
                  onChange={(value) => change({ textMm: value })}
                  format={(v) => `${v.toFixed(1)} mm`}
                />
              </>
            )}
            <SliderRow
              label="Page margin"
              min={0}
              max={40}
              step={1}
              value={marginMm}
              onChange={setMarginMm}
              format={(v) => `${v} mm`}
            />

            {textField('title', 'Name')}
            {isDrawing && (
              <>
                {textField('drawnBy', 'Drawn by')}
                {textField('date', 'Date')}
                <label>
                  Material{' '}
                  <select
                    className="select-input"
                    value={settings.material}
                    onChange={(e) => change({ material: e.target.value })}
                  >
                    {Object.keys(MATERIALS).map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {art && estimate.seconds != null && (
              <p className={`import-preview-estimate${estimate.busy || busy ? ' stale' : ''}`}>
                Plot time {formatPlotDuration(estimate.seconds)}
              </p>
            )}
          </div>
        </div>

        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!art || busy}>
            Add to page
          </button>
        </div>
      </form>
    </div>
  )
}
