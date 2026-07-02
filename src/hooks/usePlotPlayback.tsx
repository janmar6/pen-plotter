import {
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { DEFAULT_CANVAS_SIZE } from '@/core/canvas-sizes'
import {
  compileSceneToPreviewPlan,
  type PlotPreviewLayer,
  type PlotPreviewPlan,
} from '@/core/plot-preview'
import { moveIndexForTime } from '@/core/plot-timing'
import { NEPTUNE4_PEN } from '@/core/gcode/machine-profiles'
import { applySpeedPreset } from '@/core/speed-presets'
import { useEditorStore } from '@/hooks/useEditorStore'
import { selectObject } from '@/store/editor-store'

type PlotPlaybackContextValue = {
  preview: PlotPreviewPlan
  scrubTimeSec: number
  scrubIndex: number
  setScrubTimeSec: (sec: number) => void
  showToolhead: boolean
  setShowToolhead: (enabled: boolean) => void
  travelOpacity: number
  setTravelOpacity: (value: number) => void
  showFuturePreview: boolean
  setShowFuturePreview: (enabled: boolean) => void
  activeLayerId: string | null
  selectLayer: (layer: PlotPreviewLayer) => void
  seekToLayerEnd: (layer: PlotPreviewLayer) => void
}

const PlotPlaybackContext = createContext<PlotPlaybackContextValue | null>(null)

function emptyPreview(): PlotPreviewPlan {
  return compileSceneToPreviewPlan({ objects: [] }, DEFAULT_CANVAS_SIZE, 0)
}

function layerAtTime(preview: PlotPreviewPlan, timeSec: number): PlotPreviewLayer | undefined {
  return preview.layers.find((l) => timeSec >= l.startSec && timeSec <= l.endSec)
}

export function PlotPlaybackProvider({ children }: { children: ReactNode }) {
  const { scene, canvasSize, pageRotation, selectedIds, speedPreset } = useEditorStore()
  const deferredScene = useDeferredValue(scene)
  const [scrubTimeSec, setScrubTimeSecState] = useState(0)
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null)
  const [showToolhead, setShowToolhead] = useState(false)
  const [travelOpacity, setTravelOpacity] = useState(0.06)
  const [showFuturePreview, setShowFuturePreview] = useState(true)

  const activeProfile = useMemo(() => applySpeedPreset(NEPTUNE4_PEN, speedPreset), [speedPreset])

  const preview = useMemo(() => {
    try {
      return compileSceneToPreviewPlan(deferredScene, canvasSize, pageRotation, {
        profile: activeProfile,
      })
    } catch (err) {
      console.error('Plot preview failed:', err)
      return emptyPreview()
    }
  }, [deferredScene, canvasSize, pageRotation, activeProfile])

  const scrubIndex = useMemo(
    () => moveIndexForTime(preview.moveTimings, scrubTimeSec),
    [preview.moveTimings, scrubTimeSec],
  )

  const selectedObjectId = selectedIds.length === 1 ? selectedIds[0] : null
  const layerKey = preview.layers.map((l) => l.id).join(',')
  const prevSelectedObject = useRef<string | null>(null)

  const setScrubTimeSec = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(sec, preview.totalDurationSec))
      setScrubTimeSecState(clamped)
      const layer = layerAtTime(preview, clamped)
      if (layer) setActiveLayerId(layer.id)
    },
    [preview],
  )

  const seekToLayerEnd = useCallback(
    (layer: PlotPreviewLayer) => {
      setActiveLayerId(layer.id)
      setScrubTimeSecState(layer.endSec)
    },
    [],
  )

  const selectLayer = useCallback(
    (layer: PlotPreviewLayer) => {
      selectObject(layer.objectId)
      seekToLayerEnd(layer)
    },
    [seekToLayerEnd],
  )

  useEffect(() => {
    setScrubTimeSecState((prev) => Math.min(prev, preview.totalDurationSec))
  }, [preview.totalDurationSec, scene.objects.length])

  useEffect(() => {
    if (selectedObjectId && selectedObjectId !== prevSelectedObject.current) {
      const objectLayers = preview.layers.filter((l) => l.objectId === selectedObjectId)
      const lastLayer = objectLayers[objectLayers.length - 1]
      if (lastLayer) {
        setActiveLayerId(lastLayer.id)
        setScrubTimeSecState(lastLayer.endSec)
      }
    }
    if (!selectedObjectId) {
      setActiveLayerId(null)
    }
    prevSelectedObject.current = selectedObjectId
  }, [selectedObjectId, layerKey, preview])

  const value = useMemo(
    () => ({
      preview,
      scrubTimeSec,
      scrubIndex,
      setScrubTimeSec,
      showToolhead,
      setShowToolhead,
      travelOpacity,
      setTravelOpacity,
      showFuturePreview,
      setShowFuturePreview,
      activeLayerId,
      selectLayer,
      seekToLayerEnd,
    }),
    [
      preview,
      scrubTimeSec,
      scrubIndex,
      setScrubTimeSec,
      showToolhead,
      setShowToolhead,
      travelOpacity,
      setTravelOpacity,
      showFuturePreview,
      setShowFuturePreview,
      activeLayerId,
      selectLayer,
      seekToLayerEnd,
    ],
  )

  return (
    <PlotPlaybackContext.Provider value={value}>{children}</PlotPlaybackContext.Provider>
  )
}

export function usePlotPlayback(): PlotPlaybackContextValue {
  const ctx = useContext(PlotPlaybackContext)
  if (!ctx) {
    throw new Error('usePlotPlayback must be used within PlotPlaybackProvider')
  }
  return ctx
}
