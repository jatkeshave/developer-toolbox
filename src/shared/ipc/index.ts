import {
  APP_CHANNELS,
  type AppEventMap,
  type AppInvokeMap,
  type AppSendMap
} from './domains/app.ipc'
import { PASSWORD_CHANNELS, type PasswordInvokeMap } from './domains/password.ipc'
import {
  UPDATER_CHANNELS,
  type UpdaterEventMap,
  type UpdaterInvokeMap
} from './domains/updater.ipc'

export * from './domains/app.ipc'
export * from './domains/password.ipc'
export * from './domains/updater.ipc'

export const IPC_CHANNELS = {
  ...APP_CHANNELS,
  ...PASSWORD_CHANNELS,
  ...UPDATER_CHANNELS
} as const

export const IPC_DOMAINS = {
  app: APP_CHANNELS,
  password: PASSWORD_CHANNELS,
  updater: UPDATER_CHANNELS
} as const

export type IpcInvokeMap = AppInvokeMap & PasswordInvokeMap & UpdaterInvokeMap
export type IpcSendMap = AppSendMap
export type IpcEventMap = AppEventMap & UpdaterEventMap

export type IpcInvokeChannel = keyof IpcInvokeMap
export type IpcInvokeArgs<C extends IpcInvokeChannel> = IpcInvokeMap[C]['args']
export type IpcInvokeReturn<C extends IpcInvokeChannel> = IpcInvokeMap[C]['return']

export type IpcSendChannel = keyof IpcSendMap
export type IpcSendArgs<C extends IpcSendChannel> = IpcSendMap[C]

export type IpcEventChannel = keyof IpcEventMap
export type IpcEventPayload<C extends IpcEventChannel> = IpcEventMap[C]

export interface PreloadApi {
  invoke<K extends IpcInvokeChannel>(
    channel: K,
    ...args: IpcInvokeArgs<K>
  ): Promise<IpcInvokeReturn<K>>
  send<K extends IpcSendChannel>(channel: K, ...args: IpcSendArgs<K>): void
  on<K extends IpcEventChannel>(
    channel: K,
    listener: (payload: IpcEventPayload<K>) => void
  ): () => void
}
