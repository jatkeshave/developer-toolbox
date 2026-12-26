import { BrowserWindow } from 'electron'
import { UPDATER_CHANNELS } from '@shared/ipc/domains/updater.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import { UpdaterService } from './updater.service'

export function registerUpdaterIpc(
  ipc: DomainIpcRegistrar,
  service = new UpdaterService(),
  getWindows: () => BrowserWindow[] = () => BrowserWindow.getAllWindows()
): UpdaterService {
  ipc.handle(UPDATER_CHANNELS.UPDATER_GET_STATE, () => service.getSnapshot())
  ipc.handle(UPDATER_CHANNELS.UPDATER_CHECK, () => service.checkForUpdates())
  ipc.handle(UPDATER_CHANNELS.UPDATER_DOWNLOAD, () => service.downloadUpdate())
  ipc.handle(UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD, () => service.cancelDownload())
  ipc.handle(UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL, () => service.quitAndInstall())
  ipc.handle(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, (_event, patch) =>
    service.updatePreferences(patch)
  )
  ipc.handle(UPDATER_CHANNELS.UPDATER_SKIP_VERSION, (_event, version) =>
    service.skipVersion(version)
  )

  const unsubscribe = service.onStateChanged((snapshot) => {
    for (const win of getWindows()) {
      if (!win.isDestroyed()) {
        ipc.emit(win.webContents, UPDATER_CHANNELS.UPDATER_STATE_CHANGED, snapshot)
      }
    }
  })

  ipc.onDispose(() => {
    unsubscribe()
    service.dispose()
  })

  return service
}
