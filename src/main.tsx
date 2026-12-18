import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { captureBankSync } from './import/bankSync'

// ISS-18: capture a FinTracker Sync extension payload from the URL hash before the router
// runs (its unknown-route redirect would otherwise drop it), then land on /transactions.
captureBankSync()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
