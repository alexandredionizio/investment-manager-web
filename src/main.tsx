import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { sessionChanged } from './services/session'
import './services/archiveChange'
import { listenForPortfolioWrites } from './services/dashboardMutations'

// Invalidate even while the Dashboard route is unmounted.
window.addEventListener('storage', sessionChanged)
listenForPortfolioWrites()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
