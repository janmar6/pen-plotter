import { useState } from 'react'
import { lineArtDetail, MAX_DETAIL, withLineArtDetail } from '@/core/line-art'
import { currentLook, defaultToneSpacing, LINE_ART_LOOKS, LINE_ART_START, lineAmount, thresholdFor } from '@/core/line-art-looks'
import type { LineArtMaskTool } from '@/core/line-art-mask'
import type { LineArtSettings } from '@/core/scene-model'
import type { PeopleSearch } from '@/hooks/usePhotoPeople'
import { GRID_MAX_TONE } from '@/core/tone-lines'
import { SliderRow } from './SliderRow'

export type PhotoTool = LineArtMaskTool | 'pick'

type Tone = { contrast: number; brightness: number; invert: boolean }

type Props = {
  settings: LineArtSettings
  onSettings: (partial: Partial<LineArtSettings>) => void
  tone: Tone
  defaultTone: Omit<Tone, 'invert'>
  onTone: (partial: Partial<Tone>) => void
  search: PeopleSearch['state']
  faces: number
  /** Whether there are people, with or without a visible face. */
  hasPeople: boolean
  tool: PhotoTool | null
  onTool: (tool: PhotoTool | null) => void
  /** Whether anything is cut away. */
  hasCut: boolean
  isPicking: boolean
  onKeepPeople: () => void
  onKeepAll: () => void
}

const percent = (v: number) => `${Math.round(v)}%`
const times = (v: number) => `${v.toFixed(2)}×`
const mm = (v: number) => `${v.toFixed(1)} mm`
const more = (v: number) => (v === 1 ? 'normal' : v < 1 ? `−${Math.round((1 - v) * 100)}` : `+${Math.round((v - 1) * 100)}`)

const DIRECTIONS: { id: LineArtSettings['toneDirection']; label: string }[] = [
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'vertical', label: 'Vertical' },
  { id: 'cross', label: 'Both' },
]

export function LineArtOptions({ settings, onSettings, tone, defaultTone, onTone, search, faces, hasPeople, tool, onTool, hasCut, isPicking, onKeepPeople, onKeepAll }: Props) {
  const look = currentLook(settings)
  const { lines, tone: toneKind } = settings
  // The marks on the sliders follow the look that was picked last.
  const [lastLook, setLastLook] = useState(look)
  const base = { ...LINE_ART_START, ...LINE_ART_LOOKS.find((l) => l.id === lastLook)?.settings }
  const slider = (key: 'calm' | 'cleanUp' | 'skin' | 'faceDetail' | 'shadows' | 'highlights' | 'even' | 'shading' | 'simplify' | 'minLineLength' | 'gamma' | 'blackPoint' | 'whitePoint') => ({
    value: settings[key],
    defaultValue: base[key],
    onChange: (value: number) => onSettings({ [key]: value }),
  })
  const toggle = (id: PhotoTool) => onTool(tool === id ? null : id)
  const toolButton = (id: PhotoTool, label: string, title: string) => (
    <button type="button" title={title} aria-pressed={tool === id} className={`line-art-mask-tool ${id}${tool === id ? ' active' : ''}`} onClick={() => toggle(id)}>
      {label}
    </button>
  )

  return (
    <>
      {lines && (
        <>
          <div className="look-picker" role="group" aria-label="Look">
            {LINE_ART_LOOKS.map(({ id, label, title, settings: change }) => (
              <button
                key={id}
                type="button"
                title={title}
                aria-pressed={look === id}
                className={`line-art-mask-tool move${look === id ? ' active' : ''}`}
                onClick={() => {
                  setLastLook(id)
                  onSettings(change)
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="png-import-options-grid">
            <SliderRow label="Amount of lines" min={0} max={100} step={1} value={lineAmount(settings)} defaultValue={lineAmount(base)} onChange={(v) => onSettings({ threshold: thresholdFor(v, settings) })} format={percent} />
            <SliderRow label="Fineness" min={0} max={MAX_DETAIL} step={1} value={lineArtDetail(settings)} defaultValue={lineArtDetail(base)} onChange={(v) => onSettings(withLineArtDetail(settings, v))} format={percent} />
            <SliderRow label="Ignore texture" min={0} max={1} step={0.05} {...slider('calm')} format={(v) => percent(v * 100)} />
            <SliderRow label="Remove specks" min={0} max={20} step={0.5} {...slider('cleanUp')} format={(v) => (v <= 0 ? 'off' : mm(v))} />
          </div>
        </>
      )}

      {toneKind !== 'none' && (
        <fieldset className="mask-settings">
          <div className="mask-settings-header">
            <span>{toneKind === 'wave' ? 'Wavy lines' : 'Hatch lines'}</span>
          </div>
          {toneKind === 'hatch' && (
            <div className="line-art-mask-toolbar-row" role="group" aria-label="Direction">
              {DIRECTIONS.map(({ id, label }) => (
                <button key={id} type="button" aria-pressed={settings.toneDirection === id} className={`line-art-mask-tool move${settings.toneDirection === id ? ' active' : ''}`} onClick={() => onSettings({ toneDirection: id })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="png-import-options-grid">
            <SliderRow
              label={toneKind === 'wave' ? 'Line spacing' : 'Closest lines'}
              min={toneKind === 'wave' ? 0.8 : 0.4}
              max={toneKind === 'wave' ? 6 : 3}
              step={0.1}
              value={settings.toneSpacing}
              defaultValue={defaultToneSpacing(toneKind, settings.toneDirection, lines)}
              onChange={(toneSpacing) => onSettings({ toneSpacing })}
              format={mm}
            />
            <SliderRow label="Detail" min={8} max={GRID_MAX_TONE} step={1} value={settings.toneDetail} defaultValue={LINE_ART_START.toneDetail} onChange={(toneDetail) => onSettings({ toneDetail })} />
            <SliderRow label="Contrast" min={0.25} max={4} step={0.05} value={tone.contrast} defaultValue={defaultTone.contrast} onChange={(contrast) => onTone({ contrast })} format={times} />
            <SliderRow label="Brightness" min={-100} max={100} step={5} value={tone.brightness} defaultValue={defaultTone.brightness} onChange={(brightness) => onTone({ brightness })} />
          </div>
        </fieldset>
      )}

      <fieldset className="mask-settings">
        <div className="mask-settings-header">
          <span>Background</span>
        </div>
        <div className="line-art-mask-toolbar-row">
          <button type="button" className={`line-art-mask-tool move${hasCut ? '' : ' active'}`} aria-pressed={!hasCut} onClick={onKeepAll}>
            Keep all
          </button>
          {hasPeople && (
            <button type="button" className="line-art-mask-tool move" title="Cut away everything around the people" onClick={onKeepPeople}>
              People only
            </button>
          )}
          {toolButton('pick', isPicking ? 'Finding…' : 'Click to keep', 'Click a thing in the picture to keep it; click more things to add them')}
          {toolButton('cut', 'Cut', 'Paint away what you don’t want')}
          {toolButton('restore', 'Bring back', 'Paint back what was cut away')}
        </div>
        {tool === 'pick' && <p className="png-import-grid-hint">Click the thing to keep in the picture. Click other things to keep those too.</p>}
        <label className="slider-label">
          <input type="checkbox" checked={settings.outline} disabled={!hasCut} onChange={(e) => onSettings({ outline: e.target.checked })} />
          Draw a line around what’s kept{hasCut ? '' : ' (choose what to keep first)'}
        </label>
      </fieldset>

      {search === 'looking' && <p className="png-import-grid-hint">Looking for people and faces…</p>}
      {search === 'failed' && <p className="png-import-grid-hint">Faces couldn’t be looked for in this browser. Everything else works.</p>}
      {hasPeople && (
        <fieldset className="mask-settings">
          <div className="mask-settings-header">
            <span>{faces === 0 ? 'People' : faces === 1 ? 'People · 1 face found' : `People · ${faces} faces found`}</span>
          </div>
          {lines && (
          <div className="png-import-options-grid">
            <SliderRow label="Smooth skin" min={0} max={1} step={0.05} {...slider('skin')} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
            {faces > 0 && (
              <SliderRow label="Face detail" min={0} max={1} step={0.05} {...slider('faceDetail')} format={(v) => (v <= 0 ? 'least' : percent(v * 100))} />
            )}
          </div>
          )}
          <label className="slider-label">
            <input type="checkbox" checked={settings.partLines} onChange={(e) => onSettings({ partLines: e.target.checked })} />
            Clean lines between hair, skin and clothes
          </label>
        </fieldset>
      )}

      {lines && (
        <fieldset className="mask-settings">
          <div className="mask-settings-header">
            <span>Light and dark</span>
          </div>
          <div className="png-import-options-grid">
            <SliderRow label="Lines in dark areas" min={0} max={2} step={0.05} {...slider('shadows')} format={more} />
            <SliderRow label="Lines in light areas" min={0} max={2} step={0.05} {...slider('highlights')} format={more} />
            <SliderRow label="Even out light" min={0} max={1} step={0.05} {...slider('even')} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
            <SliderRow label="Shading" min={0} max={1} step={0.05} {...slider('shading')} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
          </div>
          <p className="png-import-grid-hint">The first two change one part of the photo without touching the rest. Shading fills dark parts with pen strokes and takes longer to plot.</p>
        </fieldset>
      )}

      {lines && (
        <details className="png-import-advanced">
          <summary className="png-import-advanced-summary">Advanced settings</summary>
          <div className="png-import-advanced-body">
            <SliderRow label="Simplify" min={0.05} max={2.5} step={0.05} {...slider('simplify')} format={(v) => `${v.toFixed(2)} mm`} />
            <SliderRow label="Shortest line" min={0.3} max={8} step={0.1} {...slider('minLineLength')} format={mm} />
            <SliderRow label="Gamma" min={0.4} max={2.5} step={0.05} {...slider('gamma')} format={(v) => v.toFixed(2)} />
            <SliderRow label="Black point" min={0} max={120} step={1} {...slider('blackPoint')} />
            <SliderRow label="White point" min={135} max={255} step={1} {...slider('whitePoint')} />
          </div>
        </details>
      )}
      <label className="slider-label">
        <input type="checkbox" checked={tone.invert} onChange={(e) => onTone({ invert: e.target.checked })} />
        Lines on the light side
      </label>
    </>
  )
}
