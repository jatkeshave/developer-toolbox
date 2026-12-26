import { createIpcRegistry } from './registry'
import { registerAppIpc } from '../domains/app/app.ipc'
import { registerPasswordIpc } from '../domains/password/password.ipc'
import { registerUpdaterIpc } from '../domains/updater/updater.ipc'
import type { UpdaterService } from '../domains/updater/updater.service'

export function registerAllIpc(): {
  disposeAll: () => Promise<void>
  updaterService: UpdaterService
} {
  const { registrar, disposeAll } = createIpcRegistry()

  registerAppIpc(registrar)
  registerPasswordIpc(registrar)
  const updaterService = registerUpdaterIpc(registrar)

  return { disposeAll, updaterService }
}
