import { useCallback, useEffect, useRef, useState } from 'react'
import { getPaperDimensions } from '@/core/canvas-sizes'
import {
  canCopySelectedImage,
  copySelectedImageToClipboard,
  imageFileFromClipboard,
} from '@/core/clipboard-image'
import { isFileDrag, loadProjectFromFile, pickDroppedFile } from '@/core/file-drop'
import type { LineArt, PixelGrid, Point } from '@/core/scene-model'
import { textToPaths } from '@/fonts/hershey'
import { useEditorStore } from '@/hooks/useEditorStore'
import { isTextEntryTarget } from '@/hooks/useKeyboardShortcuts'
import {
  addObject,
  addObjects,
  clearScene,
  setCanvasSize,
  updateObject,
  updateTextContent,
} from '@/store/editor-store'
import { ESTONIAN_MONTHS, generateNotebookPage } from '@/core/notebook-generator'
import { generateDotCalibrationChart, type DotCalibrationOptions } from '@/core/dot-calibration'
import { DrawingCanvas } from './DrawingCanvas'
import { DotCalibrationDialog } from './DotCalibrationDialog'
import { SpeedCalibrationDialog } from './SpeedCalibrationDialog'
import {
  loadPanelMode,
  PlotPreviewPanel,
  type PreviewPanelMode,
} from './PlotPreviewPanel'
import { PlotPlaybackProvider } from '@/hooks/usePlotPlayback'
import { PreviewErrorBoundary } from './PreviewErrorBoundary'
import { ConfirmDialog } from './ConfirmDialog'
import { NotebookGeneratorDialog } from './NotebookGeneratorDialog'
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
  const [notebookDialogOpen, setNotebookDialogOpen] = useState(false)
  const [dotCalibrationDialogOpen, setDotCalibrationDialogOpen] = useState(false)
  const [speedCalibrationDialogOpen, setSpeedCalibrationDialogOpen] = useState(false)
  const [notebookClearConfirm, setNotebookClearConfirm] = useState<{ year: number; month: number } | null>(
    null,
  )
  const notebookResolverRef = useRef<((didGenerate: boolean) => void) | null>(null)
  const [previewMode, setPreviewMode] = useState<PreviewPanelMode>(loadPanelMode)
  const [fileDragActive, setFileDragActive] = useState(false)
  const fileDragDepth = useRef(0)

  const dialogsOpen =
    textDialog !== null ||
    pngDialog !== null ||
    notebookDialogOpen ||
    notebookClearConfirm !== null ||
    dotCalibrationDialogOpen ||
    speedCalibrationDialogOpen

  const handleDotCalibrationGenerate = useCallback((options: DotCalibrationOptions) => {
    addObjects(generateDotCalibrationChart(options))
    setDotCalibrationDialogOpen(false)
  }, [])

  const runNotebookGenerate = useCallback(
    (year: number, month: number) => {
      if (canvasSize !== 'A5') setCanvasSize('A5')
      addObjects(generateNotebookPage(year, month))
    },
    [canvasSize],
  )

  const resolveNotebookPending = (didGenerate: boolean) => {
    notebookResolverRef.current?.(didGenerate)
    notebookResolverRef.current = null
    setNotebookClearConfirm(null)
  }

  const handleNotebookGenerate = useCallback(
    (year: number, month: number): Promise<boolean> => {
      if (scene.objects.length > 0) {
        return new Promise<boolean>((resolve) => {
          notebookResolverRef.current = resolve
          setNotebookClearConfirm({ year, month })
        })
      }
      runNotebookGenerate(year, month)
      return Promise.resolve(true)
    },
    [scene, runNotebookGenerate],
  )

  const handleClearConfirmYes = () => {
    if (!notebookClearConfirm) return
    clearScene()
    runNotebookGenerate(notebookClearConfirm.year, notebookClearConfirm.month)
    resolveNotebookPending(true)
  }

  const handleClearConfirmNo = () => {
    if (!notebookClearConfirm) return
    runNotebookGenerate(notebookClearConfirm.year, notebookClearConfirm.month)
    resolveNotebookPending(true)
  }

  const handleClearConfirmCancel = () => resolveNotebookPending(false)

  const openImageImport = useCallback((file: File) => {
    setPngDialog({ mode: 'import', file })
  }, [])

  const handleDroppedFiles = useCallback(
    async (files: FileList | File[]) => {
      if (dialogsOpen) return
      const { image, project } = pickDroppedFile(files)
      if (project) {
        const loaded = await loadProjectFromFile(project)
        if (!loaded) alert('Could not load project file.')
        return
      }
      if (image) openImageImport(image)
    },
    [dialogsOpen, openImageImport],
  )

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
    <div
      className={`editor ${previewMode === 'maximized' ? 'editor-preview-maximized' : ''}${fileDragActive ? ' editor--file-drag' : ''}`}
      onDragEnter={(event) => {
        if (dialogsOpen || !isFileDrag(event.dataTransfer)) return
        event.preventDefault()
        fileDragDepth.current += 1
        setFileDragActive(true)
      }}
      onDragOver={(event) => {
        if (dialogsOpen || !isFileDrag(event.dataTransfer)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => {
        fileDragDepth.current -= 1
        if (fileDragDepth.current <= 0) {
          fileDragDepth.current = 0
          setFileDragActive(false)
        }
      }}
      onDrop={async (event) => {
        if (!isFileDrag(event.dataTransfer)) return
        event.preventDefault()
        fileDragDepth.current = 0
        setFileDragActive(false)
        const files = event.dataTransfer.files
        if (files.length > 0) await handleDroppedFiles(files)
      }}
    >
      {fileDragActive && (
        <div className="editor-drop-overlay" aria-hidden="true">
          <p>Drop image to import · Drop .json to load project</p>
        </div>
      )}
      <Toolbar
        previewMode={previewMode}
        onEditText={handleTextEdit}
        onImportPng={openImageImport}
        onOpenNotebookGenerator={() => setNotebookDialogOpen(true)}
        onOpenDotCalibration={() => setDotCalibrationDialogOpen(true)}
        onOpenSpeedCalibration={() => setSpeedCalibrationDialogOpen(true)}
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
              suppressOverlays={dialogsOpen}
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
      {notebookDialogOpen && (
        <NotebookGeneratorDialog
          scene={scene}
          canvasSize={canvasSize}
          pageRotation={pageRotation}
          onGenerate={handleNotebookGenerate}
          onCancel={() => setNotebookDialogOpen(false)}
        />
      )}
      {dotCalibrationDialogOpen && (
        <DotCalibrationDialog
          onGenerate={handleDotCalibrationGenerate}
          onCancel={() => setDotCalibrationDialogOpen(false)}
        />
      )}
      {speedCalibrationDialogOpen && (
        <SpeedCalibrationDialog onCancel={() => setSpeedCalibrationDialogOpen(false)} />
      )}
      {notebookClearConfirm && (
        <ConfirmDialog
          title="Clear canvas first?"
          message={`The canvas already has objects on it. Clear it before generating the ${ESTONIAN_MONTHS[notebookClearConfirm.month - 1]} ${notebookClearConfirm.year} page?`}
          yesLabel="Yes, clear"
          noLabel="No, keep existing"
          onYes={handleClearConfirmYes}
          onNo={handleClearConfirmNo}
          onCancel={handleClearConfirmCancel}
        />
      )}
    </div>
    </PlotPlaybackProvider>
  )
}
