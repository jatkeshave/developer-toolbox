import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ThemeProvider } from '@renderer/components/ThemeProvider'
import { SettingsProvider } from '@renderer/features/settings/SettingsProvider'
import { UpdaterProvider } from '@renderer/features/updater/UpdaterProvider'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="system" storageKey="developer-toolbox-theme">
      <SettingsProvider>
        <UpdaterProvider>
          <App />
        </UpdaterProvider>
      </SettingsProvider>
    </ThemeProvider>
  </StrictMode>
)
