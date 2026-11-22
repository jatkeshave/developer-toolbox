import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  IpcEventArgs,
  IpcEventChannel,
  IpcInvokeArgs,
  IpcInvokeChannel,
  IpcSendArgs,
  IpcSendChannel,
  PreloadApi
} from '@shared/ipc'

// Custom APIs for renderer
const api: PreloadApi = {
  invoke<C extends IpcInvokeChannel>(channel: C, ...args: IpcInvokeArgs<C>) {
    return ipcRenderer.invoke(channel, ...args)
  },
  send<C extends IpcSendChannel>(channel: C, ...args: IpcSendArgs<C>): void {
    ipcRenderer.send(channel, ...args)
  },
  on<C extends IpcEventChannel>(
    channel: C,
    listener: (...args: IpcEventArgs<C>) => void
  ): () => void {
    const wrapped = (_event: IpcRendererEvent, ...args: unknown[]): void => {
      listener(...(args as IpcEventArgs<C>))
    }
    ipcRenderer.on(channel, wrapped)
    return () => {
      ipcRenderer.removeListener(channel, wrapped)
    }
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
