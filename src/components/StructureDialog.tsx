import { useEffect, useMemo, useRef, useState } from 'react'
import { SliderRow } from '@/components/SliderRow'
import { getPaperDimensions } from '@/core/canvas-sizes'
import { renderLineArtPreview } from '@/core/line-art'
import { formatPlotDuration } from '@/core/plot-timing'
import type { LineArt } from '@/core/scene-model'
import {
  defaultStructure,
  STRUCTURE_KINDS,
  STRUCTURES,
  type Reroll,
  type StructureSettings,
  type Variant,
  withNewSeed,
} from '@/core/structures/kinds'
import { useEditorStore } from '@/hooks/useEditorStore'
import { usePlotEstimate } from '@/hooks/usePlotEstimate'
import { useStructure } from '@/hooks/useStructure'

type Props = {
  /** An existing drawing to change; it keeps its place and size. */
  editObject?: LineArt
  onGenerate: (art: Omit<LineArt, 'id' | 'stroke'>, editId?: string) => void
  onCancel: () => void
}

const PREVIEW_MAX_PX = 1600
const randomSeed = () => Math.floor(Math.random() * 1_000_000)

function VariantOptions({ variants }: { variants: Variant[] }) {
  const option = (v: Variant) => (
    <option key={v.id} value={v.id}>
      {v.label}
    </option>
  )
  const groups = [...new Set(variants.map((v) => v.group))]
  return groups.map((group) =>
    group ? (
      <optgroup key={group} label={group}>
        {variants.filter((v) => v.group === group).map(option)}
      </optgroup>
    ) : (
      variants.filter((v) => !v.group).map(option)
    ),
  )
}

export function StructureDialog({ editObject, onGenerate, onCancel }: Props) {
  const { canvasSize, pageRotation } = useEditorStore()
  const paper = getPaperDimensions(canvasSize, pageRotation)
  const [{ settings, reroll }, setRequest] = useState<{ settings: StructureSettings; reroll?: Reroll }>(() => ({
    settings: editObject?.structure ?? defaultStructure('village', randomSeed()),
  }))
  const setSettings = (next: StructureSettings) => setRequest({ settings: next })
  const [marginMm, setMarginMm] = useState(10)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const change = (changes: Partial<StructureSettings>) => setSettings({ ...settings, ...changes })
  const vary = (part: string | null) =>
    setRequest({ settings: withNewSeed(settings, { part }, randomSeed()), reroll: { part } })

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
  const input = useMemo(
    () => ({ settings, reroll, widthMm: area.widthMm, heightMm: area.heightMm }),
    [settings, reroll, area],
  )
  const { result, busy, retry } = useStructure(input)
  const output = result?.output
  const error = output && 'error' in output ? output.error : null

  // The first new variation may have looked the same, and a later one was used instead.
  useEffect(() => {
    if (!result || 'error' in result.output || !result.input.reroll) return
    const { input: done, output: drawn } = result
    setRequest((now) => (now.settings === done.settings ? { settings: drawn.settings } : now))
  }, [result])

  const art = useMemo((): Omit<LineArt, 'id' | 'stroke'> | null => {
    if (!result || 'error' in result.output) return null
    const { widthMm, heightMm } = result.input
    return {
      type: 'lineArt',
      x: editObject?.x ?? (paper.widthMm - widthMm) / 2,
      y: editObject?.y ?? (paper.heightMm - heightMm) / 2,
      widthMm,
      heightMm,
      paths: result.output.paths,
      structure: result.output.settings,
    }
  }, [result, editObject, paper.widthMm, paper.heightMm])
  const estimateInput = useMemo(
    () => (art ? { object: art, canvasSize, pageRotation } : null),
    [art, canvasSize, pageRotation],
  )
  const estimate = usePlotEstimate(estimateInput)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { widthMm, heightMm } = art ?? area
    const width = Math.round(PREVIEW_MAX_PX * Math.min(1, widthMm / heightMm))
    if (art) renderLineArtPreview(ctx, art, width)
    else {
      canvas.width = width
      canvas.height = Math.round((width * heightMm) / widthMm)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
  }, [art, area])

  const { size } = STRUCTURES[settings.kind]
  // The ground can only change when it's shown.
  const parts = STRUCTURES[settings.kind].parts.filter((part) => part !== 'Ground' || settings.ground)
  const ownName =
    output && 'name' in output && result?.input.settings.kind === settings.kind
      ? output.name
      : STRUCTURES[settings.kind].label
  const variants =
    output && 'variants' in output && result?.input.settings.kind === settings.kind ? output.variants : []

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog pattern-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (art && !busy) onGenerate(art, editObject?.id)
        }}
      >
        <h3>{editObject ? 'Edit structure' : 'Minecraft structure'}</h3>
        <div className="pattern-dialog-body">
          <div className="structure-stage">
            <canvas ref={canvasRef} className="pattern-preview" aria-label="Structure preview" />
            {!art && (
              <div className="structure-status" role="status">
                {error ? (
                  <>
                    <p>Couldn&apos;t load this structure. Check your internet connection.</p>
                    <p className="png-import-grid-hint">{error}</p>
                    <button type="button" className="png-compare-toggle" onClick={retry}>
                      Try again
                    </button>
                  </>
                ) : (
                  <p>Loading structures…</p>
                )}
              </div>
            )}
          </div>

          <div className="png-import-options">
            <div className="pattern-kinds" role="group" aria-label="Structure">
              {STRUCTURE_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={settings.kind === kind}
                  className={`line-art-mask-tool move${settings.kind === kind ? ' active' : ''}`}
                  onClick={() => {
                    const { view, texture, shade, grid, ground, showName } = settings
                    setSettings({
                      ...defaultStructure(kind, settings.seed),
                      view,
                      texture,
                      shade,
                      grid,
                      ground,
                      showName,
                    })
                  }}
                >
                  {STRUCTURES[kind].label}
                </button>
              ))}
            </div>

            {(variants.length > 0 || settings.variant) && (
              <label>
                Version{' '}
                <select
                  className="select-input"
                  value={settings.variant ?? ''}
                  onChange={(e) => change({ variant: e.target.value || null })}
                >
                  <option value="">Random</option>
                  <VariantOptions variants={variants} />
                </select>
              </label>
            )}
            {size && (
              <SliderRow
                label={size.label}
                min={size.min}
                max={size.max}
                step={1}
                value={settings.size}
                onChange={(value) => change({ size: value })}
                format={(v) => `${v}`}
              />
            )}
            <SliderRow
              label="Texture"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.texture * 100)}
              onChange={(value) => change({ texture: value / 100 })}
              format={(v) => `${v}%`}
            />
            <SliderRow
              label="Shading lines"
              min={0}
              max={8}
              step={1}
              value={settings.shade}
              onChange={(value) => change({ shade: value })}
              format={(v) => `${v}`}
            />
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
            <label className="slider-label">
              <input type="checkbox" checked={settings.grid} onChange={(e) => change({ grid: e.target.checked })} />
              Outline every block
            </label>
            {settings.kind !== 'endIsland' && (
              <label className="slider-label">
                <input
                  type="checkbox"
                  checked={settings.cutOpen ?? false}
                  onChange={(e) => change({ cutOpen: e.target.checked })}
                />
                Cut open to show the inside
              </label>
            )}
            {!['bastion', 'endIsland', 'skyblock'].includes(settings.kind) && (
              <label className="slider-label">
                <input
                  type="checkbox"
                  checked={settings.ground}
                  onChange={(e) => change({ ground: e.target.checked })}
                />
                Ground around it
              </label>
            )}

            <label className="slider-label">
              <input
                type="checkbox"
                checked={settings.showName ?? false}
                onChange={(e) => change({ showName: e.target.checked })}
              />
              Name at the bottom
            </label>
            {settings.showName && (
              <input
                type="text"
                className="select-input structure-name"
                aria-label="Name"
                placeholder={ownName}
                value={settings.name ?? ''}
                onChange={(e) => change({ name: e.target.value })}
              />
            )}

            <div className="line-art-mask-toolbar-row">
              <button type="button" className="png-compare-toggle" onClick={() => vary(null)}>
                New variation
              </button>
              <button
                type="button"
                className="png-compare-toggle"
                onClick={() => change({ view: (settings.view + 1) % 4 })}
              >
                Turn
              </button>
            </div>
            <div className="structure-parts" role="group" aria-label="Change only one part">
              <span>Change only</span>
              {parts.map((part) => (
                <button
                  key={part}
                  type="button"
                  className="png-compare-toggle"
                  onClick={() => vary(part)}
                >
                  {part}
                </button>
              ))}
            </div>
            {art && estimate.seconds != null && (
              <p className={`import-preview-estimate${estimate.busy || busy ? ' stale' : ''}`}>
                Plot time {formatPlotDuration(estimate.seconds)}
              </p>
            )}
            <p className="png-import-grid-hint">
              Layouts come from Mojang&apos;s game files and the{' '}
              <a href="https://minecraft.wiki" target="_blank" rel="noreferrer">
                Minecraft Wiki
              </a>
              . Not an official Minecraft product.
            </p>
          </div>
        </div>

        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!art || busy}>
            {editObject ? 'Apply' : 'Add to page'}
          </button>
        </div>
      </form>
    </div>
  )
}
