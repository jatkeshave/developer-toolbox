import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import {
  IPC_CHANNELS,
  type IpcEventChannel,
  type IpcEventPayload,
  type IpcInvokeArgs,
  type IpcInvokeChannel,
  type IpcInvokeReturn,
  type IpcSendArgs,
  type IpcSendChannel,
  type PreloadApi
} from '@shared/ipc'

const ALLOWED_CHANNELS = new Set<string>(Object.values(IPC_CHANNELS))

function assertAllowedChannel(channel: string): void {
  if (!ALLOWED_CHANNELS.has(channel)) {
    throw new Error(`Disallowed IPC channel: ${channel}`)
  }
}

// Custom APIs for renderer
const api: PreloadApi = {
  invoke<K extends IpcInvokeChannel>(
    channel: K,
    ...args: IpcInvokeArgs<K>
  ): Promise<IpcInvokeReturn<K>> {
    assertAllowedChannel(channel)
    return ipcRenderer.invoke(channel, ...args)
  },
  send<K extends IpcSendChannel>(channel: K, ...args: IpcSendArgs<K>): void {
    assertAllowedChannel(channel)
    ipcRenderer.send(channel, ...args)
  },
  on<K extends IpcEventChannel>(
    channel: K,
    listener: (payload: IpcEventPayload<K>) => void
  ): () => void {
    assertAllowedChannel(channel)
    const wrapped = (_event: IpcRendererEvent, payload: unknown): void => {
      listener(payload as IpcEventPayload<K>)
    }
    ipcRenderer.on(channel, wrapped)
    return () => {
      ipcRenderer.removeListener(channel, wrapped)
    }
  }
}

contextBridge.exposeInMainWorld('electron', electronAPI)
contextBridge.exposeInMainWorld('api', api)
