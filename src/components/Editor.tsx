import { eraseFrom } from '@/core/eraser'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getPaperDimensions } from '@/core/canvas-sizes'
import {
  copiedObjects,
  copyObjects,
  forgetCopiedImage,
  imageFileFromClipboard,
  MAX_PASTED_TEXT,
  textFromClipboard,
} from '@/core/clipboard-image'
import { isFileDrag, loadProjectFromFile, pickDroppedFile } from '@/core/file-drop'
import { HANDWRITING_LINE_SPACING, type Drawable, type LineArt, type PixelGrid, type Point } from '@/core/scene-model'
import { applyRotationDelta, transformObject, uprightLineArt } from '@/core/geometry'
import { useEditorStore } from '@/hooks/useEditorStore'
import { useCoarsePointer } from '@/hooks/useMedia'
import { isTextEntryTarget } from '@/hooks/useKeyboardShortcuts'
import {
  addCopies,
  addObject,
  addObjects,
  addText,
  selectAfterDrawing,
  clearScene,
  getSelectedObjects,
  getState,
  removeSelected,
  setCanvasSize,
  setFileName,
  setFontSize,
  setLineSpacing,
  setTextFont,
  setTool,
  replaceObject,
  updateTextContent,
} from '@/store/editor-store'
import { ESTONIAN_MONTHS, generateNotebookPage } from '@/core/notebook-generator'
import { generateDotCalibrationChart, type DotCalibrationOptions } from '@/core/dot-calibration'
import { NEPTUNE4_PEN } from '@/core/gcode/machine-profiles'
import { PATTERNS } from '@/core/generative-patterns'
import { STRUCTURES } from '@/core/structures/kinds'
import { suggestFileName } from '@/core/file-name'
import { loadHandwritingFont } from '@/core/handwriting-font'
import { handwritingMetrics } from '@/core/handwriting-text'
import { downloadProject } from '@/core/persistence'
import { compileSceneToGcode, downloadGcode } from '@/core/plot-pipeline'
import { DrawingCanvas } from './DrawingCanvas'
import { DotCalibrationDialog } from './DotCalibrationDialog'
import { SpeedCalibrationDialog } from './SpeedCalibrationDialog'
import { PlotPreviewPanel } from './PlotPreviewPanel'
import { PlotPlaybackProvider } from '@/hooks/usePlotPlayback'
import { PreviewErrorBoundary } from './PreviewErrorBoundary'
import { ConfirmDialog } from './ConfirmDialog'
import { NotebookGeneratorDialog } from './NotebookGeneratorDialog'
import { PngImportDialog, type PngImportPayload } from './PngImportDialog'
import { HandwritingDialog } from './HandwritingDialog'
import { PatternDialog } from './PatternDialog'
import { BlueprintDialog } from './BlueprintDialog'
import { StructureDialog } from './StructureDialog'
import { SaveFileDialog } from './SaveFileDialog'
import { TextDialog, type TextDialogState } from './TextDialog'
import { Toolbar } from './Toolbar'
import { WorkspaceMenuBar } from './WorkspaceMenuBar'

type PngDialogState =
  | { mode: 'import'; file: File }
  | { mode: 'edit'; object: PixelGrid | LineArt }
  | null

export function Editor() {
  const { fontSize, canvasSize, pageRotation, scene, fileName } = useEditorStore()
  const [textDialog, setTextDialog] = useState<TextDialogState>(null)
  const [saveDialog, setSaveDialog] = useState<'project' | 'gcode' | null>(null)
  const [handwritingOpen, setHandwritingOpen] = useState(false)
  const [patternDialog, setPatternDialog] = useState<{ editObject?: LineArt } | null>(null)
  const [structureDialog, setStructureDialog] = useState<{ editObject?: LineArt } | null>(null)
  const [blueprintDialog, setBlueprintDialog] = useState<{ file?: File } | null>(null)
  const [pngDialog, setPngDialog] = useState<PngDialogState>(null)
  const [notebookDialogOpen, setNotebookDialogOpen] = useState(false)
  const [dotCalibrationDialogOpen, setDotCalibrationDialogOpen] = useState(false)
  const [speedCalibrationDialogOpen, setSpeedCalibrationDialogOpen] = useState(false)
  const [notebookClearConfirm, setNotebookClearConfirm] = useState<{ year: number; month: number } | null>(
    null,
  )
  const notebookResolverRef = useRef<((didGenerate: boolean) => void) | null>(null)
  const [newCanvasConfirm, setNewCanvasConfirm] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const closePreview = useCallback(() => setPreviewOpen(false), [])
  const [fileDragActive, setFileDragActive] = useState(false)
  const fileDragDepth = useRef(0)
  const isCoarse = useCoarsePointer()

  const dialogsOpen =
    textDialog !== null ||
    saveDialog !== null ||
    patternDialog !== null ||
    structureDialog !== null ||
    blueprintDialog !== null ||
    handwritingOpen ||
    pngDialog !== null ||
    notebookDialogOpen ||
    notebookClearConfirm !== null ||
    newCanvasConfirm ||
    dotCalibrationDialogOpen ||
    speedCalibrationDialogOpen

  const suggestedName = fileName ?? suggestFileName(scene)

  const handleSave = (name: string) => {
    // An untouched suggestion isn't kept, so it can follow later changes to the drawing.
    if (name !== suggestedName) setFileName(name)
    setSaveDialog(null)
    if (saveDialog === 'project') {
      downloadProject(scene, canvasSize, pageRotation, `${name}.json`)
      return
    }
    downloadGcode(compileGcode().gcode, `${name}.gcode`)
  }

  const compileGcode = () =>
    compileSceneToGcode(scene, canvasSize, pageRotation, { profile: NEPTUNE4_PEN })

  /** Warns before asking for a name, so nobody names a file they then decide not to export. */
  const startGcodeExport = () => {
    const { warnings } = compileGcode().plan
    if (warnings.length > 0) {
      const proceed = globalThis.confirm(
        `Export warnings:\n\n${warnings.join('\n')}\n\nExport G-code anyway?`,
      )
      if (!proceed) return
    }
    setSaveDialog('gcode')
  }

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
      const model = [...files].find((file) => /\.(stl|3mf|obj)$/i.test(file.name))
      if (model) {
        setBlueprintDialog({ file: model })
        return
      }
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
      const copies = copiedObjects(event.clipboardData, file !== null)
      if (copies) {
        event.preventDefault()
        setPreviewOpen(false)
        addCopies(copies.objects, copies.step)
        return
      }
      const text = textFromClipboard(event.clipboardData)
      // Word and Excel copy a picture along with the text; copied image files only bring their name.
      if (file && !/\s/.test(text)) {
        event.preventDefault()
        openImageImport(file)
        return
      }
      if (!text) return
      event.preventDefault()
      if (text.length > MAX_PASTED_TEXT) {
        alert(`That text is too long to paste (${text.length} characters, at most ${MAX_PASTED_TEXT}).`)
        return
      }
      setPreviewOpen(false)
      setTool('select')
      addText(text)
    }

    const onCopy = (event: ClipboardEvent) => {
      if (dialogsOpen || previewOpen || isTextEntryTarget(event.target)) return
      const objects = getSelectedObjects()
      if (objects.length === 0 || !event.clipboardData) return
      event.preventDefault()
      copyObjects(objects, event.clipboardData)
      if (event.type === 'cut') removeSelected()
    }

    globalThis.addEventListener('paste', onPaste)
    globalThis.addEventListener('copy', onCopy)
    globalThis.addEventListener('cut', onCopy)
    // Whatever is copied in another program is newer than what was copied here.
    globalThis.addEventListener('blur', forgetCopiedImage)
    return () => {
      globalThis.removeEventListener('paste', onPaste)
      globalThis.removeEventListener('copy', onCopy)
      globalThis.removeEventListener('cut', onCopy)
      globalThis.removeEventListener('blur', forgetCopiedImage)
    }
  }, [dialogsOpen, openImageImport, previewOpen])

  const handleTextClick = useCallback((position: Point) => {
    setTextDialog({ mode: 'place', position })
  }, [])

  const handleTextEdit = useCallback(
    (id: string, position: Point, content: string, objectFontSize: number) => {
      setTextDialog({ mode: 'edit', id, position, content, fontSize: objectFontSize })
    },
    [],
  )

  const handleTextConfirmPlace = useCallback((position: Point, content: string) => {
    addText(content, position)
    // Tapping to put it somewhere else shouldn't ask for more text.
    if (isCoarse) selectAfterDrawing()
  }, [isCoarse])

  const handleTextConfirmEdit = useCallback((id: string, content: string) => {
    updateTextContent(id, content)
  }, [])

  /** The dialogs show turned and mirrored artwork upright, so the result is put back the way it was. */
  const replaceArt = useCallback((id: string, art: PngImportPayload['object']) => {
    const before = getState().scene.objects.find((o) => o.id === id)
    if (!before) return
    const { turnedDeg = 0, isMirrored = false } = before.type === 'pixelGrid' || before.type === 'lineArt' ? before : {}
    const pivot = {
      x: art.x + ('cols' in art ? art.cols * art.cellWidthMm : art.widthMm) / 2,
      y: art.y + ('rows' in art ? art.rows * art.cellHeightMm : art.heightMm) / 2,
    }
    let edited: Drawable = { ...art, id, stroke: before.stroke }
    if (isMirrored) edited = transformObject(edited, pivot, 0, -1, 1)
    if (turnedDeg) edited = { ...edited, ...applyRotationDelta(edited, pivot, turnedDeg) } as Drawable
    // A photo has it in its mask by now; patterns and structures are rubbed out again.
    if (before.type === 'lineArt' && before.erased && !before.source) {
      for (const erased of before.erased) {
        const stroke = { ...erased, points: erased.points.map((p) => ({ x: p.x + before.x, y: p.y + before.y })) }
        edited = eraseFrom(edited, stroke, () => id)[0] ?? edited
      }
    }
    replaceObject(id, edited)
  }, [])

  const handlePngImport = useCallback(
    ({ object }: PngImportPayload, editId?: string) => {
      if (editId) replaceArt(editId, object)
      else addObject(object)
    },
    [replaceArt],
  )

  const handlePatternGenerate = useCallback(
    (art: Omit<LineArt, 'id' | 'stroke'>, editId?: string) => {
      if (editId) replaceArt(editId, art)
      else addObject(art)
      setPatternDialog(null)
      setStructureDialog(null)
      setBlueprintDialog(null)
    },
    [replaceArt],
  )

  const handlePixelGridEdit = useCallback((grid: PixelGrid) => {
    if (!grid.source) return
    setPngDialog({ mode: 'edit', object: grid })
  }, [])

  const handleLineArtEdit = useCallback((art: LineArt) => {
    const upright = uprightLineArt(art)
    if (art.pattern && art.pattern.kind in PATTERNS) setPatternDialog({ editObject: upright })
    else if (art.structure && art.structure.kind in STRUCTURES) setStructureDialog({ editObject: upright })
    else if (art.source) setPngDialog({ mode: 'edit', object: upright })
  }, [])

  const paper = getPaperDimensions(canvasSize, pageRotation)

  return (
    <PlotPlaybackProvider>
    <div
      className={`editor${fileDragActive ? ' editor--file-drag' : ''}`}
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
          <p>Drop an image, a 3D file or a saved project</p>
        </div>
      )}
      <Toolbar
        previewOpen={previewOpen}
        onTogglePreview={() => setPreviewOpen((open) => !open)}
        onExportGcode={startGcodeExport}
        onEditText={handleTextEdit}
        onImportPng={openImageImport}
        onOpenPatterns={() => setPatternDialog({})}
        onOpenStructures={() => setStructureDialog({})}
        onOpenBlueprint={() => setBlueprintDialog({})}
        onOpenHandwriting={() => setHandwritingOpen(true)}
        onOpenNotebookGenerator={() => setNotebookDialogOpen(true)}
        onOpenDotCalibration={() => setDotCalibrationDialogOpen(true)}
        onOpenSpeedCalibration={() => setSpeedCalibrationDialogOpen(true)}
      />
      <div className="editor-workspace">
        {previewOpen ? (
          <PreviewErrorBoundary>
            <PlotPreviewPanel onClose={closePreview} />
          </PreviewErrorBoundary>
        ) : (
          <>
            <WorkspaceMenuBar
              onNewCanvas={() => (scene.objects.length > 0 ? setNewCanvasConfirm(true) : clearScene())}
              onSaveProject={() => setSaveDialog('project')}
              onExportGcode={startGcodeExport}
            />
            <main className="editor-main">
              <DrawingCanvas
                onTextClick={handleTextClick}
                onTextEdit={handleTextEdit}
                onPixelGridEdit={handlePixelGridEdit}
                onLineArtEdit={handleLineArtEdit}
                suppressOverlays={dialogsOpen}
              />
            </main>
          </>
        )}
      </div>
      <TextDialog
        state={textDialog}
        fontSize={fontSize}
        onConfirmPlace={handleTextConfirmPlace}
        onConfirmEdit={handleTextConfirmEdit}
        onCancel={() => setTextDialog(null)}
      />
      {handwritingOpen && (
        <HandwritingDialog
          onClose={() => setHandwritingOpen(false)}
          onWrite={() => {
            const font = loadHandwritingFont()
            // Start at the size it was really written, with room for tails and accents.
            if (font) setFontSize(Math.round(handwritingMetrics(font).capHeight * 2) / 2)
            setLineSpacing(HANDWRITING_LINE_SPACING)
            setTextFont('handwriting')
            setTool('text')
            setHandwritingOpen(false)
          }}
        />
      )}
      {patternDialog && (
        <PatternDialog
          editObject={patternDialog.editObject}
          onGenerate={handlePatternGenerate}
          onCancel={() => setPatternDialog(null)}
        />
      )}
      {structureDialog && (
        <StructureDialog
          editObject={structureDialog.editObject}
          onGenerate={handlePatternGenerate}
          onCancel={() => setStructureDialog(null)}
        />
      )}
      {blueprintDialog && (
        <BlueprintDialog
          file={blueprintDialog.file}
          onGenerate={handlePatternGenerate}
          onCancel={() => setBlueprintDialog(null)}
        />
      )}
      {saveDialog && (
        <SaveFileDialog
          title={saveDialog === 'project' ? 'Save project' : 'Export G-code'}
          initialName={suggestedName}
          extension={saveDialog === 'project' ? '.json' : '.gcode'}
          onSave={handleSave}
          onCancel={() => setSaveDialog(null)}
        />
      )}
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
      {newCanvasConfirm && (
        <ConfirmDialog
          title="Start a new canvas?"
          message="This clears the page. Undo brings the drawing back."
          yesLabel="Clear page"
          onYes={() => {
            clearScene()
            setNewCanvasConfirm(false)
          }}
          onCancel={() => setNewCanvasConfirm(false)}
        />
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
