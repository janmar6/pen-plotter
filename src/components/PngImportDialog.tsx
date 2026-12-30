import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ClassicLineArtOptions } from '@/components/ClassicLineArtOptions'
import { ImportPreview, type ImagePart } from '@/components/ImportPreview'
import { LineArtOptions, type PhotoTool } from '@/components/LineArtOptions'
import { useLineArtMaskPainting } from '@/components/LineArtMaskBrush'
import { SliderRow } from '@/components/SliderRow'
import { suggestTone } from '@/core/line-art-autotune'
import {
  captureLineArtMask,
  clearLineArtMaskChannel,
  cropLineArtMask,
  createEmptyLineArtMask,
  lineArtMaskIsEmpty,
  lineArtMaskSize,
  loadLineArtMaskAsync,
  maskChannelIsEmpty,
  type LineArtMaskData,
} from '@/core/line-art-mask'
import {
  captureLineArtSource,
  DEFAULT_LINE_ART_BOOST,
  MAX_DETAIL,
  processLineArt,
  renderLineArtPreview,
  type LineArtProcessInput,
} from '@/core/line-art'
import { LINE_ART_START } from '@/core/line-art-looks'
import { cutMask } from '@/core/photo-cut'
import type { PhotoMask } from '@/core/photo-parts'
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
import { shortcutLabel } from '@/core/shortcut-label'
import { formatPlotDuration } from '@/core/plot-timing'
import { useEditorStore } from '@/hooks/useEditorStore'
import { useLineArtTrace } from '@/hooks/useLineArtTrace'
import { usePhotoPeople } from '@/hooks/usePhotoPeople'
import { usePlotEstimate } from '@/hooks/usePlotEstimate'
import { DialogOverlay } from './DialogOverlay'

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
const MASK_TOOLS: { id: PhotoTool | null; label: string; title: string }[] = [
  { id: null, label: 'Move', title: 'Pan the preview' },
  { id: 'boost', label: 'More lines', title: 'Paint where you want more and finer lines' },
  { id: 'suppress', label: 'Fewer lines', title: 'Paint where you want lines gone' },
  { id: 'erase', label: 'Eraser', title: 'Erase painted “more” and “fewer” areas' },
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

  const [mask, setMask] = useState<LineArtMaskData | null>(null)
  const [maskTool, setMaskTool] = useState<PhotoTool | null>(null)
  const [isPicking, setIsPicking] = useState(false)
  const [pickError, setPickError] = useState(false)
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
  /** What the picture was before it was cropped, first crop first. */
  const [uncropped, setUncropped] = useState<{ image: ImageData; options: PngImportOptions; mask: LineArtMaskData | null } | null>(null)

  maskRef.current = mask
  const isLineArt = options?.importStyle === 'lineArt'
  const isClassic = options?.lineArt.method === 'classic'
  const search = usePhotoPeople(imageData, isLineArt && !isClassic)
  const people = search.state === 'done' ? search.people : null
  const hasPeople = useMemo(() => {
    if (!people) return false
    const { values } = people.person
    return people.faces.length > 0 || values.filter((v) => v > 0.6).length > values.length * 0.03
  }, [people])

  const commitMask = (next: LineArtMaskData) => {
    if (maskRef.current) {
      maskPastRef.current.push(maskRef.current)
      if (maskPastRef.current.length > MASK_HISTORY_MAX) maskPastRef.current.shift()
      maskFutureRef.current = []
    }
    setMask(next)
  }

  const clearMask = (channel: 'suppress' | 'boost' | 'cut') => {
    if (mask) commitMask(clearLineArtMaskChannel(mask, channel))
  }

  useEffect(() => {
    let cancelled = false
    setError(null)

    setUncropped(null)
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
          lineArt: LINE_ART_START,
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

  const undoMask = useCallback((isRedo = false) => {
    const [from, to] = isRedo ? [maskFutureRef.current, maskPastRef.current] : [maskPastRef.current, maskFutureRef.current]
    const next = from.pop()
    if (!next || !maskRef.current) return
    to.push(maskRef.current)
    setMask(next)
  }, [])

  useEffect(() => {
    if (!isLineArt) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      undoMask(e.shiftKey)
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => globalThis.removeEventListener('keydown', onKeyDown)
  }, [isLineArt, undoMask])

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
      people,
    }
  }, [options, isLineArt, people, mask, suppressStrength, suppressEnabled, boost, boostEnabled])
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
  const paintTool = activeTool === 'pick' ? null : activeTool
  const brushRadius = brushRadiusMm / (options?.widthMm ?? 1)
  const onBrushStart = useLineArtMaskPainting({
    surfaceRef,
    overlayRef,
    mask,
    tool: paintTool,
    brushRadius,
    showSuppress: suppressEnabled,
    showBoost: boostEnabled,
    onStrokeEnd: commitMask,
  })

  /** Keeps something in the photo and cuts the rest, or adds it to what is kept already. */
  const keepShape = (shape: PhotoMask, isAdded: boolean) => {
    const current = maskRef.current
    if (!imageData || !current) return
    const cut = cutMask(imageData, shape, current.width, current.height)
    // Without its background a shape has gaps where it looked like what was behind it.
    if (!isAdded) patchLineArt({ outline: true })
    commitMask({ ...current, cut: isAdded ? cut.map((v, i) => Math.min(v, current.cut[i])) : cut })
  }

  const keepPeople = () => {
    if (people) keepShape(people.person, false)
    if (maskTool === 'pick') setMaskTool(null)
  }

  const pickThing = async (e: ReactPointerEvent) => {
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!imageData || !rect || isPicking || e.button !== 0) return
    const at = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
    if (at.x < 0 || at.y < 0 || at.x > 1 || at.y > 1) return
    setIsPicking(true)
    try {
      const { findThing } = await import('@/core/photo-parts')
      const thing = await findThing(imageData, at)
      keepShape(thing, maskRef.current != null && !maskChannelIsEmpty(maskRef.current.cut))
    } catch (failure) {
      console.warn('Could not find the thing that was clicked', failure)
      setPickError(true)
    } finally {
      setIsPicking(false)
    }
  }
  const onPaintStart = activeTool === 'pick' ? pickThing : onBrushStart

  const patch = useCallback((partial: Partial<PngImportOptions>) => {
    setOptions((prev) => (prev ? { ...prev, ...partial } : prev))
  }, [])

  const renderPhoto = useCallback(
    (canvas: HTMLCanvasElement) => {
      if (!imageData) return
      canvas.width = imageData.width
      canvas.height = imageData.height
      canvas.getContext('2d')?.putImageData(imageData, 0, 0)
    },
    [imageData],
  )

  /** Keeps one part of the picture, as large as fits where the whole one was. */
  const crop = (part: ImagePart) => {
    if (!imageData || !options) return
    const [x, y] = [Math.floor(part.x * imageData.width), Math.floor(part.y * imageData.height)]
    const width = Math.max(1, Math.min(imageData.width - x, Math.round(part.width * imageData.width)))
    const height = Math.max(1, Math.min(imageData.height - y, Math.round(part.height * imageData.height)))
    if (width < 16 || height < 16) return
    const piece = new ImageData(width, height)
    for (let row = 0; row < height; row++) {
      const from = ((y + row) * imageData.width + x) * 4
      piece.data.set(imageData.data.subarray(from, from + width * 4), row * width * 4)
    }
    // A new picture may use the whole page; one that's being edited stays inside its old frame.
    const page = defaultImportOptions(width, height, paperWidthMm, paperHeightMm)
    const scale = Math.min(options.widthMm / width, options.heightMm / height)
    const place = isEdit
      ? {
          widthMm: width * scale,
          heightMm: height * scale,
          originX: options.originX + (options.widthMm - width * scale) / 2,
          originY: options.originY + (options.heightMm - height * scale) / 2,
        }
      : { widthMm: page.widthMm, heightMm: page.heightMm, originX: page.originX, originY: page.originY }
    setUncropped((first) => first ?? { image: imageData, options, mask })
    maskPastRef.current = []
    maskFutureRef.current = []
    if (mask) setMask(cropLineArtMask(mask, part, lineArtMaskSize(width, height)))
    setImageData(piece)
    patch({ ...place, ...computeGridFromDensity(options.cols, width, height) })
  }

  const undoCrop = () => {
    if (!uncropped) return
    const { widthMm, heightMm, originX, originY } = uncropped.options
    maskPastRef.current = []
    maskFutureRef.current = []
    setMask(uncropped.mask)
    setImageData(uncropped.image)
    patch({ widthMm, heightMm, originX, originY, ...computeGridFromDensity(uncropped.options.cols, uncropped.image.width, uncropped.image.height) })
    setUncropped(null)
  }

  const scaleBrush = useCallback((factor: number) => {
    setBrushRadiusMm((r) => Math.max(BRUSH_MIN_MM, Math.min(BRUSH_MAX_MM, r * factor)))
  }, [])

  if (error || !options || !imageData) {
    return (
      <DialogOverlay onClose={onCancel}>
        <div className="text-dialog">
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
      </DialogOverlay>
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
    patch({ ...tone, ditherEnabled, levels, invert, threshold, lineArt: isClassic ? lineArtDefaults : LINE_ART_START })
    if (options.importStyle === 'lineArt') {
      setBoost({ ...DEFAULT_LINE_ART_BOOST, ...tone })
      setSuppressStrength(1)
    } else {
      setImportStyle(options.importStyle)
    }
  }

  const selectTool = (tool: PhotoTool | null) => {
    setPickError(false)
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
  const hasCut = mask != null && !maskChannelIsEmpty(mask.cut)
  const hasSuppress = mask != null && !maskChannelIsEmpty(mask.suppress)

  return (
    <DialogOverlay onClose={onCancel}>
      <form
        className="text-dialog png-import-dialog"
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
            aspect={imageData.width / imageData.height}
            renderPhoto={renderPhoto}
            renderPlot={renderPlot}
            busy={busy}
            surfaceRef={surfaceRef}
            overlayRef={overlayRef}
            painting={activeTool != null}
            brushRadius={paintTool ? brushRadius : 0}
            onPaintStart={onPaintStart}
            onBrushScale={scaleBrush}
            onCrop={crop}
            onUncrop={uncropped ? undoCrop : undefined}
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
                <button
                  type="button"
                  className="line-art-mask-tool"
                  title={`Undo the last painting or cutting (${shortcutLabel('Z')})`}
                  disabled={maskPastRef.current.length === 0}
                  onClick={() => undoMask()}
                >
                  Undo
                </button>
                {paintTool && (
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
                {pickError && (
                  <p className="png-import-grid-hint">
                    Finding things by clicking doesn’t work in this browser. Use Cut to paint the background away.
                  </p>
                )}

                {(isClassic || hasBoost || maskTool === 'boost') && (
                <fieldset className="mask-settings boost">
                  <div className="mask-settings-header">
                    <label>
                      <input
                        type="checkbox"
                        checked={boostEnabled}
                        onChange={(e) => setBoostEnabled(e.target.checked)}
                      />
                      More lines here
                    </label>
                    <button
                      type="button"
                      className="line-art-mask-clear"
                      disabled={!hasBoost}
                      onClick={() => clearMask('boost')}
                    >
                      Clear
                    </button>
                  </div>
                  {hasBoost || maskTool === 'boost' ? (
                    <div className="png-import-options-grid">
                      <SliderRow
                        label="Fineness"
                        min={0}
                        max={MAX_DETAIL}
                        step={1}
                        value={boost.detail}
                        onChange={(detail) => setBoost({ ...boost, detail })}
                        format={percent}
                      />
                      <SliderRow
                        label="Amount"
                        min={0.25}
                        max={8}
                        step={0.25}
                        value={boost.sensitivity}
                        onChange={(sensitivity) => setBoost({ ...boost, sensitivity })}
                        format={times}
                      />
                      {isClassic && (
                        <>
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
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="png-import-grid-hint">
                      Paint with More lines to give an area its own detail and contrast.
                    </p>
                  )}
                </fieldset>
                )}

                {(isClassic || hasSuppress || maskTool === 'suppress') && (
                <fieldset className="mask-settings suppress">
                  <div className="mask-settings-header">
                    <label>
                      <input
                        type="checkbox"
                        checked={suppressEnabled}
                        onChange={(e) => setSuppressEnabled(e.target.checked)}
                      />
                      Fewer lines here
                    </label>
                    <button
                      type="button"
                      className="line-art-mask-clear"
                      disabled={!hasSuppress}
                      onClick={() => clearMask('suppress')}
                    >
                      Clear
                    </button>
                  </div>
                  {hasSuppress || maskTool === 'suppress' ? (
                    <SliderRow
                      label="Strength"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round(suppressStrength * 100)}
                      onChange={(v) => setSuppressStrength(v / 100)}
                      format={percent}
                    />
                  ) : (
                    <p className="png-import-grid-hint">Paint with Fewer lines to remove lines.</p>
                  )}
                </fieldset>
                )}

                {isClassic ? (
                  <ClassicLineArtOptions
                    settings={settings}
                    paths={lineArt?.paths.length ?? null}
                    contrast={options.contrast}
                    brightness={options.brightness}
                    invert={options.invert}
                    onSettings={patchLineArt}
                    onTone={patch}
                  />
                ) : (
                  <LineArtOptions
                    settings={settings}
                    onSettings={patchLineArt}
                    invert={options.invert}
                    onInvert={(invert) => patch({ invert })}
                    search={search.state}
                    faces={people?.faces.length ?? 0}
                    hasPeople={hasPeople}
                    tool={maskTool}
                    onTool={selectTool}
                    hasCut={hasCut}
                    isPicking={isPicking}
                    onKeepPeople={keepPeople}
                    onKeepAll={() => {
                      if (hasCut) clearMask('cut')
                      if (maskTool === 'pick') setMaskTool(null)
                    }}
                  />
                )}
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
    </DialogOverlay>
  )
}
