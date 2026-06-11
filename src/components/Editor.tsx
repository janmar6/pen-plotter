import { useCallback, useState } from 'react'
import type { Point } from '@/core/scene-model'
import { textToPaths } from '@/fonts/hershey'
import { useEditorStore } from '@/hooks/useEditorStore'
import { addObject, updateTextContent } from '@/store/editor-store'
import { DrawingCanvas } from './DrawingCanvas'
import { TextDialog, type TextDialogState } from './TextDialog'
import { Toolbar } from './Toolbar'

export function Editor() {
  const { fontSize, textFont, lineSpacing, fatText } = useEditorStore()
  const [textDialog, setTextDialog] = useState<TextDialogState>(null)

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

  return (
    <div className="editor">
      <Toolbar onEditText={handleTextEdit} />
      <main className="editor-main">
        <DrawingCanvas
          onTextClick={handleTextClick}
          onTextEdit={handleTextEdit}
          suppressOverlays={textDialog !== null}
        />
      </main>
      <TextDialog
        state={textDialog}
        fontSize={fontSize}
        onConfirmPlace={handleTextConfirmPlace}
        onConfirmEdit={handleTextConfirmEdit}
        onCancel={() => setTextDialog(null)}
      />
    </div>
  )
}
