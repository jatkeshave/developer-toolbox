import { createIpcRegistry } from './registry'
import { registerAppIpc } from '../domains/app/app.ipc'

export function registerAllIpc(): { disposeAll: () => Promise<void> } {
  const { registrar, disposeAll } = createIpcRegistry()

  registerAppIpc(registrar)

  return { disposeAll }
}
