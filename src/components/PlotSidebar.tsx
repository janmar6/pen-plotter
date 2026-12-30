import { useState } from 'react'
import { formatLayerDuration, formatPlotDuration } from '@/core/plot-timing'
import type { PlotPreviewLayer } from '@/core/plot-preview'
import { usePlotPlayback } from '@/hooks/usePlotPlayback'
import { reorderPlotLayer } from '@/store/editor-store'

function roleLabel(role: PlotPreviewLayer['role']): string {
  if (role === 'content') return 'stroke'
  return role
}

type PlotDurationButtonProps = {
  previewOpen: boolean
  onClick: () => void
}

/** Shows the plot time; opens and closes the plot preview. */
export function PlotDurationButton({ previewOpen, onClick }: PlotDurationButtonProps) {
  const { preview } = usePlotPlayback()

  // Always there in the preview, since it's the way back.
  if (preview.totalDurationSec <= 0 && !previewOpen) return null

  return (
    <button
      type="button"
      className={`plot-duration-display${previewOpen ? ' active' : ''}`}
      aria-pressed={previewOpen}
      onClick={onClick}
    >
      <span className="plot-duration-eyebrow">Estimated plot</span>
      <span className="plot-duration-value">{formatPlotDuration(preview.totalDurationSec)}</span>
      <span className="plot-duration-action">{previewOpen ? 'Back to editor' : 'Show preview'}</span>
    </button>
  )
}

type PlotSidebarProps = {
  onExportGcode: () => void
}

export function PlotSidebar({ onExportGcode }: PlotSidebarProps) {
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
      {preview.warnings.length > 0 && (
        <div className="plot-sidebar-warnings">
          {preview.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      <details className="tool-group-details">
        <summary>Preview options</summary>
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
      </details>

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
                <span className="draw-order-move">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Draw ${layer.label} earlier`}
                    disabled={index === 0}
                    onClick={() => reorderPlotLayer(layer.id, preview.layers[index - 1].id)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Draw ${layer.label} later`}
                    disabled={index === preview.layers.length - 1}
                    onClick={() => reorderPlotLayer(layer.id, preview.layers[index + 1].id)}
                  >
                    ↓
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        className="action-btn primary-export plot-sidebar-export"
        disabled={preview.moves.length === 0}
        onClick={onExportGcode}
      >
        Export G-code
      </button>
    </section>
  )
}
