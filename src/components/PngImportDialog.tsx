import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ImportPreview } from '@/components/ImportPreview'
import { useLineArtMaskPainting } from '@/components/LineArtMaskBrush'
import { SliderRow } from '@/components/SliderRow'
import { suggestTone } from '@/core/line-art-autotune'
import {
  captureLineArtMask,
  clearLineArtMaskChannel,
  createEmptyLineArtMask,
  lineArtMaskIsEmpty,
  lineArtMaskSize,
  loadLineArtMaskAsync,
  maskChannelIsEmpty,
  type LineArtMaskData,
  type LineArtMaskTool,
} from '@/core/line-art-mask'
import {
  captureLineArtSource,
  DEFAULT_LINE_ART_BOOST,
  lineArtDetail,
  MAX_DETAIL,
  processLineArt,
  renderLineArtPreview,
  withLineArtDetail,
  type LineArtProcessInput,
} from '@/core/line-art'
import {
  capturePixelGridSource,
  computeGridFromDensity,
  DEFAULT_WAVE_SPACING_MM,
  defaultImportOptions,
  hatchDirection,
  importOptionsFromGrid,
  importOptionsFromLineArt,
  importStyleOptions,
  loadImageData,
  loadImageDataFromUrl,
  maxGridDensity,
  processImageData,
  renderPlotPreview,
  type HatchDirection,
  type ImportStyleId,
  type PngImportOptions,
} from '@/core/pixel-art'
import type {
  LineArt,
  LineArtBoost,
  LineArtSettings,
  PixelArtStyle,
  PixelGrid,
} from '@/core/scene-model'
import { baseName } from '@/core/file-name'
import { formatPlotDuration } from '@/core/plot-timing'
import { useEditorStore } from '@/hooks/useEditorStore'
import { useLineArtTrace } from '@/hooks/useLineArtTrace'
import { usePlotEstimate } from '@/hooks/usePlotEstimate'

export type PngImportPayload =
  | { kind: 'pixelGrid'; object: Omit<PixelGrid, 'id' | 'stroke'> }
  | { kind: 'lineArt'; object: Omit<LineArt, 'id' | 'stroke'> }

type Props = {
  file?: File
  editObject?: PixelGrid | LineArt
  paperWidthMm: number
  paperHeightMm: number
  onImport: (payload: PngImportPayload, editId?: string) => void
  onCancel: () => void
}

const MASK_HISTORY_MAX = 40
const BRUSH_MIN_MM = 1
const BRUSH_MAX_MM = 40
const HATCH_DIRECTIONS: { id: HatchDirection; label: string }[] = [
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'vertical', label: 'Vertical' },
  { id: 'cross', label: 'Both' },
]
const MASK_TOOLS: { id: LineArtMaskTool | null; label: string; title: string }[] = [
  { id: null, label: 'Move', title: 'Pan the preview' },
  { id: 'boost', label: 'Boost', title: 'Paint areas that use the boost settings' },
  { id: 'suppress', label: 'Suppress', title: 'Paint areas to remove lines from' },
  { id: 'erase', label: 'Eraser', title: 'Erase painted areas' },
]

function defaultStyleForKind(kind: PixelArtStyle['kind']): PixelArtStyle {
  const size = { minSize: 0.12, maxSize: 0.42 }
  switch (kind) {
    case 'scribble':
      return { kind: 'scribble', minSize: 0.25, maxSize: 0.5 }
    case 'hatch':
      return { kind: 'hatch', ...size, hatchAngle: 'cross' }
    case 'wave':
      return { kind: 'wave', ...size, lineSpacingMm: DEFAULT_WAVE_SPACING_MM }
    default:
      return { kind: 'circle', ...size }
  }
}

function defaultDensity(style: ImportStyleId): number {
  return style === 'hatch' || style === 'wave' ? 160 : 48
}

const percent = (v: number) => `${Math.round(v)}%`
const times = (v: number) => `${v.toFixed(2)}×`
const mm = (v: number) => `${v.toFixed(2)} mm`
const offWhenZero = (v: number) => (v <= 0 ? 'off' : v.toFixed(2))

export function PngImportDialog({
  file,
  editObject,
  paperWidthMm,
  paperHeightMm,
  onImport,
  onCancel,
}: Props) {
  const isEdit = editObject != null
  const { canvasSize, pageRotation } = useEditorStore()
  const [imageData, setImageData] = useState<ImageData | null>(null)
  const [options, setOptions] = useState<PngImportOptions | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const [mask, setMask] = useState<LineArtMaskData | null>(null)
  const [maskTool, setMaskTool] = useState<LineArtMaskTool | null>(null)
  const [brushRadiusMm, setBrushRadiusMm] = useState(8)
  const [suppressStrength, setSuppressStrength] = useState(1)
  const [suppressEnabled, setSuppressEnabled] = useState(true)
  const [boost, setBoost] = useState<LineArtBoost>(DEFAULT_LINE_ART_BOOST)
  const [boostEnabled, setBoostEnabled] = useState(true)
  const maskRef = useRef<LineArtMaskData | null>(null)
  const maskPastRef = useRef<LineArtMaskData[]>([])
  const maskFutureRef = useRef<LineArtMaskData[]>([])
  const surfaceRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)

  maskRef.current = mask
  const isLineArt = options?.importStyle === 'lineArt'

  const commitMask = (next: LineArtMaskData) => {
    if (maskRef.current) {
      maskPastRef.current.push(maskRef.current)
      if (maskPastRef.current.length > MASK_HISTORY_MAX) maskPastRef.current.shift()
      maskFutureRef.current = []
    }
    setMask(next)
  }

  const clearMask = (channel: 'suppress' | 'boost' | 'both') => {
    if (mask) commitMask(clearLineArtMaskChannel(mask, channel))
  }

  useEffect(() => {
    let cancelled = false
    setError(null)

    const start = (data: ImageData, initial: PngImportOptions, loadedMask?: LineArtMaskData) => {
      const size = lineArtMaskSize(data.width, data.height)
      maskPastRef.current = []
      maskFutureRef.current = []
      setMask(loadedMask ?? createEmptyLineArtMask(size.width, size.height))
      setImageData(data)
      setOptions(initial)
    }

    async function load() {
      try {
        if (editObject?.source) {
          const src = editObject.source
          const data = await loadImageDataFromUrl(src.imageDataUrl, src.imageWidth, src.imageHeight)
          if (editObject.type !== 'lineArt') {
            if (!cancelled) start(data, importOptionsFromGrid(editObject))
            return
          }
          const lineSrc = editObject.source
          const savedMask = lineSrc?.mask
            ? await loadLineArtMaskAsync(lineSrc.mask).catch(() => undefined)
            : undefined
          if (cancelled) return
          setSuppressStrength(lineSrc?.maskSuppressStrength ?? 1)
          setSuppressEnabled(lineSrc?.suppressEnabled ?? true)
          setBoostEnabled(lineSrc?.boostEnabled ?? true)
          setBoost(
            lineSrc?.boost ?? {
              ...DEFAULT_LINE_ART_BOOST,
              contrast: src.contrast,
              brightness: src.brightness,
            },
          )
          start(data, importOptionsFromLineArt(editObject), savedMask)
          return
        }
        if (!file) {
          if (!cancelled) setError('No image to import.')
          return
        }
        const { data } = await loadImageData(file)
        if (cancelled) return
        const tone = suggestTone(data)
        setBoost({ ...DEFAULT_LINE_ART_BOOST, ...tone })
        start(data, {
          ...defaultImportOptions(data.width, data.height, paperWidthMm, paperHeightMm),
          ...tone,
        })
      } catch {
        if (!cancelled) setError('Could not read image file.')
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [file, editObject, paperWidthMm, paperHeightMm])

  useEffect(() => {
    if (!isLineArt) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      const from = e.shiftKey ? maskFutureRef.current : maskPastRef.current
      const to = e.shiftKey ? maskPastRef.current : maskFutureRef.current
      const next = from.pop()
      if (!next || !maskRef.current) return
      to.push(maskRef.current)
      setMask(next)
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => globalThis.removeEventListener('keydown', onKeyDown)
  }, [isLineArt])

  const traceInput = useMemo<LineArtProcessInput | null>(() => {
    if (!options || !isLineArt) return null
    return {
      widthMm: options.widthMm,
      heightMm: options.heightMm,
      originX: options.originX,
      originY: options.originY,
      contrast: options.contrast,
      brightness: options.brightness,
      invert: options.invert,
      settings: options.lineArt,
      mask,
      maskSuppressStrength: suppressStrength,
      suppressEnabled,
      boost,
      boostEnabled,
    }
  }, [options, isLineArt, mask, suppressStrength, suppressEnabled, boost, boostEnabled])
  const { result: traced, busy } = useLineArtTrace(imageData, traceInput)

  const pixelGrid = useMemo(() => {
    if (!imageData || !options || isLineArt) return null
    return processImageData(imageData, options)
  }, [imageData, options, isLineArt])

  const lineArt = isLineArt ? (traced?.art ?? null) : null
  const renderPlot = useMemo(() => {
    if (lineArt) {
      return (ctx: CanvasRenderingContext2D, widthPx: number) => {
        renderLineArtPreview(ctx, lineArt, widthPx)
      }
    }
    if (pixelGrid) {
      return (ctx: CanvasRenderingContext2D, widthPx: number) => {
        renderPlotPreview(ctx, pixelGrid, widthPx)
      }
    }
    return null
  }, [lineArt, pixelGrid])

  const estimateInput = useMemo(() => {
    const object = lineArt ?? pixelGrid
    return object ? { object, canvasSize, pageRotation } : null
  }, [lineArt, pixelGrid, canvasSize, pageRotation])
  const estimate = usePlotEstimate(estimateInput)

  const activeTool = isLineArt ? maskTool : null
  const brushRadius = brushRadiusMm / (options?.widthMm ?? 1)
  const onPaintStart = useLineArtMaskPainting({
    surfaceRef,
    overlayRef,
    mask,
    tool: activeTool,
    brushRadius,
    showSuppress: suppressEnabled,
    showBoost: boostEnabled,
    onStrokeEnd: commitMask,
  })

  const scaleBrush = useCallback((factor: number) => {
    setBrushRadiusMm((r) => Math.max(BRUSH_MIN_MM, Math.min(BRUSH_MAX_MM, r * factor)))
  }, [])

  const patch = useCallback((partial: Partial<PngImportOptions>) => {
    setOptions((prev) => (prev ? { ...prev, ...partial } : prev))
  }, [])

  if (error || !options || !imageData) {
    return (
      <div className="text-dialog-overlay" onClick={error ? onCancel : undefined}>
        <div className="text-dialog" onClick={(e) => e.stopPropagation()}>
          <h3>{isEdit ? 'Edit import' : 'Import image'}</h3>
          <p className="text-dialog-pos">{error ?? 'Loading image…'}</p>
          {error && (
            <div className="text-dialog-actions">
              <button type="button" onClick={onCancel}>
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const patchStyle = (partial: Partial<PixelArtStyle>) =>
    patch({ style: { ...options.style, ...partial } })
  const patchLineArt = (partial: Partial<LineArtSettings>) =>
    patch({ lineArt: { ...options.lineArt, ...partial } })
  const setDensity = (cols: number) =>
    patch(computeGridFromDensity(cols, imageData.width, imageData.height))

  const setImportStyle = (style: ImportStyleId) => {
    if (style === 'lineArt') {
      patch({ importStyle: style })
      return
    }
    patch({
      importStyle: style,
      style: defaultStyleForKind(style),
      ...computeGridFromDensity(defaultDensity(style), imageData.width, imageData.height),
    })
  }

  /** Back to the starting sliders. Painted areas stay; they have their own clear buttons. */
  const resetSettings = () => {
    const tone = suggestTone(imageData)
    const { ditherEnabled, levels, invert, threshold, lineArt: lineArtDefaults } =
      defaultImportOptions(imageData.width, imageData.height, paperWidthMm, paperHeightMm)
    patch({ ...tone, ditherEnabled, levels, invert, threshold, lineArt: lineArtDefaults })
    if (options.importStyle === 'lineArt') {
      setBoost({ ...DEFAULT_LINE_ART_BOOST, ...tone })
      setSuppressStrength(1)
    } else {
      setImportStyle(options.importStyle)
    }
  }

  const selectTool = (tool: LineArtMaskTool | null) => {
    setMaskTool(tool)
    if (tool === 'boost') setBoostEnabled(true)
    if (tool === 'suppress') setSuppressEnabled(true)
  }

  const handleImport = () => {
    const name = file ? baseName(file.name) : editObject?.source?.name
    if (traceInput) {
      const art =
        traced?.input === traceInput ? traced.art : processLineArt(imageData, traceInput)
      const source = captureLineArtSource(imageData, {
        contrast: options.contrast,
        brightness: options.brightness,
        invert: options.invert,
        settings: options.lineArt,
        mask: mask && !lineArtMaskIsEmpty(mask) ? captureLineArtMask(mask) : undefined,
        maskSuppressStrength: suppressStrength,
        suppressEnabled,
        boost,
        boostEnabled,
        name,
      })
      onImport({ kind: 'lineArt', object: { ...art, source } }, editObject?.id)
    } else {
      if (!pixelGrid) return
      const source = capturePixelGridSource(imageData, options, name)
      onImport({ kind: 'pixelGrid', object: { ...pixelGrid, source } }, editObject?.id)
    }
    onCancel()
  }

  const settings = options.lineArt
  const hasBoost = mask != null && !maskChannelIsEmpty(mask.boost)
  const hasSuppress = mask != null && !maskChannelIsEmpty(mask.suppress)

  return (
    <div className="text-dialog-overlay" onClick={onCancel}>
      <form
        className="text-dialog png-import-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          handleImport()
        }}
      >
        <h3>{isEdit ? 'Edit import' : 'Image to plot'}</h3>
        <p className="text-dialog-pos">
          {isEdit ? 'Editing import' : (file?.name ?? 'Image')} · {imageData.width}×
          {imageData.height}px
        </p>

        <div className="png-import-body">
          <ImportPreview
            imageData={imageData}
            renderPlot={renderPlot}
            busy={busy}
            surfaceRef={surfaceRef}
            overlayRef={overlayRef}
            painting={activeTool != null}
            brushRadius={brushRadius}
            onPaintStart={onPaintStart}
            onBrushScale={scaleBrush}
            status={
              estimate.seconds != null && (
                <span
                  className={`import-preview-estimate${busy || estimate.busy ? ' stale' : ''}`}
                  title="Estimated plot time for this image"
                >
                  Plot time {formatPlotDuration(estimate.seconds)}
                </span>
              )
            }
          >
            {isLineArt && (
              <div className="line-art-mask-toolbar-row">
                {MASK_TOOLS.map(({ id, label, title }) => (
                  <button
                    key={label}
                    type="button"
                    title={title}
                    aria-pressed={maskTool === id}
                    className={`line-art-mask-tool ${id ?? 'move'}${maskTool === id ? ' active' : ''}`}
                    onClick={() => selectTool(id)}
                  >
                    {label}
                  </button>
                ))}
                {maskTool && (
                  <SliderRow
                    label="Brush size"
                    min={BRUSH_MIN_MM}
                    max={BRUSH_MAX_MM}
                    step={0.1}
                    value={brushRadiusMm}
                    onChange={setBrushRadiusMm}
                    format={(v) => `${v.toFixed(1)} mm`}
                  />
                )}
              </div>
            )}
          </ImportPreview>

          <div className="png-import-options">
            <div className="png-import-style-row">
              <label className="slider-label">
                Style
                <select
                  className="select-input"
                  value={options.importStyle}
                  onChange={(e) => setImportStyle(e.target.value as ImportStyleId)}
                >
                  {importStyleOptions(isEdit ? options.importStyle : undefined).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="png-compare-toggle" onClick={resetSettings}>
                Reset settings
              </button>
            </div>

            {isLineArt ? (
              <>
                <SliderRow
                  label="Detail"
                  min={0}
                  max={MAX_DETAIL}
                  step={1}
                  value={lineArtDetail(settings)}
                  onChange={(v) => patchLineArt(withLineArtDetail(settings, v))}
                  format={percent}
                />
                <p className="png-import-grid-hint">
                  Also adjusts threshold, smoothing and min line length
                  {lineArt ? ` · ${lineArt.paths.length} paths` : ''}
                </p>

                <div className="png-import-options-grid">
                  <SliderRow
                    label="Contrast"
                    min={0.25}
                    max={4}
                    step={0.05}
                    value={options.contrast}
                    onChange={(contrast) => patch({ contrast })}
                    format={times}
                  />
                  <SliderRow
                    label="Brightness"
                    min={-100}
                    max={100}
                    step={5}
                    value={options.brightness}
                    onChange={(brightness) => patch({ brightness })}
                  />
                  <SliderRow
                    label="Line threshold"
                    min={0.0005}
                    max={0.15}
                    step={0.0005}
                    value={settings.threshold}
                    onChange={(threshold) => patchLineArt({ threshold })}
                    format={(v) => v.toFixed(4)}
                  />
                  <SliderRow
                    label="Edge gain"
                    min={0.5}
                    max={4}
                    step={0.05}
                    value={settings.edgeGain}
                    onChange={(edgeGain) => patchLineArt({ edgeGain })}
                    format={times}
                  />
                  <SliderRow
                    label="Simplify"
                    min={0.05}
                    max={2.5}
                    step={0.05}
                    value={settings.simplify}
                    onChange={(simplify) => patchLineArt({ simplify })}
                    format={mm}
                  />
                  <SliderRow
                    label="Min line length"
                    min={0.3}
                    max={5}
                    step={0.1}
                    value={settings.minLineLength}
                    onChange={(minLineLength) => patchLineArt({ minLineLength })}
                    format={mm}
                  />
                </div>

                <fieldset className="mask-settings boost">
                  <div className="mask-settings-header">
                    <label>
                      <input
                        type="checkbox"
                        checked={boostEnabled}
                        onChange={(e) => setBoostEnabled(e.target.checked)}
                      />
                      Boosted areas
                    </label>
                    <button
                      type="button"
                      className="line-art-mask-clear"
                      disabled={!hasBoost}
                      onClick={() => clearMask('boost')}
                    >
                      Clear boost
                    </button>
                  </div>
                  {hasBoost || maskTool === 'boost' ? (
                    <div className="png-import-options-grid">
                      <SliderRow
                        label="Boost detail"
                        min={0}
                        max={MAX_DETAIL}
                        step={1}
                        value={boost.detail}
                        onChange={(detail) => setBoost({ ...boost, detail })}
                        format={percent}
                      />
                      <SliderRow
                        label="Boost sensitivity"
                        min={0.25}
                        max={8}
                        step={0.25}
                        value={boost.sensitivity}
                        onChange={(sensitivity) => setBoost({ ...boost, sensitivity })}
                        format={times}
                      />
                      <SliderRow
                        label="Boost contrast"
                        min={0.25}
                        max={4}
                        step={0.05}
                        value={boost.contrast}
                        onChange={(contrast) => setBoost({ ...boost, contrast })}
                        format={times}
                      />
                      <SliderRow
                        label="Boost brightness"
                        min={-100}
                        max={100}
                        step={5}
                        value={boost.brightness}
                        onChange={(brightness) => setBoost({ ...boost, brightness })}
                      />
                    </div>
                  ) : (
                    <p className="png-import-grid-hint">
                      Paint with Boost to give an area its own detail and contrast.
                    </p>
                  )}
                </fieldset>

                <fieldset className="mask-settings suppress">
                  <div className="mask-settings-header">
                    <label>
                      <input
                        type="checkbox"
                        checked={suppressEnabled}
                        onChange={(e) => setSuppressEnabled(e.target.checked)}
                      />
                      Suppressed areas
                    </label>
                    <button
                      type="button"
                      className="line-art-mask-clear"
                      disabled={!hasSuppress}
                      onClick={() => clearMask('suppress')}
                    >
                      Clear suppress
                    </button>
                    <button
                      type="button"
                      className="line-art-mask-clear"
                      disabled={!hasBoost && !hasSuppress}
                      onClick={() => clearMask('both')}
                    >
                      Clear both
                    </button>
                  </div>
                  {hasSuppress || maskTool === 'suppress' ? (
                    <SliderRow
                      label="Suppress strength"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round(suppressStrength * 100)}
                      onChange={(v) => setSuppressStrength(v / 100)}
                      format={percent}
                    />
                  ) : (
                    <p className="png-import-grid-hint">Paint with Suppress to remove lines.</p>
                  )}
                </fieldset>

                <details
                  className="png-import-advanced"
                  open={showAdvanced}
                  onToggle={(e) => setShowAdvanced(e.currentTarget.open)}
                >
                  <summary className="png-import-advanced-summary">Advanced settings</summary>
                  <div className="png-import-advanced-body">
                    <SliderRow
                      label="Hysteresis low"
                      min={0}
                      max={1}
                      step={0.01}
                      value={settings.hysteresisLow}
                      onChange={(hysteresisLow) => patchLineArt({ hysteresisLow })}
                      format={offWhenZero}
                    />
                    <SliderRow
                      label="Coherence filter"
                      min={0}
                      max={2}
                      step={0.01}
                      value={settings.coherenceFilter}
                      onChange={(coherenceFilter) => patchLineArt({ coherenceFilter })}
                      format={offWhenZero}
                    />
                    <p className="png-import-grid-hint png-import-options-span">
                      Hysteresis keeps faint lines only where they connect to strong ones. Coherence
                      removes strokes much shorter than the typical one.
                    </p>
                    <SliderRow
                      label="Scale ratio (k)"
                      min={1.2}
                      max={3}
                      step={0.05}
                      value={settings.k}
                      onChange={(k) => patchLineArt({ k })}
                      format={(v) => v.toFixed(2)}
                    />
                    <SliderRow
                      label="Gamma"
                      min={0.4}
                      max={2.5}
                      step={0.05}
                      value={settings.gamma}
                      onChange={(gamma) => patchLineArt({ gamma })}
                      format={(v) => v.toFixed(2)}
                    />
                    <SliderRow
                      label="Bilateral smooth"
                      min={0}
                      max={8}
                      step={1}
                      value={Math.round(settings.bilateralSpatial)}
                      onChange={(bilateralSpatial) => patchLineArt({ bilateralSpatial })}
                      format={(v) => (v <= 0 ? 'off' : `${v}px`)}
                    />
                    <SliderRow
                      label="Bilateral range"
                      min={0.03}
                      max={0.4}
                      step={0.01}
                      value={settings.bilateralRange}
                      onChange={(bilateralRange) => patchLineArt({ bilateralRange })}
                      format={(v) => v.toFixed(2)}
                      disabled={settings.bilateralSpatial <= 0}
                    />
                    <SliderRow
                      label="Smoothing"
                      min={0}
                      max={3}
                      step={1}
                      value={settings.smooth}
                      onChange={(smooth) => patchLineArt({ smooth })}
                    />
                    <SliderRow
                      label="Black point"
                      min={0}
                      max={120}
                      step={1}
                      value={settings.blackPoint}
                      onChange={(blackPoint) => patchLineArt({ blackPoint })}
                    />
                    <SliderRow
                      label="White point"
                      min={135}
                      max={255}
                      step={1}
                      value={settings.whitePoint}
                      onChange={(whitePoint) => patchLineArt({ whitePoint })}
                    />
                    <label className="slider-label">
                      <input
                        type="checkbox"
                        checked={options.invert}
                        onChange={(e) => patch({ invert: e.target.checked })}
                      />
                      Invert
                    </label>
                  </div>
                </details>
              </>
            ) : (
              <>
                {options.importStyle === 'hatch' && (
                  <div className="slider-label">
                    <span>Direction</span>
                    <div className="line-art-mask-toolbar-row" role="group" aria-label="Direction">
                      {HATCH_DIRECTIONS.map(({ id, label }) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={hatchDirection(options.style) === id}
                          className={`line-art-mask-tool move${hatchDirection(options.style) === id ? ' active' : ''}`}
                          onClick={() => patchStyle({ hatchAngle: id, hatchAngles: undefined })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {options.importStyle === 'wave' && (
                  <SliderRow
                    label="Line spacing"
                    min={0.8}
                    max={6}
                    step={0.1}
                    value={options.style.lineSpacingMm ?? DEFAULT_WAVE_SPACING_MM}
                    onChange={(lineSpacingMm) => patchStyle({ lineSpacingMm })}
                    format={mm}
                  />
                )}

                {options.importStyle === 'scribble' && (
                  <SliderRow
                    label="Scribble density"
                    min={10}
                    max={60}
                    step={1}
                    value={Math.round(options.style.minSize * 100)}
                    onChange={(v) => patchStyle({ minSize: v / 100 })}
                    format={percent}
                  />
                )}

                <SliderRow
                  label="Detail"
                  min={8}
                  max={maxGridDensity(options.importStyle)}
                  step={1}
                  value={options.cols}
                  onChange={setDensity}
                  format={() => `${options.cols} × ${options.rows}`}
                />

                {options.importStyle !== 'wave' && (
                  <label className="slider-label">
                    <input
                      type="checkbox"
                      checked={options.ditherEnabled}
                      onChange={(e) => patch({ ditherEnabled: e.target.checked })}
                    />
                    Dithering
                  </label>
                )}
                {options.importStyle !== 'wave' && !options.ditherEnabled && (
                  <SliderRow
                    label="Gray levels"
                    min={2}
                    max={8}
                    step={1}
                    value={options.levels}
                    onChange={(levels) => patch({ levels })}
                  />
                )}
                <SliderRow
                  label="Contrast"
                  min={0.25}
                  max={4}
                  step={0.05}
                  value={options.contrast}
                  onChange={(contrast) => patch({ contrast })}
                  format={times}
                />
                <SliderRow
                  label="Brightness"
                  min={-100}
                  max={100}
                  step={5}
                  value={options.brightness}
                  onChange={(brightness) => patch({ brightness })}
                />
                <label className="slider-label">
                  <input
                    type="checkbox"
                    checked={options.invert}
                    onChange={(e) => patch({ invert: e.target.checked })}
                  />
                  Invert
                </label>
              </>
            )}
          </div>
        </div>

        <div className="text-dialog-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            {isEdit ? 'Apply' : 'Import'}
          </button>
        </div>
      </form>
    </div>
  )
}
