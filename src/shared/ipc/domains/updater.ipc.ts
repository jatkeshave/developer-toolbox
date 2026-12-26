export const UPDATER_CHANNELS = {
  UPDATER_GET_STATE: 'updater:get-state',
  UPDATER_CHECK: 'updater:check',
  UPDATER_DOWNLOAD: 'updater:download',
  UPDATER_CANCEL_DOWNLOAD: 'updater:cancel-download',
  UPDATER_QUIT_AND_INSTALL: 'updater:quit-and-install',
  UPDATER_UPDATE_PREFERENCES: 'updater:update-preferences',
  UPDATER_SKIP_VERSION: 'updater:skip-version',
  UPDATER_STATE_CHANGED: 'updater:state-changed'
} as const

export type ReleaseChannel = 'stable' | 'rc' | 'beta' | 'alpha'

export type CheckFrequency = '4h' | 'daily' | 'weekly' | 'manual'

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'unsupported'

export type UnsupportedReason = 'dev-build' | 'platform-unsupported' | 'snap-managed'

export interface UpdaterPreferences {
  channel: ReleaseChannel
  checkFrequency: CheckFrequency
  autoDownload: boolean
  installOnQuit: boolean
  showInAppToast: boolean
  skippedVersion: string | null
}

export interface UpdateReleaseMetadata {
  version: string
  releaseDate: string | null
  releaseNotes: string | null
  fileName: string | null
  fileSizeBytes: number | null
  sha512: string | null
  feedUrl: string
}

export interface UpdateDownloadProgress {
  percent: number
  transferredBytes: number
  totalBytes: number
  bytesPerSecond: number
}

export interface UpdaterErrorInfo {
  code: string | null
  message: string
}

export interface UpdaterSnapshot {
  status: UpdaterStatus
  unsupportedReason: UnsupportedReason | null
  currentVersion: string
  platform: string
  arch: string
  lastCheckedAt: string | null
  updateInfo: UpdateReleaseMetadata | null
  progress: UpdateDownloadProgress | null
  error: UpdaterErrorInfo | null
  preferences: UpdaterPreferences
}

export interface UpdaterInvokeMap {
  [UPDATER_CHANNELS.UPDATER_GET_STATE]: {
    args: []
    return: UpdaterSnapshot
  }
  [UPDATER_CHANNELS.UPDATER_CHECK]: {
    args: []
    return: UpdaterSnapshot
  }
  [UPDATER_CHANNELS.UPDATER_DOWNLOAD]: {
    args: []
    return: UpdaterSnapshot
  }
  [UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD]: {
    args: []
    return: UpdaterSnapshot
  }
  [UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL]: {
    args: []
    return: void
  }
  [UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES]: {
    args: [patch: Partial<UpdaterPreferences>]
    return: UpdaterSnapshot
  }
  [UPDATER_CHANNELS.UPDATER_SKIP_VERSION]: {
    args: [version: string | null]
    return: UpdaterSnapshot
  }
}

export interface UpdaterEventMap {
  [UPDATER_CHANNELS.UPDATER_STATE_CHANGED]: UpdaterSnapshot
}
