import { useState } from 'react'
import { lineArtDetail, MAX_DETAIL, withLineArtDetail } from '@/core/line-art'
import type { LineArtSettings } from '@/core/scene-model'
import { LINE_ART_START } from '@/core/line-art-looks'
import { SliderRow } from './SliderRow'

type Tone = { contrast: number; brightness: number; invert: boolean }

type Props = Tone & {
  settings: LineArtSettings
  paths: number | null
  onSettings: (partial: Partial<LineArtSettings>) => void
  onTone: (partial: Partial<Tone>) => void
}

const percent = (v: number) => `${Math.round(v)}%`
const times = (v: number) => `${v.toFixed(2)}×`
const mm = (v: number) => `${v.toFixed(2)} mm`
const offWhenZero = (v: number) => (v <= 0 ? 'off' : v.toFixed(2))

/** The controls of the first line finder, so drawings made with it can still be adjusted. */
export function ClassicLineArtOptions({ settings, paths, contrast, brightness, invert, onSettings, onTone }: Props) {
  const [showAdvanced, setShowAdvanced] = useState(false)
  return (
    <>
      <div className="line-art-note">
        <p className="png-import-grid-hint">This drawing was traced with the first line finder.</p>
        <button type="button" className="png-compare-toggle" onClick={() => onSettings({ ...LINE_ART_START, simplify: settings.simplify })}>
          Use the new one
        </button>
      </div>
      <SliderRow
        label="Detail"
        min={0}
        max={MAX_DETAIL}
        step={1}
        value={lineArtDetail(settings)}
        onChange={(v) => onSettings(withLineArtDetail(settings, v))}
        format={percent}
      />
      <p className="png-import-grid-hint">
        Also adjusts threshold, smoothing and min line length
        {paths != null ? ` · ${paths} paths` : ''}
      </p>

      <div className="png-import-options-grid">
        <SliderRow
          label="Contrast"
          min={0.25}
          max={4}
          step={0.05}
          value={contrast}
          onChange={(contrast) => onTone({ contrast })}
          format={times}
        />
        <SliderRow
          label="Brightness"
          min={-100}
          max={100}
          step={5}
          value={brightness}
          onChange={(brightness) => onTone({ brightness })}
        />
        <SliderRow
          label="Line threshold"
          min={0.0005}
          max={0.15}
          step={0.0005}
          value={settings.threshold}
          onChange={(threshold) => onSettings({ threshold })}
          format={(v) => v.toFixed(4)}
        />
        <SliderRow
          label="Edge gain"
          min={0.5}
          max={4}
          step={0.05}
          value={settings.edgeGain}
          onChange={(edgeGain) => onSettings({ edgeGain })}
          format={times}
        />
        <SliderRow
          label="Simplify"
          min={0.05}
          max={2.5}
          step={0.05}
          value={settings.simplify}
          onChange={(simplify) => onSettings({ simplify })}
          format={mm}
        />
        <SliderRow
          label="Min line length"
          min={0.3}
          max={5}
          step={0.1}
          value={settings.minLineLength}
          onChange={(minLineLength) => onSettings({ minLineLength })}
          format={mm}
        />
      </div>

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
            onChange={(hysteresisLow) => onSettings({ hysteresisLow })}
            format={offWhenZero}
          />
          <SliderRow
            label="Coherence filter"
            min={0}
            max={2}
            step={0.01}
            value={settings.coherenceFilter}
            onChange={(coherenceFilter) => onSettings({ coherenceFilter })}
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
            onChange={(k) => onSettings({ k })}
            format={(v) => v.toFixed(2)}
          />
          <SliderRow
            label="Gamma"
            min={0.4}
            max={2.5}
            step={0.05}
            value={settings.gamma}
            onChange={(gamma) => onSettings({ gamma })}
            format={(v) => v.toFixed(2)}
          />
          <SliderRow
            label="Bilateral smooth"
            min={0}
            max={8}
            step={1}
            value={Math.round(settings.bilateralSpatial)}
            onChange={(bilateralSpatial) => onSettings({ bilateralSpatial })}
            format={(v) => (v <= 0 ? 'off' : `${v}px`)}
          />
          <SliderRow
            label="Bilateral range"
            min={0.03}
            max={0.4}
            step={0.01}
            value={settings.bilateralRange}
            onChange={(bilateralRange) => onSettings({ bilateralRange })}
            format={(v) => v.toFixed(2)}
            disabled={settings.bilateralSpatial <= 0}
          />
          <SliderRow
            label="Smoothing"
            min={0}
            max={3}
            step={1}
            value={settings.smooth}
            onChange={(smooth) => onSettings({ smooth })}
          />
          <SliderRow
            label="Black point"
            min={0}
            max={120}
            step={1}
            value={settings.blackPoint}
            onChange={(blackPoint) => onSettings({ blackPoint })}
          />
          <SliderRow
            label="White point"
            min={135}
            max={255}
            step={1}
            value={settings.whitePoint}
            onChange={(whitePoint) => onSettings({ whitePoint })}
          />
          <label className="slider-label">
            <input
              type="checkbox"
              checked={invert}
              onChange={(e) => onTone({ invert: e.target.checked })}
            />
            Invert
          </label>
        </div>
      </details>
    </>
  )
}
