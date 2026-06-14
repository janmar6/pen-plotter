import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  captureLineArtSource,
  processLineArt,
  renderLineArtPreview,
} from '@/core/line-art'
import {
  capturePixelGridSource,
  computeGridFromDensity,
  defaultImportOptions,
  IMPORT_STYLE_OPTIONS,
  importOptionsFromGrid,
  importOptionsFromLineArt,
  loadImageData,
  loadImageDataFromUrl,
  processImageData,
  renderBeforePreview,
  renderPlotPreview,
  type ImportStyleId,
  type PngImportOptions,
} from '@/core/pixel-art'
import type { LineArt, LineArtSettings, PixelArtStyle, PixelGrid } from '@/core/scene-model'
import { PEN_VISUAL_WIDTH } from '@/core/scene-model'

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

const PREVIEW_WIDTH = 400

function defaultStyleForKind(kind: PixelArtStyle['kind']): PixelArtStyle {
  switch (kind) {
    case 'scribble':
      return { kind: 'scribble', minSize: 0.25, maxSize: 0.5 }
    case 'hatch':
      return { kind: 'hatch', minSize: 0.12, maxSize: 0.42, hatchAngles: 4 }
    default:
      return { kind: 'circle', minSize: 0.12, maxSize: 0.42 }
  }
}

type ComparePreviewProps = {
  beforeRef: RefObject<HTMLCanvasElement | null>
  afterRef: RefObject<HTMLCanvasElement | null>
  ready: boolean
}

function ComparePreview({ beforeRef, afterRef, ready }: ComparePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [split, setSplit] = useState(0.5)
  const draggingRef = useRef(false)

  const setSplitFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = (clientX - rect.left) / rect.width
    setSplit(Math.max(0.04, Math.min(0.96, x)))
  }, [])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return
      setSplitFromClientX(e.clientX)
    }
    const onUp = () => {
      draggingRef.current = false
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [setSplitFromClientX])

  return (
    <div
      ref={containerRef}
      className="png-compare"
      onPointerDown={(e) => {
        if (e.button !== 0 || !ready) return
        draggingRef.current = true
        containerRef.current?.setPointerCapture(e.pointerId)
        setSplitFromClientX(e.clientX)
      }}
    >
      <canvas ref={beforeRef} className="png-import-canvas png-compare-layer" />
      <div
        className="png-compare-after"
        style={{ clipPath: `inset(0 0 0 ${split * 100}%)` }}
      >
        <canvas ref={afterRef} className="png-import-canvas png-compare-layer png-compare-layer-overlay" />
      </div>
      <div className="png-compare-handle" style={{ left: `${split * 100}%` }}>
        <span className="png-compare-grip" aria-hidden />
      </div>
      <span className="png-compare-label png-compare-label-before">Before</span>
      <span className="png-compare-label png-compare-label-after">
        After · {PEN_VISUAL_WIDTH} mm pen
      </span>
    </div>
  )
}

function patchLineArt(settings: Partial<LineArtSettings>) {
  return (prev: PngImportOptions): PngImportOptions => ({
    ...prev,
    lineArt: { ...prev.lineArt, ...settings },
  })
}

export function PngImportDialog({
  file,
  editObject,
  paperWidthMm,
  paperHeightMm,
  onImport,
  onCancel,
}: Props) {
  const [imageData, setImageData] = useState<ImageData | null>(null)
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 })
  const [options, setOptions] = useState<PngImportOptions | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [previewReady, setPreviewReady] = useState(false)
  const beforeRef = useRef<HTMLCanvasElement>(null)
  const afterRef = useRef<HTMLCanvasElement>(null)
  const isEdit = editObject != null

  useEffect(() => {
    let cancelled = false
    setError(null)

    async function load() {
      try {
        if (editObject?.source) {
          const src = editObject.source
          const data = await loadImageDataFromUrl(src.imageDataUrl, src.imageWidth, src.imageHeight)
          if (cancelled) return
          setImageData(data)
          setImageSize({ width: data.width, height: data.height })
          setOptions(
            editObject.type === 'lineArt'
              ? importOptionsFromLineArt(editObject)
              : importOptionsFromGrid(editObject),
          )
          return
        }
        if (!file) {
          if (!cancelled) setError('No image to import.')
          return
        }
        const { data } = await loadImageData(file)
        if (cancelled) return
        setImageData(data)
        setImageSize({ width: data.width, height: data.height })
        setOptions(defaultImportOptions(data.width, data.height, paperWidthMm, paperHeightMm))
      } catch {
        if (!cancelled) setError('Could not read image file.')
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [file, editObject, paperWidthMm, paperHeightMm])

  const isLineArt = options?.importStyle === 'lineArt'

  const previewPixelGrid = useMemo(() => {
    if (!imageData || !options || isLineArt) return null
    return processImageData(imageData, options)
  }, [imageData, options, isLineArt])

  const previewLineArt = useMemo(() => {
    if (!imageData || !options || !isLineArt) return null
    return processLineArt(imageData, {
      widthMm: options.widthMm,
      heightMm: options.heightMm,
      originX: options.originX,
      originY: options.originY,
      contrast: options.contrast,
      brightness: options.brightness,
      invert: options.invert,
      settings: options.lineArt,
    })
  }, [imageData, options, isLineArt])

  useEffect(() => {
    const canvas = beforeRef.current
    if (!canvas || !imageData) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    renderBeforePreview(ctx, imageData, PREVIEW_WIDTH)
    setPreviewReady(false)
  }, [imageData])

  useEffect(() => {
    const canvas = afterRef.current
    if (!canvas || !options) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    if (isLineArt && previewLineArt) {
      renderLineArtPreview(ctx, previewLineArt, PREVIEW_WIDTH)
      setPreviewReady(true)
    } else if (previewPixelGrid) {
      renderPlotPreview(ctx, previewPixelGrid, PREVIEW_WIDTH)
      setPreviewReady(true)
    }
  }, [previewPixelGrid, previewLineArt, options, isLineArt])

  const patch = (partial: Partial<PngImportOptions>) => {
    setOptions((prev) => (prev ? { ...prev, ...partial } : prev))
  }

  const patchStyle = (partial: Partial<PixelArtStyle>) => {
    setOptions((prev) => (prev ? { ...prev, style: { ...prev.style, ...partial } } : prev))
  }

  const handleImport = () => {
    if (!imageData || !options) return

    if (isLineArt) {
      if (!previewLineArt) return
      const source = captureLineArtSource(imageData, {
        contrast: options.contrast,
        brightness: options.brightness,
        invert: options.invert,
        settings: options.lineArt,
      })
      onImport({ kind: 'lineArt', object: { ...previewLineArt, source } }, editObject?.id)
    } else {
      if (!previewPixelGrid) return
      const cellCount = previewPixelGrid.cols * previewPixelGrid.rows
      if (cellCount > 10000) {
        const proceed = window.confirm(
          `This grid is ${previewPixelGrid.cols}×${previewPixelGrid.rows} (${cellCount} cells). Import anyway?`,
        )
        if (!proceed) return
      }
      const source = capturePixelGridSource(imageData, options)
      onImport({ kind: 'pixelGrid', object: { ...previewPixelGrid, source } }, editObject?.id)
    }
    onCancel()
  }

  if (error) {
    return (
      <div className="text-dialog-overlay" onClick={onCancel}>
        <div className="text-dialog png-import-dialog" onClick={(e) => e.stopPropagation()}>
          <h3>{isEdit ? 'Edit import' : 'Import PNG'}</h3>
          <p className="text-dialog-pos">{error}</p>
          <div className="text-dialog-actions">
            <button type="button" onClick={onCancel}>
              Close
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!options || !imageData) {
    return (
      <div className="text-dialog-overlay">
        <div className="text-dialog png-import-dialog">
          <h3>{isEdit ? 'Edit import' : 'Import PNG'}</h3>
          <p className="text-dialog-pos">Loading image…</p>
        </div>
      </div>
    )
  }

  const imageW = imageSize.width
  const imageH = imageSize.height

  const setDensity = (densityCols: number) => {
    const { cols, rows } = computeGridFromDensity(densityCols, imageW, imageH)
    patch({ cols, rows })
  }

  const setImportStyle = (style: ImportStyleId) => {
    if (style === 'lineArt') {
      patch({ importStyle: 'lineArt' })
    } else {
      patch({ importStyle: style, style: defaultStyleForKind(style) })
    }
  }

  const lineCount = previewLineArt?.paths.length ?? 0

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
        <h3>{isEdit ? 'Edit import' : 'PNG to plot'}</h3>
        <p className="text-dialog-pos">
          {isEdit
            ? `${imageSize.width}×${imageSize.height}px · double-click to edit anytime`
            : `${file?.name ?? 'Image'} · ${imageSize.width}×${imageSize.height}px · drag preview to compare`}
        </p>

        <div className="png-import-body">
          <ComparePreview beforeRef={beforeRef} afterRef={afterRef} ready={previewReady} />

          <div className="png-import-options">
            <label className="slider-label">
              Style
              <select
                className="select-input"
                value={options.importStyle}
                onChange={(e) => setImportStyle(e.target.value as ImportStyleId)}
              >
                {IMPORT_STYLE_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            {isLineArt ? (
              <>
                <label className="slider-label">
                  Detail (sigma)
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={40}
                      max={250}
                      step={5}
                      value={Math.round(options.lineArt.sigma * 100)}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev ? patchLineArt({ sigma: parseInt(e.target.value, 10) / 100 })(prev) : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.sigma.toFixed(2)}</span>
                  </div>
                </label>
                <p className="png-import-grid-hint">Lower = finer lines (eyes, hair strands).</p>

                <label className="slider-label">
                  Scale ratio (k)
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={120}
                      max={240}
                      step={5}
                      value={Math.round(options.lineArt.k * 100)}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev ? patchLineArt({ k: parseInt(e.target.value, 10) / 100 })(prev) : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.k.toFixed(2)}</span>
                  </div>
                </label>

                <label className="slider-label">
                  Line threshold
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={3}
                      max={35}
                      step={1}
                      value={Math.round(options.lineArt.threshold * 100)}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev
                            ? patchLineArt({ threshold: parseInt(e.target.value, 10) / 100 })(prev)
                            : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.threshold.toFixed(2)}</span>
                  </div>
                </label>
                <p className="png-import-grid-hint">Higher = fewer lines (less noise).</p>

                <label className="slider-label">
                  Smoothing
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={1}
                      value={options.lineArt.smooth}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev ? patchLineArt({ smooth: parseInt(e.target.value, 10) })(prev) : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.smooth}</span>
                  </div>
                </label>
                <p className="png-import-grid-hint">Softens skin texture before edge detection.</p>

                <label className="slider-label">
                  Simplify
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={10}
                      max={250}
                      step={5}
                      value={Math.round(options.lineArt.simplify * 100)}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev
                            ? patchLineArt({ simplify: parseInt(e.target.value, 10) / 100 })(prev)
                            : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.simplify.toFixed(1)} mm</span>
                  </div>
                </label>

                <label className="slider-label">
                  Min line length
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={3}
                      max={50}
                      step={1}
                      value={Math.round(options.lineArt.minLineLength * 10)}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev
                            ? patchLineArt({ minLineLength: parseInt(e.target.value, 10) / 10 })(prev)
                            : prev,
                        )
                      }
                    />
                    <span className="range-slider-value">{options.lineArt.minLineLength.toFixed(1)} mm</span>
                  </div>
                </label>

                {lineCount > 0 && (
                  <p className="png-import-grid-hint">{lineCount} paths detected</p>
                )}
              </>
            ) : (
              <>
                <label className="slider-label">
                  Grid density
                  <div className="range-slider-row">
                    <input
                      type="range"
                      min={8}
                      max={128}
                      step={1}
                      value={options.cols}
                      onChange={(e) => setDensity(parseInt(e.target.value, 10))}
                    />
                    <span className="range-slider-value">
                      {options.cols} × {options.rows}
                    </span>
                  </div>
                </label>

                {options.importStyle === 'hatch' && (
                  <label className="slider-label">
                    Hatch angles
                    <div className="range-slider-row">
                      <input
                        type="range"
                        min={1}
                        max={8}
                        step={1}
                        value={options.style.hatchAngles ?? 4}
                        onChange={(e) =>
                          patchStyle({ hatchAngles: parseInt(e.target.value, 10) })
                        }
                      />
                      <span className="range-slider-value">{options.style.hatchAngles ?? 4}</span>
                    </div>
                  </label>
                )}

                {options.importStyle === 'scribble' && (
                  <label className="slider-label">
                    Scribble density
                    <div className="range-slider-row">
                      <input
                        type="range"
                        min={10}
                        max={60}
                        step={1}
                        value={Math.round(options.style.minSize * 100)}
                        onChange={(e) => {
                          const density = parseInt(e.target.value, 10) / 100
                          patchStyle({ minSize: density })
                        }}
                      />
                      <span className="range-slider-value">
                        {Math.round(options.style.minSize * 100)}%
                      </span>
                    </div>
                  </label>
                )}

                <label className="slider-label">
                  <input
                    type="checkbox"
                    checked={options.ditherEnabled}
                    onChange={(e) => patch({ ditherEnabled: e.target.checked })}
                  />
                  Dithering
                </label>

                {!options.ditherEnabled && (
                  <label className="slider-label">
                    Gray levels
                    <div className="range-slider-row">
                      <input
                        type="range"
                        min={2}
                        max={8}
                        step={1}
                        value={options.levels}
                        onChange={(e) => patch({ levels: parseInt(e.target.value, 10) })}
                      />
                      <span className="range-slider-value">{options.levels}</span>
                    </div>
                  </label>
                )}
              </>
            )}

            <label className="slider-label">
              Contrast
              <div className="range-slider-row">
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={5}
                  value={Math.round(options.contrast * 100)}
                  onChange={(e) => patch({ contrast: parseInt(e.target.value, 10) / 100 })}
                />
                <span className="range-slider-value">{options.contrast.toFixed(1)}×</span>
              </div>
            </label>

            <label className="slider-label">
              Brightness
              <div className="range-slider-row">
                <input
                  type="range"
                  min={-80}
                  max={80}
                  step={5}
                  value={options.brightness}
                  onChange={(e) => patch({ brightness: parseInt(e.target.value, 10) })}
                />
                <span className="range-slider-value">{options.brightness}</span>
              </div>
            </label>

            <label className="slider-label">
              <input
                type="checkbox"
                checked={options.invert}
                onChange={(e) => patch({ invert: e.target.checked })}
              />
              Invert
            </label>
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
