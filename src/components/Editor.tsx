import { useCallback, useEffect, useState } from 'react'
import { getPaperDimensions } from '@/core/canvas-sizes'
import {
  canCopySelectedImage,
  copySelectedImageToClipboard,
  imageFileFromClipboard,
} from '@/core/clipboard-image'
import type { LineArt, PixelGrid, Point } from '@/core/scene-model'
import { textToPaths } from '@/fonts/hershey'
import { useEditorStore } from '@/hooks/useEditorStore'
import { isTextEntryTarget } from '@/hooks/useKeyboardShortcuts'
import { addObject, updateObject, updateTextContent } from '@/store/editor-store'
import { DrawingCanvas } from './DrawingCanvas'
import {
  loadPanelMode,
  PlotPreviewPanel,
  type PreviewPanelMode,
} from './PlotPreviewPanel'
import { PlotPlaybackProvider } from '@/hooks/usePlotPlayback'
import { PreviewErrorBoundary } from './PreviewErrorBoundary'
import { PngImportDialog, type PngImportPayload } from './PngImportDialog'
import { TextDialog, type TextDialogState } from './TextDialog'
import { Toolbar } from './Toolbar'
import { WorkspaceMenuBar } from './WorkspaceMenuBar'

type PngDialogState =
  | { mode: 'import'; file: File }
  | { mode: 'edit'; object: PixelGrid | LineArt }
  | null

export function Editor() {
  const { fontSize, textFont, lineSpacing, canvasSize, pageRotation, scene, selectedIds } = useEditorStore()
  const [textDialog, setTextDialog] = useState<TextDialogState>(null)
  const [pngDialog, setPngDialog] = useState<PngDialogState>(null)
  const [previewMode, setPreviewMode] = useState<PreviewPanelMode>(loadPanelMode)

  const dialogsOpen = textDialog !== null || pngDialog !== null

  const openImageImport = useCallback((file: File) => {
    setPngDialog({ mode: 'import', file })
  }, [])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (dialogsOpen) return
      if (isTextEntryTarget(event.target)) return
      const file = imageFileFromClipboard(event.clipboardData)
      if (!file) return
      event.preventDefault()
      openImageImport(file)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      if (!mod || event.key.toLowerCase() !== 'c') return
      if (dialogsOpen || isTextEntryTarget(event.target)) return
      if (!canCopySelectedImage(scene, selectedIds)) return
      event.preventDefault()
      void copySelectedImageToClipboard(scene, selectedIds)
    }

    globalThis.addEventListener('paste', onPaste)
    globalThis.addEventListener('keydown', onKeyDown, true)
    return () => {
      globalThis.removeEventListener('paste', onPaste)
      globalThis.removeEventListener('keydown', onKeyDown, true)
    }
  }, [dialogsOpen, openImageImport, scene, selectedIds])

  const handleTextClick = useCallback((position: Point) => {
    setTextDialog({ mode: 'place', position })
  }, [])

  const handleTextEdit = useCallback(
    (id: string, position: Point, content: string, objectFontSize: number) => {
      setTextDialog({ mode: 'edit', id, position, content, fontSize: objectFontSize })
    },
    [],
  )

  const handleTextConfirmPlace = useCallback(
    (position: Point, content: string) => {
      const paths = textToPaths(content, fontSize, lineSpacing, false, textFont)
      if (paths.length > 0) {
        addObject({
          type: 'text',
          content,
          position,
          fontSize,
          fontFamily: textFont,
          lineSpacing,
          fat: false,
          paths,
        })
      }
    },
    [fontSize, textFont, lineSpacing],
  )

  const handleTextConfirmEdit = useCallback((id: string, content: string) => {
    updateTextContent(id, content)
  }, [])

  const handlePngImport = useCallback((payload: PngImportPayload, editId?: string) => {
    const object = payload.object
    if (editId) {
      updateObject(editId, object)
    } else {
      addObject(object)
    }
  }, [])

  const handlePixelGridEdit = useCallback((grid: PixelGrid) => {
    if (!grid.source) return
    setPngDialog({ mode: 'edit', object: grid })
  }, [])

  const handleLineArtEdit = useCallback((art: LineArt) => {
    if (!art.source) return
    setPngDialog({ mode: 'edit', object: art })
  }, [])

  const paper = getPaperDimensions(canvasSize, pageRotation)

  return (
    <PlotPlaybackProvider>
    <div className={`editor ${previewMode === 'maximized' ? 'editor-preview-maximized' : ''}`}>
      <Toolbar
        previewMode={previewMode}
        onEditText={handleTextEdit}
        onImportPng={openImageImport}
      />
      <div className="editor-workspace">
        {previewMode !== 'maximized' && <WorkspaceMenuBar />}
        {previewMode !== 'maximized' && (
          <main className="editor-main">
            <DrawingCanvas
              onTextClick={handleTextClick}
              onTextEdit={handleTextEdit}
              onPixelGridEdit={handlePixelGridEdit}
              onLineArtEdit={handleLineArtEdit}
              suppressOverlays={textDialog !== null || pngDialog !== null}
            />
          </main>
        )}
        <PreviewErrorBoundary>
          <PlotPreviewPanel mode={previewMode} onModeChange={setPreviewMode} />
        </PreviewErrorBoundary>
      </div>
      <TextDialog
        state={textDialog}
        fontSize={fontSize}
        onConfirmPlace={handleTextConfirmPlace}
        onConfirmEdit={handleTextConfirmEdit}
        onCancel={() => setTextDialog(null)}
      />
      {pngDialog?.mode === 'import' && (
        <PngImportDialog
          file={pngDialog.file}
          paperWidthMm={paper.widthMm}
          paperHeightMm={paper.heightMm}
          onImport={handlePngImport}
          onCancel={() => setPngDialog(null)}
        />
      )}
      {pngDialog?.mode === 'edit' && (
        <PngImportDialog
          editObject={pngDialog.object}
          paperWidthMm={paper.widthMm}
          paperHeightMm={paper.heightMm}
          onImport={handlePngImport}
          onCancel={() => setPngDialog(null)}
        />
      )}
    </div>
    </PlotPlaybackProvider>
  )
}
