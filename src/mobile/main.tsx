import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../renderer/src/styles/tokens.css'
import { App } from './App'
import './styles.css'

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}