import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initColorScheme } from '@/color-scheme'
import App from './App'

initColorScheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
