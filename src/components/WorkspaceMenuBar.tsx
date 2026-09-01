import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { NEPTUNE4_PEN } from '@/core/gcode/machine-profiles'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { downloadProject } from '@/core/persistence'
import { loadProjectFromFile } from '@/core/file-drop'
import { applySpeedPreset } from '@/core/speed-presets'
import { useColorScheme } from '@/hooks/useColorScheme'
import { useEditorStore } from '@/hooks/useEditorStore'
import type { ColorSchemePreference } from '@/color-scheme'
import {
  clearScene,
  redo,
  rotatePage,
  setCanvasSize,
  setGridSizeMm,
  setGridSnapEnabled,
  undo,
} from '@/store/editor-store'

type WorkspaceMenu = 'file' | 'canvas'

const THEME_OPTIONS: { id: ColorSchemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

const PAPER_SIZES = ['A4', 'A3', 'A5', 'A6', 'Letter'] as const

function MenuItem({
  label,
  checked = false,
  suffix,
  disabled,
  onClick,
}: Readonly<{
  label: string
  checked?: boolean
  suffix?: ReactNode
  disabled?: boolean
  onClick?: () => void
}>) {
  return (
    <button type="button" className="menu-item" disabled={disabled} onClick={onClick}>
      <span className="menu-item-check" aria-hidden="true">
        {checked ? '✓' : ''}
      </span>
      <span className="menu-item-label">{label}</span>
      {suffix ? <span className="menu-item-suffix">{suffix}</span> : <span className="menu-item-suffix" />}
    </button>
  )
}

function MenuSubmenu({
  label,
  children,
  wide,
}: Readonly<{ label: string; children: ReactNode; wide?: boolean }>) {
  return (
    <div className="menu-submenu">
      <div className="menu-item menu-item-submenu" role="menuitem" aria-haspopup="true">
        <span className="menu-item-check" aria-hidden="true" />
        <span className="menu-item-label">{label}</span>
        <span className="menu-item-suffix menu-item-arrow" aria-hidden="true">
          ›
        </span>
      </div>
      <div className={`menu-submenu-panel${wide ? ' menu-submenu-panel--wide' : ''}`} role="menu">
        {children}
      </div>
    </div>
  )
}

function MenuSliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: Readonly<{
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}>) {
  return (
    <label className="menu-item-slider">
      <span className="menu-item-slider-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number.parseFloat(e.target.value))}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      />
    </label>
  )
}

export function WorkspaceMenuBar() {
  const [openMenu, setOpenMenu] = useState<WorkspaceMenu | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { preference: themePreference, setPreference: setThemePreference } = useColorScheme()
  const { canRedo, canUndo, scene, canvasSize, pageRotation, gridSnapEnabled, gridSizeMm, speedPreset } =
    useEditorStore()

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!menuRef.current) return
      if (event.target instanceof Node && !menuRef.current.contains(event.target)) setOpenMenu(null)
    }
    globalThis.addEventListener('mousedown', onDown)
    return () => globalThis.removeEventListener('mousedown', onDown)
  }, [])

  const handleLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const loaded = await loadProjectFromFile(file)
    if (!loaded) alert('Could not load project file.')
    e.target.value = ''
  }

  return (
    <div className="workspace-menu-bar" ref={menuRef}>
      <div className="menu-bar-buttons">
        <div className="menu-bar-entry">
          <button
            type="button"
            className={`menu-bar-btn ${openMenu === 'file' ? 'active' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
          >
            File
          </button>
          {openMenu === 'file' && (
            <div className="menu-dropdown" role="menu">
              <MenuItem label="New Canvas" onClick={clearScene} />
              <MenuItem label="Save" onClick={() => downloadProject(scene, canvasSize, pageRotation)} />
              <MenuItem label="Load" onClick={() => fileInputRef.current?.click()} />
              <hr className="menu-separator" />
              <MenuItem label="Undo" suffix="Ctrl+Z" disabled={!canUndo} onClick={undo} />
              <MenuItem label="Redo" suffix="Ctrl+Shift+Z" disabled={!canRedo} onClick={redo} />
              <hr className="menu-separator" />
              <MenuItem
                label="Export G-code"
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
              />
            </div>
          )}
        </div>

        <div className="menu-bar-entry">
          <button
            type="button"
            className={`menu-bar-btn ${openMenu === 'canvas' ? 'active' : ''}`}
            onClick={() => setOpenMenu((m) => (m === 'canvas' ? null : 'canvas'))}
          >
            Canvas
          </button>
          {openMenu === 'canvas' && (
            <div className="menu-dropdown" role="menu">
              <MenuSubmenu label="Paper size">
                {PAPER_SIZES.map((id) => (
                  <MenuItem
                    key={id}
                    label={CANVAS_SIZES[id].label}
                    checked={canvasSize === id}
                    onClick={() => setCanvasSize(id)}
                  />
                ))}
              </MenuSubmenu>
              <MenuSubmenu label="Theme">
                {THEME_OPTIONS.map((opt) => (
                  <MenuItem
                    key={opt.id}
                    label={opt.label}
                    checked={themePreference === opt.id}
                    onClick={() => setThemePreference(opt.id)}
                  />
                ))}
              </MenuSubmenu>
              <MenuSubmenu label="Rotate paper">
                <MenuItem label="Rotate 90° clockwise" onClick={() => rotatePage(90)} />
                <MenuItem label="Rotate 90° counter-clockwise" onClick={() => rotatePage(-90)} />
              </MenuSubmenu>
              <MenuSubmenu label="Grid" wide>
                <MenuItem
                  label="Grid lock"
                  suffix="G"
                  checked={gridSnapEnabled}
                  onClick={() => setGridSnapEnabled(!gridSnapEnabled)}
                />
                <MenuSliderRow
                  label={`Grid size (${gridSizeMm.toFixed(1)} mm)`}
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={gridSizeMm}
                  onChange={setGridSizeMm}
                />
              </MenuSubmenu>
            </div>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={handleLoad}
      />
    </div>
  )
}
