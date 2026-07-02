import { useState } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { NEPTUNE4_PEN } from '@/core/gcode/machine-profiles'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { formatLayerDuration, formatPlotDuration } from '@/core/plot-timing'
import { applySpeedPreset } from '@/core/speed-presets'
import type { PlotPreviewLayer } from '@/core/plot-preview'
import { useEditorStore } from '@/hooks/useEditorStore'
import { usePlotPlayback } from '@/hooks/usePlotPlayback'
import { reorderPlotLayer } from '@/store/editor-store'

function roleLabel(role: PlotPreviewLayer['role']): string {
  if (role === 'content') return 'stroke'
  return role
}

export function PlotDurationDisplay() {
  const { preview } = usePlotPlayback()

  if (preview.totalDurationSec <= 0) return null

  return (
    <div
      className="plot-duration-display plot-duration-display--sidebar"
      aria-label={`Estimated plot time ${formatPlotDuration(preview.totalDurationSec)}`}
    >
      <span className="plot-duration-eyebrow">Estimated plot</span>
      <span className="plot-duration-value">{formatPlotDuration(preview.totalDurationSec)}</span>
      <span className="plot-duration-rule" aria-hidden />
    </div>
  )
}

function PlotExportButton() {
  const { scene, canvasSize, pageRotation, speedPreset } = useEditorStore()

  return (
    <button
      type="button"
      className="action-btn primary-export plot-sidebar-export"
      disabled={scene.objects.length === 0}
      onClick={() => {
        const profile = applySpeedPreset(NEPTUNE4_PEN, speedPreset)
        const { gcode, plan } = compileSceneToGcode(scene, canvasSize, pageRotation, { profile })
        if (plan.warnings.length > 0) {
          const proceed = globalThis.confirm(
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
  )
}

type PlotSidebarProps = {
  showEstimated?: boolean
}

export function PlotSidebar({ showEstimated = false }: PlotSidebarProps) {
  const {
    preview,
    activeLayerId,
    selectLayer,
    showToolhead,
    setShowToolhead,
    travelOpacity,
    setTravelOpacity,
    showFuturePreview,
    setShowFuturePreview,
  } = usePlotPlayback()
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null)

  return (
    <section className="toolbar-plot-sidebar">
      {showEstimated && <PlotDurationDisplay />}
      {preview.warnings.length > 0 && (
        <div className="plot-sidebar-warnings">
          {preview.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      <div className="plot-sidebar-toggles">
        <label className="slider-label slider-label-check">
          <input
            type="checkbox"
            checked={showToolhead}
            onChange={(e) => setShowToolhead(e.target.checked)}
          />
          Toolhead visualizer
        </label>
        <label className="slider-label">
          <span>Empty moves opacity</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(travelOpacity * 100)}
            onChange={(e) => setTravelOpacity(Number.parseInt(e.target.value, 10) / 100)}
          />
        </label>
        <label className="slider-label slider-label-check">
          <input
            type="checkbox"
            checked={showFuturePreview}
            onChange={(e) => setShowFuturePreview(e.target.checked)}
          />
          Future preview
        </label>
      </div>

      <div className="toolbar-plot-draw-order">
        <h2>Draw order</h2>
        {preview.layers.length === 0 ? (
          <p className="hint hint-flush">Add shapes to see plot layers</p>
        ) : (
          <ul className="draw-order-list">
            {preview.layers.map((layer, index) => (
              <li
                key={layer.id}
                draggable
                className={draggingLayerId === layer.id ? 'draw-order-dragging' : ''}
                onDragStart={(e) => {
                  setDraggingLayerId(layer.id)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/layerId', layer.id)
                }}
                onDragEnd={() => setDraggingLayerId(null)}
                onDragEnter={(e) => {
                  e.preventDefault()
                  const sourceLayerId = e.dataTransfer.getData('text/layerId')
                  if (!sourceLayerId || sourceLayerId === layer.id) return
                  reorderPlotLayer(sourceLayerId, layer.id)
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const sourceLayerId = e.dataTransfer.getData('text/layerId')
                  if (!sourceLayerId || sourceLayerId === layer.id) return
                  reorderPlotLayer(sourceLayerId, layer.id)
                }}
              >
                <button
                  type="button"
                  className={`draw-order-item ${activeLayerId === layer.id ? 'active' : ''}`}
                  onClick={() => selectLayer(layer)}
                >
                  <span className="draw-order-index">{index + 1}</span>
                  <span className="draw-order-body">
                    <span className="draw-order-label">{layer.label}</span>
                    <span className="draw-order-meta">
                      {roleLabel(layer.role)} · {formatLayerDuration(layer.durationSec)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <PlotExportButton />
    </section>
  )
}
