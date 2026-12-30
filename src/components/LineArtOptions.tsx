import { lineArtDetail, MAX_DETAIL, withLineArtDetail } from '@/core/line-art'
import { currentLook, LINE_ART_LOOKS, lineAmount, thresholdFor } from '@/core/line-art-looks'
import type { LineArtMaskTool } from '@/core/line-art-mask'
import type { LineArtSettings } from '@/core/scene-model'
import type { PeopleSearch } from '@/hooks/usePhotoPeople'
import { SliderRow } from './SliderRow'

export type PhotoTool = LineArtMaskTool | 'pick'

type Props = {
  settings: LineArtSettings
  onSettings: (partial: Partial<LineArtSettings>) => void
  invert: boolean
  onInvert: (invert: boolean) => void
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
const mm = (v: number) => `${v.toFixed(1)} mm`
const more = (v: number) => (v === 1 ? 'normal' : v < 1 ? `−${Math.round((1 - v) * 100)}` : `+${Math.round((v - 1) * 100)}`)

const FEATURES: { id: LineArtSettings['faceFeatures']; label: string; title: string }[] = [
  { id: 'auto', label: 'Auto', title: 'Drawn on small faces, traced from the photo on large ones' },
  { id: 'photo', label: 'Traced', title: 'Always traced from the photo' },
  { id: 'drawn', label: 'Drawn', title: 'Always drawn as clean pen lines' },
]

export function LineArtOptions({ settings, onSettings, invert, onInvert, search, faces, hasPeople, tool, onTool, hasCut, isPicking, onKeepPeople, onKeepAll }: Props) {
  const look = currentLook(settings)
  const toggle = (id: PhotoTool) => onTool(tool === id ? null : id)
  const toolButton = (id: PhotoTool, label: string, title: string) => (
    <button type="button" title={title} aria-pressed={tool === id} className={`line-art-mask-tool ${id}${tool === id ? ' active' : ''}`} onClick={() => toggle(id)}>
      {label}
    </button>
  )

  return (
    <>
      <div className="look-picker" role="group" aria-label="Look">
        {LINE_ART_LOOKS.map(({ id, label, title, settings: change }) => (
          <button key={id} type="button" title={title} aria-pressed={look === id} className={`line-art-mask-tool move${look === id ? ' active' : ''}`} onClick={() => onSettings(change)}>
            {label}
          </button>
        ))}
      </div>

      <div className="png-import-options-grid">
        <SliderRow label="Amount of lines" min={0} max={100} step={1} value={lineAmount(settings)} onChange={(v) => onSettings({ threshold: thresholdFor(v, settings) })} format={percent} />
        <SliderRow label="Fineness" min={0} max={MAX_DETAIL} step={1} value={lineArtDetail(settings)} onChange={(v) => onSettings(withLineArtDetail(settings, v))} format={percent} />
        <SliderRow label="Ignore texture" min={0} max={1} step={0.05} value={settings.calm} onChange={(calm) => onSettings({ calm })} format={(v) => percent(v * 100)} />
        <SliderRow label="Remove specks" min={0} max={20} step={0.5} value={settings.cleanUp} onChange={(cleanUp) => onSettings({ cleanUp })} format={(v) => (v <= 0 ? 'off' : mm(v))} />
      </div>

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
          Draw a line around what’s kept
        </label>
      </fieldset>

      {search === 'looking' && <p className="png-import-grid-hint">Looking for people and faces…</p>}
      {search === 'failed' && <p className="png-import-grid-hint">Faces couldn’t be looked for in this browser. Everything else works.</p>}
      {hasPeople && (
        <fieldset className="mask-settings">
          <div className="mask-settings-header">
            <span>{faces === 0 ? 'People' : faces === 1 ? 'People · 1 face found' : `People · ${faces} faces found`}</span>
          </div>
          <div className="png-import-options-grid">
            <SliderRow label="Smooth skin" min={0} max={1} step={0.05} value={settings.skin} onChange={(skin) => onSettings({ skin })} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
            {faces > 0 && (
              <SliderRow label="Face detail" min={0} max={1} step={0.05} value={settings.faceDetail} onChange={(faceDetail) => onSettings({ faceDetail })} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
            )}
          </div>
          {faces > 0 && (
            <div className="slider-label">
              <span>Eyes, nose and mouth</span>
              <div className="line-art-mask-toolbar-row" role="group" aria-label="Eyes, nose and mouth">
                {FEATURES.map(({ id, label, title }) => (
                  <button key={id} type="button" title={title} aria-pressed={settings.faceFeatures === id} className={`line-art-mask-tool move${settings.faceFeatures === id ? ' active' : ''}`} onClick={() => onSettings({ faceFeatures: id })}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="slider-label">
            <input type="checkbox" checked={settings.partLines} onChange={(e) => onSettings({ partLines: e.target.checked })} />
            Clean lines between hair, skin and clothes
          </label>
        </fieldset>
      )}

      <fieldset className="mask-settings">
        <div className="mask-settings-header">
          <span>Light and dark</span>
        </div>
        <div className="png-import-options-grid">
          <SliderRow label="Lines in dark areas" min={0} max={2} step={0.05} value={settings.shadows} onChange={(shadows) => onSettings({ shadows })} onReset={settings.shadows !== 1 ? () => onSettings({ shadows: 1 }) : undefined} format={more} />
          <SliderRow label="Lines in light areas" min={0} max={2} step={0.05} value={settings.highlights} onChange={(highlights) => onSettings({ highlights })} onReset={settings.highlights !== 1 ? () => onSettings({ highlights: 1 }) : undefined} format={more} />
          <SliderRow label="Even out light" min={0} max={1} step={0.05} value={settings.even} onChange={(even) => onSettings({ even })} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
          <SliderRow label="Shading" min={0} max={1} step={0.05} value={settings.shading} onChange={(shading) => onSettings({ shading })} format={(v) => (v <= 0 ? 'off' : percent(v * 100))} />
        </div>
        <p className="png-import-grid-hint">The first two change one part of the photo without touching the rest. Shading fills dark parts with pen strokes and takes longer to plot.</p>
      </fieldset>

      <details className="png-import-advanced">
        <summary className="png-import-advanced-summary">Advanced settings</summary>
        <div className="png-import-advanced-body">
          <SliderRow label="Simplify" min={0.05} max={2.5} step={0.05} value={settings.simplify} onChange={(simplify) => onSettings({ simplify })} format={(v) => `${v.toFixed(2)} mm`} />
          <SliderRow label="Shortest line" min={0.3} max={8} step={0.1} value={settings.minLineLength} onChange={(minLineLength) => onSettings({ minLineLength })} format={mm} />
          <SliderRow label="Gamma" min={0.4} max={2.5} step={0.05} value={settings.gamma} onChange={(gamma) => onSettings({ gamma })} format={(v) => v.toFixed(2)} />
          <SliderRow label="Black point" min={0} max={120} step={1} value={settings.blackPoint} onChange={(blackPoint) => onSettings({ blackPoint })} />
          <SliderRow label="White point" min={135} max={255} step={1} value={settings.whitePoint} onChange={(whitePoint) => onSettings({ whitePoint })} />
          <label className="slider-label">
            <input type="checkbox" checked={invert} onChange={(e) => onInvert(e.target.checked)} />
            Lines on the light side
          </label>
        </div>
      </details>
    </>
  )
}
