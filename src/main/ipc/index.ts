import { createIpcRegistry } from './registry'
import { registerAppIpc } from '../domains/app/app.ipc'
import { registerPasswordIpc } from '../domains/password/password.ipc'

export function registerAllIpc(): { disposeAll: () => Promise<void> } {
  const { registrar, disposeAll } = createIpcRegistry()

  registerAppIpc(registrar)
  registerPasswordIpc(registrar)

  return { disposeAll }
}
