import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { SliderRow } from '@/components/SliderRow'
import { getPaperDimensions } from '@/core/canvas-sizes'
import {
  defaultPattern,
  generatePattern,
  PATTERN_KINDS,
  PATTERNS,
  type PatternParam,
  type PatternSettings,
} from '@/core/generative-patterns'
import { renderLineArtPreview } from '@/core/line-art'
import { formatPlotDuration } from '@/core/plot-timing'
import type { LineArt } from '@/core/scene-model'
import { useEditorStore } from '@/hooks/useEditorStore'
import { usePlotEstimate } from '@/hooks/usePlotEstimate'

type Props = {
  /** An existing pattern to change; it keeps its place and size. */
  editObject?: LineArt
  onGenerate: (art: Omit<LineArt, 'id' | 'stroke'>, editId?: string) => void
  onCancel: () => void
}

const PREVIEW_MAX_PX = 1600
const randomSeed = () => Math.floor(Math.random() * 1_000_000)

function formatParam({ step, unit }: PatternParam): (value: number) => string {
  const digits = step < 0.1 ? 2 : step < 1 ? 1 : 0
  return (value) => `${value.toFixed(digits)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`
}

export function PatternDialog({ editObject, onGenerate, onCancel }: Props) {
  const { canvasSize, pageRotation } = useEditorStore()
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const [settings, setSettings] = useState<PatternSettings>(
    () => editObject?.pattern ?? defaultPattern('terrain', randomSeed()),
  )
  const [marginMm, setMarginMm] = useState(10)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const area = useMemo(
    () =>
      editObject
        ? { x: editObject.x, y: editObject.y, widthMm: editObject.widthMm, heightMm: editObject.heightMm }
        : {
            x: marginMm,
            y: marginMm,
            widthMm: paper.widthMm - marginMm * 2,
            heightMm: paper.heightMm - marginMm * 2,
          },
    [editObject, marginMm, paper.widthMm, paper.heightMm],
  )

  const buildArt = (pattern: PatternSettings, place: typeof area): Omit<LineArt, 'id' | 'stroke'> => ({
    type: 'lineArt',
    ...place,
    paths: generatePattern(pattern, place.widthMm, place.heightMm),
    pattern,
  })

  // Deferred, so sliders stay responsive while a dense page is being drawn.
  const shownSettings = useDeferredValue(settings)
  const shownArea = useDeferredValue(area)
  const art = useMemo(() => buildArt(shownSettings, shownArea), [shownSettings, shownArea])
  const estimateInput = useMemo(
    () => ({ object: art, canvasSize, pageRotation }),
    [art, canvasSize, pageRotation],
  )
  const estimate = usePlotEstimate(estimateInput)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    renderLineArtPreview(ctx, art, Math.round(PREVIEW_MAX_PX * Math.min(1, art.widthMm / art.heightMm)))
  }, [art])

  const definition = PATTERNS[settings.kind]

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog pattern-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          const upToDate = shownSettings === settings && shownArea === area
          onGenerate(upToDate ? art : buildArt(settings, area), editObject?.id)
        }}
      >
        <h3>{editObject ? 'Edit pattern' : 'Pattern'}</h3>
        <div className="pattern-dialog-body">
          <canvas ref={canvasRef} className="pattern-preview" aria-label="Pattern preview" />

          <div className="png-import-options">
            <div className="pattern-kinds" role="group" aria-label="Pattern type">
              {PATTERN_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={settings.kind === kind}
                  className={`line-art-mask-tool move${settings.kind === kind ? ' active' : ''}`}
                  onClick={() => setSettings(defaultPattern(kind, settings.seed))}
                >
                  {PATTERNS[kind].label}
                </button>
              ))}
            </div>
            <p className="png-import-grid-hint">{definition.hint}</p>

            {definition.params.map((param) => {
              const value = settings.values[param.key] ?? param.default
              const change = (next: number) =>
                setSettings({ ...settings, values: { ...settings.values, [param.key]: next } })
              return param.choices ? (
                <label key={param.key}>
                  {param.label}{' '}
                  <select className="select-input" value={value} onChange={(e) => change(Number(e.target.value))}>
                    {param.choices.map((name, i) => (
                      <option key={name} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <SliderRow
                  key={param.key}
                  label={param.label}
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  value={value}
                  onChange={change}
                  format={formatParam(param)}
                />
              )
            })}
            {!editObject && (
              <SliderRow
                label="Page margin"
                min={0}
                max={40}
                step={1}
                value={marginMm}
                onChange={setMarginMm}
                format={(v) => `${v} mm`}
              />
            )}

            <div className="line-art-mask-toolbar-row">
              <button
                type="button"
                className="png-compare-toggle"
                onClick={() => setSettings({ ...settings, seed: randomSeed() })}
              >
                New variation
              </button>
              <button
                type="button"
                className="png-compare-toggle"
                onClick={() => setSettings(defaultPattern(settings.kind, settings.seed))}
              >
                Reset settings
              </button>
            </div>
            {estimate.seconds != null && (
              <p className={`import-preview-estimate${estimate.busy ? ' stale' : ''}`}>
                Plot time {formatPlotDuration(estimate.seconds)}
              </p>
            )}
          </div>
        </div>

        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            {editObject ? 'Apply' : 'Add to page'}
          </button>
        </div>
      </form>
    </div>
  )
}
