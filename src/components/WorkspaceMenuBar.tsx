import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CANVAS_SIZES } from '@/core/canvas-sizes'
import { loadProjectFromFile } from '@/core/file-drop'
import { shortcutLabel } from '@/core/shortcut-label'
import { useColorScheme } from '@/hooks/useColorScheme'
import { CANVAS_BAR_SLOT } from './canvas-utils'
import { useEditorStore } from '@/hooks/useEditorStore'
import type { ColorSchemePreference } from '@/color-scheme'
import {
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
  // Opens by hovering with a mouse; tapping is for touch, where the panel unfolds in place.
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div className={`menu-submenu${isOpen ? ' open' : ''}`}>
      <div className="menu-item menu-item-submenu" role="menuitem" aria-haspopup="true" onClick={() => setIsOpen((open) => !open)}>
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

type WorkspaceMenuBarProps = Readonly<{
  onNewCanvas: () => void
  onSaveProject: () => void
  onExportGcode: () => void
}>

export function WorkspaceMenuBar({
  onNewCanvas,
  onSaveProject,
  onExportGcode,
}: WorkspaceMenuBarProps) {
  const [openMenu, setOpenMenu] = useState<WorkspaceMenu | null>(null)
  const openMenuRef = useRef(openMenu)
  const menuRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { preference: themePreference, setPreference: setThemePreference } = useColorScheme()
  const { canRedo, canUndo, scene, canvasSize, gridSnapEnabled, gridSizeMm } =
    useEditorStore()

  useEffect(() => {
    openMenuRef.current = openMenu
  }, [openMenu])

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      // A tap beside the menu lands on the backdrop, which only closes it.
      if (event.pointerType === 'touch') return
      if (!menuRef.current) return
      if (event.target instanceof Node && !menuRef.current.contains(event.target)) setOpenMenu(null)
    }
    // Listens all the time, ahead of the canvas, whose Escape would also clear the selection.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !openMenuRef.current) return
      event.preventDefault()
      event.stopImmediatePropagation()
      setOpenMenu(null)
    }
    globalThis.addEventListener('pointerdown', onDown, true)
    globalThis.addEventListener('keydown', onKeyDown, true)
    return () => {
      globalThis.removeEventListener('pointerdown', onDown, true)
      globalThis.removeEventListener('keydown', onKeyDown, true)
    }
  }, [])

  const closeAfterChoice = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('button.menu-item')) setOpenMenu(null)
  }

  const handleLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const loaded = await loadProjectFromFile(file)
    if (!loaded) alert('Could not load project file.')
    e.target.value = ''
  }

  return (
    <div className="workspace-menu-bar" ref={menuRef}>
      {openMenu && <div className="menu-backdrop" onClick={() => setOpenMenu(null)} />}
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
            <div className="menu-dropdown" role="menu" onClick={closeAfterChoice}>
              <MenuItem label="New Canvas" onClick={onNewCanvas} />
              <MenuItem
                label="Save"
                onClick={onSaveProject}
              />
              <MenuItem label="Load" onClick={() => fileInputRef.current?.click()} />
              <hr className="menu-separator" />
              <MenuItem label="Undo" suffix={shortcutLabel('Z')} disabled={!canUndo} onClick={undo} />
              <MenuItem label="Redo" suffix={shortcutLabel('Z', { shift: true })} disabled={!canRedo} onClick={redo} />
              <hr className="menu-separator" />
              <MenuItem
                label="Export G-code"
                disabled={scene.objects.length === 0}
                onClick={onExportGcode}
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
            <div className="menu-dropdown" role="menu" onClick={closeAfterChoice}>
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

      <div className="menu-bar-history">
        <span id={CANVAS_BAR_SLOT} />
        <button type="button" className="icon-btn" aria-label="Undo" disabled={!canUndo} onClick={undo}>
          ↶
        </button>
        <button type="button" className="icon-btn" aria-label="Redo" disabled={!canRedo} onClick={redo}>
          ↷
        </button>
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
