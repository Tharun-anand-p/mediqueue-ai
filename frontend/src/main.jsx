import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
// Resolved by vite.config.js to the one app this build is for, so the other
// two are never even parsed into the bundle.
import Root from 'virtual:mediqueue-root'
import ServerWaking from './components/ServerWaking.jsx'
import './index.css'

/**
 * Three products, one codebase.
 *
 * MediQueue AI is used by three different people on three different screens:
 * a patient on a phone, a receptionist at a hospital desk, and the host who
 * approves hospitals. Each is built and deployed as its own site (and the
 * patient one also as an Android app), all talking to the same backend.
 *
 * The build mode picks the app (vite.config.js), and only that app's code is
 * bundled: the patient APK carries no reception or admin code, and the staff
 * sites carry no Android plugins.
 */
const APP = import.meta.env.VITE_APP

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Root />
      <ServerWaking />
    </BrowserRouter>
  </StrictMode>,
)

if (APP === 'patient' && import.meta.env.PROD && 'serviceWorker' in navigator && !window.Capacitor) {
  // Installable, and the app shell opens on a patchy connection. Not inside the
  // Android app, which already ships its files on the device.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
