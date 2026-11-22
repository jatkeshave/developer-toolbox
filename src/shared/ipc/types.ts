import type { IpcEventMap, IpcInvokeMap, IpcSendMap } from './channels'

export type IpcInvokeChannel = keyof IpcInvokeMap
export type IpcInvokeArgs<C extends IpcInvokeChannel> = IpcInvokeMap[C]['args']
export type IpcInvokeReturn<C extends IpcInvokeChannel> = IpcInvokeMap[C]['return']

export type IpcSendChannel = keyof IpcSendMap
export type IpcSendArgs<C extends IpcSendChannel> = IpcSendMap[C]['args']

export type IpcEventChannel = keyof IpcEventMap
export type IpcEventArgs<C extends IpcEventChannel> = IpcEventMap[C]['args']

export interface PreloadApi {
  invoke<C extends IpcInvokeChannel>(
    channel: C,
    ...args: IpcInvokeArgs<C>
  ): Promise<IpcInvokeReturn<C>>
  send<C extends IpcSendChannel>(channel: C, ...args: IpcSendArgs<C>): void
  on<C extends IpcEventChannel>(
    channel: C,
    listener: (...args: IpcEventArgs<C>) => void
  ): () => void
}
