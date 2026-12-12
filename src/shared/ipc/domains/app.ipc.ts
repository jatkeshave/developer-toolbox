export const APP_CHANNELS = {
  APP_PING: 'app:ping',
  APP_GET_VERSIONS: 'app:get-versions',
  APP_STATUS_CHANGED: 'app:status-changed',
  APP_EXIT: 'app:exit'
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

export interface AppInvokeMap {
  [APP_CHANNELS.APP_GET_VERSIONS]: {
    args: []
    return: AppVersions
  }
}

export interface AppSendMap {
  [APP_CHANNELS.APP_PING]: []
  [APP_CHANNELS.APP_EXIT]: []
}

export interface AppEventMap {
  [APP_CHANNELS.APP_STATUS_CHANGED]: AppStatusPayload
}
