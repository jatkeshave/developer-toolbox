import { ipcMain, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import type {
  IpcEventArgs,
  IpcEventChannel,
  IpcInvokeArgs,
  IpcInvokeChannel,
  IpcInvokeReturn,
  IpcSendArgs,
  IpcSendChannel
} from '@shared/ipc'

export function handleIpc<C extends IpcInvokeChannel>(
  channel: C,
  handler: (
    event: IpcMainInvokeEvent,
    ...args: IpcInvokeArgs<C>
  ) => IpcInvokeReturn<C> | Promise<IpcInvokeReturn<C>>
): void {
  ipcMain.handle(channel, (event, ...args) => handler(event, ...(args as IpcInvokeArgs<C>)))
}

export function onIpc<C extends IpcSendChannel>(
  channel: C,
  handler: (event: IpcMainEvent, ...args: IpcSendArgs<C>) => void
): void {
  ipcMain.on(channel, (event, ...args) => handler(event, ...(args as IpcSendArgs<C>)))
}

export function sendToRenderer<C extends IpcEventChannel>(
  win: BrowserWindow,
  channel: C,
  ...args: IpcEventArgs<C>
): void {
  win.webContents.send(channel, ...args)
}
