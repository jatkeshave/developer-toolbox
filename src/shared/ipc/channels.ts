export const IPC_CHANNELS = {
  APP_PING: 'app:ping',
  APP_GET_VERSIONS: 'app:get-versions',
  APP_STATUS_CHANGED: 'app:status-changed'
} as const

export interface AppVersions {
  electron: string
  chrome: string
  node: string
}

export interface AppStatusPayload {
  status: 'ready' | 'busy'
  message?: string
}

export interface IpcInvokeMap {
  [IPC_CHANNELS.APP_GET_VERSIONS]: {
    args: []
    return: AppVersions
  }
}

export interface IpcSendMap {
  [IPC_CHANNELS.APP_PING]: {
    args: []
  }
}

export interface IpcEventMap {
  [IPC_CHANNELS.APP_STATUS_CHANGED]: {
    args: [payload: AppStatusPayload]
  }
}
