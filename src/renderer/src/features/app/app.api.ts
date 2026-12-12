import { APP_CHANNELS, type AppStatusPayload, type AppVersions } from '@shared/ipc/domains/app.ipc'

export const appClient = {
  getVersions: (): Promise<AppVersions> => window.api.invoke(APP_CHANNELS.APP_GET_VERSIONS),
  ping: (): void => window.api.send(APP_CHANNELS.APP_PING),
  onStatusChanged: (listener: (payload: AppStatusPayload) => void): (() => void) =>
    window.api.on(APP_CHANNELS.APP_STATUS_CHANGED, listener),
  exit: (): void => window.api.send(APP_CHANNELS.APP_EXIT)
}
