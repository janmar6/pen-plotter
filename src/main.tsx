import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initColorScheme } from '@/color-scheme'
import { restoreDraft, startAutosave } from '@/core/draft-storage'
import App from './App'

initColorScheme()

void restoreDraft().then(() => {
  startAutosave()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
