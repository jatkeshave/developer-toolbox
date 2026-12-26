import {
  UPDATER_CHANNELS,
  type UpdaterPreferences,
  type UpdaterSnapshot
} from '@shared/ipc/domains/updater.ipc'

export const updaterClient = {
  getState: (): Promise<UpdaterSnapshot> => window.api.invoke(UPDATER_CHANNELS.UPDATER_GET_STATE),
  checkForUpdates: (): Promise<UpdaterSnapshot> =>
    window.api.invoke(UPDATER_CHANNELS.UPDATER_CHECK),
  downloadUpdate: (): Promise<UpdaterSnapshot> =>
    window.api.invoke(UPDATER_CHANNELS.UPDATER_DOWNLOAD),
  cancelDownload: (): Promise<UpdaterSnapshot> =>
    window.api.invoke(UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD),
  quitAndInstall: (): Promise<void> => window.api.invoke(UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL),
  updatePreferences: (patch: Partial<UpdaterPreferences>): Promise<UpdaterSnapshot> =>
    window.api.invoke(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, patch),
  skipVersion: (version: string | null): Promise<UpdaterSnapshot> =>
    window.api.invoke(UPDATER_CHANNELS.UPDATER_SKIP_VERSION, version),
  onStateChanged: (listener: (snapshot: UpdaterSnapshot) => void): (() => void) =>
    window.api.on(UPDATER_CHANNELS.UPDATER_STATE_CHANGED, listener)
}
