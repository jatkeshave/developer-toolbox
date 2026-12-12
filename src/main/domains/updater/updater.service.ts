import { app } from 'electron'
import { autoUpdater } from 'electron-updater'

export function initAutoUpdates(): void {
  if (!app.isPackaged) return
  if (process.platform !== 'linux') return // macOS/Windows releases deferred (ROADMAP.md)
  if (process.env['SNAP']) return // snap updates come from the store
  autoUpdater.logger = console
  autoUpdater.allowPrerelease = app.getVersion().includes('-') // rc/beta/alpha users stay on prereleases
  autoUpdater.checkForUpdatesAndNotify().catch((err) => console.error('[updater]', err))
}
