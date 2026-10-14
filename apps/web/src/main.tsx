/**
 * Punkt wejścia powłoki front Danaco AiO (React 18 + Vite).
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './fonts.css'
import './styles.css'

const container = document.getElementById('root')
if (!container) {
  throw new Error('Brak elementu #root w index.html')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
