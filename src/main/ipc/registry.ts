import {
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
  type WebFrameMain
} from 'electron'
import type { IpcEventMap, IpcInvokeMap, IpcSendMap } from '@shared/ipc'

function assertTrustedSender(frame: WebFrameMain | null): void {
  if (!frame) {
    throw new Error('Blocked IPC call from destroyed frame')
  }

  const url = new URL(frame.url)
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  const isDevServer = devUrl ? url.origin === new URL(devUrl).origin : false

  if (!isDevServer && url.protocol !== 'file:') {
    throw new Error(`Untrusted IPC sender origin: ${url.origin}`)
  }
}

export interface DomainIpcRegistrar {
  handle<K extends keyof IpcInvokeMap>(
    channel: K,
    handler: (
      event: IpcMainInvokeEvent,
      ...args: IpcInvokeMap[K]['args']
    ) => Promise<IpcInvokeMap[K]['return']> | IpcInvokeMap[K]['return']
  ): void

  on<K extends keyof IpcSendMap>(
    channel: K,
    listener: (event: IpcMainEvent, ...args: IpcSendMap[K]) => void
  ): void

  emit<K extends keyof IpcEventMap>(target: WebContents, channel: K, payload: IpcEventMap[K]): void

  onDispose(cleanup: () => void | Promise<void>): void
}

export interface IpcRegistry {
  registrar: DomainIpcRegistrar
  disposeAll: () => Promise<void>
}

export function createIpcRegistry(): IpcRegistry {
  const registeredHandles = new Set<string>()
  const cleanups: Array<() => void | Promise<void>> = []

  const registrar: DomainIpcRegistrar = {
    handle(channel, handler) {
      if (registeredHandles.has(channel)) {
        throw new Error(`Duplicate ipcMain.handle registration: ${channel}`)
      }
      registeredHandles.add(channel)

      ipcMain.handle(channel, async (event, ...args) => {
        assertTrustedSender(event.senderFrame)
        return handler(event, ...(args as IpcInvokeMap[typeof channel]['args']))
      })

      cleanups.push(() => {
        ipcMain.removeHandler(channel)
        registeredHandles.delete(channel)
      })
    },

    on(channel, listener) {
      const wrapped = (event: IpcMainEvent, ...args: unknown[]): void => {
        assertTrustedSender(event.senderFrame)
        listener(event, ...(args as IpcSendMap[typeof channel]))
      }

      ipcMain.on(channel, wrapped)
      cleanups.push(() => {
        ipcMain.removeListener(channel, wrapped)
      })
    },

    emit(target, channel, payload) {
      if (!target.isDestroyed()) {
        target.send(channel, payload)
      }
    },

    onDispose(cleanup) {
      cleanups.push(cleanup)
    }
  }

  return {
    registrar,
    async disposeAll(): Promise<void> {
      for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup()
      }
    }
  }
}
