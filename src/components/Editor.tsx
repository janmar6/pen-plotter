import { useCallback, useState } from 'react'
import { getPaperDimensions } from '@/core/canvas-sizes'
import type { LineArt, PixelGrid, Point } from '@/core/scene-model'
import { textToPaths } from '@/fonts/hershey'
import { useEditorStore } from '@/hooks/useEditorStore'
import { addObject, updateObject, updateTextContent } from '@/store/editor-store'
import { DrawingCanvas } from './DrawingCanvas'
import { PngImportDialog, type PngImportPayload } from './PngImportDialog'
import { TextDialog, type TextDialogState } from './TextDialog'
import { Toolbar } from './Toolbar'

type PngDialogState =
  | { mode: 'import'; file: File }
  | { mode: 'edit'; object: PixelGrid | LineArt }
  | null

export function Editor() {
  const { fontSize, textFont, lineSpacing, fatText, canvasSize, pageRotation } = useEditorStore()
  const [textDialog, setTextDialog] = useState<TextDialogState>(null)
  const [pngDialog, setPngDialog] = useState<PngDialogState>(null)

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
      const paths = textToPaths(content, fontSize, lineSpacing, fatText, textFont)
      if (paths.length > 0) {
        addObject({
          type: 'text',
          content,
          position,
          fontSize,
          fontFamily: textFont,
          lineSpacing,
          fat: fatText,
          paths,
        })
      }
    },
    [fontSize, textFont, lineSpacing, fatText],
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
    <div className="editor">
      <Toolbar onEditText={handleTextEdit} onImportPng={(file) => setPngDialog({ mode: 'import', file })} />
      <main className="editor-main">
        <DrawingCanvas
          onTextClick={handleTextClick}
          onTextEdit={handleTextEdit}
          onPixelGridEdit={handlePixelGridEdit}
          onLineArtEdit={handleLineArtEdit}
          suppressOverlays={textDialog !== null || pngDialog !== null}
        />
      </main>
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
  )
}
