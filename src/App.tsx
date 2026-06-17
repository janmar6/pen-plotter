import { ColorSchemeProvider } from '@/hooks/useColorScheme'
import { Editor } from './components/Editor'
import './App.css'

export default function App() {
  return (
    <ColorSchemeProvider>
      <Editor />
    </ColorSchemeProvider>
  )
}
