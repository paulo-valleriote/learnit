import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Api } from '../shared/api'
import { App } from './App'
import './tokens.css'
import './app.css'

declare global {
  interface Window {
    learnit: Api
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
