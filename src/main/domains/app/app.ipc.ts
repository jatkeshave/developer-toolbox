import { APP_CHANNELS } from '@shared/ipc/domains/app.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import { AppService } from './app.service'

export function registerAppIpc(ipc: DomainIpcRegistrar, service = new AppService()): void {
  ipc.on(APP_CHANNELS.APP_PING, () => service.ping())
  ipc.handle(APP_CHANNELS.APP_GET_VERSIONS, () => service.getVersions())
  ipc.on(APP_CHANNELS.APP_EXIT, () => service.exit())
}
