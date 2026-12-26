import { join } from 'node:path'
import { app } from 'electron'
import { autoUpdater, CancellationToken } from 'electron-updater'
import type {
  UnsupportedReason,
  UpdateDownloadProgress,
  UpdateReleaseMetadata,
  UpdaterErrorInfo,
  UpdaterPreferences,
  UpdaterSnapshot
} from '@shared/ipc/domains/updater.ipc'
import {
  CHECK_FREQUENCY_MS,
  parseUpdaterPreferences,
  readUpdaterPreferences,
  writeUpdaterPreferences
} from './updater.preferences'

export const DEFAULT_UPDATER_FEED_URL = 'https://github.com/jatkeshave/developer-toolbox/releases'

export interface UpdaterLogger {
  info(message?: unknown): void
  warn(message?: unknown): void
  error(message?: unknown): void
}

export interface ReleaseNoteItemLike {
  version?: string
  note?: string | null
}

export interface UpdateFileInfoLike {
  url?: string
  size?: number
  sha512?: string
}

export interface UpdateInfoLike {
  version: string
  releaseDate?: string | null
  releaseNotes?: string | Array<ReleaseNoteItemLike> | null
  files?: Array<UpdateFileInfoLike>
  path?: string
  sha512?: string
}

export interface ProgressInfoLike {
  percent: number
  transferred: number
  total: number
  bytesPerSecond: number
}

export interface AutoUpdaterAdapter {
  logger: UpdaterLogger | null
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  allowDowngrade: boolean
  channel: string | null
  checkForUpdates(): Promise<unknown>
  downloadUpdate(cancellationToken?: CancellationToken): Promise<unknown>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: 'checking-for-update', listener: () => void): unknown
  on(event: 'update-available', listener: (info: UpdateInfoLike) => void): unknown
  on(event: 'update-not-available', listener: (info: UpdateInfoLike) => void): unknown
  on(event: 'download-progress', listener: (info: ProgressInfoLike) => void): unknown
  on(event: 'update-downloaded', listener: (info: UpdateInfoLike) => void): unknown
  on(event: 'error', listener: (error: Error, message?: string) => void): unknown
  removeListener(event: 'checking-for-update', listener: () => void): unknown
  removeListener(event: 'update-available', listener: (info: UpdateInfoLike) => void): unknown
  removeListener(event: 'update-not-available', listener: (info: UpdateInfoLike) => void): unknown
  removeListener(event: 'download-progress', listener: (info: ProgressInfoLike) => void): unknown
  removeListener(event: 'update-downloaded', listener: (info: UpdateInfoLike) => void): unknown
  removeListener(event: 'error', listener: (error: Error, message?: string) => void): unknown
}

export interface UpdaterAppAdapter {
  readonly isPackaged: boolean
  getVersion(): string
  getPath(name: 'userData'): string
}

export interface UpdaterServiceOptions {
  appAdapter?: UpdaterAppAdapter
  autoUpdaterAdapter?: AutoUpdaterAdapter
  createCancellationToken?: () => CancellationToken
  storagePath?: string
  platform?: NodeJS.Platform
  arch?: string
  env?: NodeJS.ProcessEnv
  now?: () => number
}

type StateListener = (snapshot: UpdaterSnapshot) => void

function detectUnsupportedReason(
  appAdapter: UpdaterAppAdapter,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
): UnsupportedReason | null {
  if (!appAdapter.isPackaged) return 'dev-build'
  if (platform !== 'linux') return 'platform-unsupported'
  if (env['SNAP']) return 'snap-managed'
  return null
}

function normalizeReleaseNotes(
  releaseNotes: string | Array<ReleaseNoteItemLike> | null | undefined
): string | null {
  if (typeof releaseNotes === 'string') {
    const trimmed = releaseNotes.trim()
    return trimmed.length > 0 ? trimmed : null
  }

  if (Array.isArray(releaseNotes)) {
    const sections = releaseNotes
      .filter((entry): entry is ReleaseNoteItemLike & { note: string } => {
        return typeof entry?.note === 'string' && entry.note.trim().length > 0
      })
      .map((entry) => {
        const note = entry.note.trim()
        return entry.version ? `### ${entry.version}\n${note}` : note
      })

    return sections.length > 0 ? sections.join('\n\n') : null
  }

  return null
}

function extractFileName(rawPath: string | undefined): string | null {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) return null
  const withoutQuery = rawPath.split(/[?#]/)[0]
  const segments = withoutQuery.split(/[\\/]/).filter((part) => part.length > 0)
  return segments.length > 0 ? segments[segments.length - 1] : null
}

function normalizeUpdateInfo(info: UpdateInfoLike, feedUrl: string): UpdateReleaseMetadata {
  const firstFile = Array.isArray(info.files) && info.files.length > 0 ? info.files[0] : undefined
  const fileName = extractFileName(firstFile?.url ?? info.path)
  const fileSizeBytes =
    typeof firstFile?.size === 'number' && Number.isFinite(firstFile.size) ? firstFile.size : null
  const sha512 = firstFile?.sha512 ?? info.sha512 ?? null

  return {
    version: info.version,
    releaseDate: typeof info.releaseDate === 'string' ? info.releaseDate : null,
    releaseNotes: normalizeReleaseNotes(info.releaseNotes),
    fileName,
    fileSizeBytes,
    sha512: typeof sha512 === 'string' && sha512.length > 0 ? sha512 : null,
    feedUrl
  }
}

function normalizeProgress(info: ProgressInfoLike): UpdateDownloadProgress {
  const percent = Number.isFinite(info.percent) ? Math.min(100, Math.max(0, info.percent)) : 0
  return {
    percent,
    transferredBytes: Number.isFinite(info.transferred) ? info.transferred : 0,
    totalBytes: Number.isFinite(info.total) ? info.total : 0,
    bytesPerSecond: Number.isFinite(info.bytesPerSecond) ? info.bytesPerSecond : 0
  }
}

function toErrorInfo(error: unknown, fallbackMessage?: string): UpdaterErrorInfo {
  if (error instanceof Error) {
    const code =
      'code' in error && typeof (error as NodeJS.ErrnoException).code === 'string'
        ? (error as NodeJS.ErrnoException).code!
        : null
    const message = error.message.trim() || fallbackMessage?.trim() || 'Update failed.'
    return { code, message }
  }

  if (typeof error === 'string' && error.trim().length > 0) {
    return { code: null, message: error.trim() }
  }

  return {
    code: null,
    message: fallbackMessage?.trim() || 'Update failed.'
  }
}

function cloneSnapshot(snapshot: UpdaterSnapshot): UpdaterSnapshot {
  return {
    ...snapshot,
    updateInfo: snapshot.updateInfo ? { ...snapshot.updateInfo } : null,
    progress: snapshot.progress ? { ...snapshot.progress } : null,
    error: snapshot.error ? { ...snapshot.error } : null,
    preferences: { ...snapshot.preferences }
  }
}

export class UpdaterService {
  private readonly appAdapter: UpdaterAppAdapter
  private readonly autoUpdaterAdapter: AutoUpdaterAdapter
  private readonly createCancellationToken: () => CancellationToken
  private readonly storagePath: string
  private readonly unsupportedReason: UnsupportedReason | null
  private readonly now: () => number

  private snapshot: UpdaterSnapshot
  private readonly listeners = new Set<StateListener>()
  private checkTimer: ReturnType<typeof setInterval> | null = null
  private activeCancellationToken: CancellationToken | null = null
  private isCancelling = false
  private initialized = false
  private listenersAttached = false

  private readonly handleCheckingForUpdate = (): void => {
    this.snapshot = {
      ...this.snapshot,
      status: 'checking',
      error: null,
      progress: null
    }
    this.emit()
  }

  private readonly handleUpdateAvailable = (info: UpdateInfoLike): void => {
    this.isCancelling = false
    this.snapshot = {
      ...this.snapshot,
      status: 'available',
      lastCheckedAt: new Date(this.now()).toISOString(),
      updateInfo: normalizeUpdateInfo(info, DEFAULT_UPDATER_FEED_URL),
      progress: null,
      error: null
    }
    this.emit()
  }

  private readonly handleUpdateNotAvailable = (): void => {
    this.isCancelling = false
    this.snapshot = {
      ...this.snapshot,
      status: 'up-to-date',
      lastCheckedAt: new Date(this.now()).toISOString(),
      updateInfo: null,
      progress: null,
      error: null
    }
    this.emit()
  }

  private readonly handleDownloadProgress = (info: ProgressInfoLike): void => {
    if (this.isCancelling) return
    this.snapshot = {
      ...this.snapshot,
      status: 'downloading',
      progress: normalizeProgress(info),
      error: null
    }
    this.emit()
  }

  private readonly handleUpdateDownloaded = (info: UpdateInfoLike): void => {
    this.isCancelling = false
    this.activeCancellationToken = null
    this.snapshot = {
      ...this.snapshot,
      status: 'ready',
      updateInfo: normalizeUpdateInfo(info, DEFAULT_UPDATER_FEED_URL),
      progress: null,
      error: null
    }
    this.emit()
  }

  private readonly handleError = (error: Error, message?: string): void => {
    if (this.isCancelling || this.activeCancellationToken?.cancelled) return
    this.snapshot = {
      ...this.snapshot,
      status: 'error',
      progress: null,
      error: toErrorInfo(error, message)
    }
    this.emit()
  }

  constructor(options: UpdaterServiceOptions = {}) {
    this.appAdapter = options.appAdapter ?? app
    this.autoUpdaterAdapter = options.autoUpdaterAdapter ?? autoUpdater
    this.createCancellationToken =
      options.createCancellationToken ?? (() => new CancellationToken())
    this.storagePath =
      options.storagePath ?? join(this.appAdapter.getPath('userData'), 'updater-preferences.json')
    const platform = options.platform ?? process.platform
    const arch = options.arch ?? process.arch
    const env = options.env ?? process.env
    this.now = options.now ?? (() => Date.now())

    const currentVersion = this.appAdapter.getVersion()
    this.unsupportedReason = detectUnsupportedReason(this.appAdapter, platform, env)
    const preferences = readUpdaterPreferences(this.storagePath, currentVersion)

    this.snapshot = {
      status: this.unsupportedReason ? 'unsupported' : 'idle',
      unsupportedReason: this.unsupportedReason,
      currentVersion,
      platform,
      arch,
      lastCheckedAt: null,
      updateInfo: null,
      progress: null,
      error: null,
      preferences
    }
  }

  private applyPreferencesToUpdater(prefs: UpdaterPreferences): void {
    this.autoUpdaterAdapter.logger = console
    this.autoUpdaterAdapter.autoDownload = prefs.autoDownload
    this.autoUpdaterAdapter.autoInstallOnAppQuit = prefs.installOnQuit

    if (prefs.channel === 'stable') {
      this.autoUpdaterAdapter.allowPrerelease = false
      this.autoUpdaterAdapter.channel = 'latest'
      // Set allowDowngrade after channel/allowPrerelease because electron-updater's setters reset it to true.
      this.autoUpdaterAdapter.allowDowngrade = this.snapshot.currentVersion.includes('-')
    } else {
      this.autoUpdaterAdapter.allowPrerelease = true
      this.autoUpdaterAdapter.channel = prefs.channel
      this.autoUpdaterAdapter.allowDowngrade = false
    }
  }

  private attachListeners(): void {
    if (this.listenersAttached) return
    this.autoUpdaterAdapter.on('checking-for-update', this.handleCheckingForUpdate)
    this.autoUpdaterAdapter.on('update-available', this.handleUpdateAvailable)
    this.autoUpdaterAdapter.on('update-not-available', this.handleUpdateNotAvailable)
    this.autoUpdaterAdapter.on('download-progress', this.handleDownloadProgress)
    this.autoUpdaterAdapter.on('update-downloaded', this.handleUpdateDownloaded)
    this.autoUpdaterAdapter.on('error', this.handleError)
    this.listenersAttached = true
  }

  private detachListeners(): void {
    if (!this.listenersAttached) return
    this.autoUpdaterAdapter.removeListener('checking-for-update', this.handleCheckingForUpdate)
    this.autoUpdaterAdapter.removeListener('update-available', this.handleUpdateAvailable)
    this.autoUpdaterAdapter.removeListener('update-not-available', this.handleUpdateNotAvailable)
    this.autoUpdaterAdapter.removeListener('download-progress', this.handleDownloadProgress)
    this.autoUpdaterAdapter.removeListener('update-downloaded', this.handleUpdateDownloaded)
    this.autoUpdaterAdapter.removeListener('error', this.handleError)
    this.listenersAttached = false
  }

  private clearPeriodicTimer(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer)
      this.checkTimer = null
    }
  }

  private schedulePeriodicChecks(): void {
    this.clearPeriodicTimer()
    if (this.unsupportedReason !== null) return

    const intervalMs = CHECK_FREQUENCY_MS[this.snapshot.preferences.checkFrequency]
    if (intervalMs === null) return

    this.checkTimer = setInterval(() => {
      void this.checkForUpdates()
    }, intervalMs)
    this.checkTimer.unref?.()
  }

  private emit(): void {
    const cloned = cloneSnapshot(this.snapshot)
    for (const listener of this.listeners) {
      listener(cloneSnapshot(cloned))
    }
  }

  init(): void {
    if (this.initialized) return
    this.initialized = true

    if (this.unsupportedReason !== null) return

    this.applyPreferencesToUpdater(this.snapshot.preferences)
    this.attachListeners()
    this.schedulePeriodicChecks()

    if (this.snapshot.preferences.checkFrequency !== 'manual') {
      void this.checkForUpdates()
    }
  }

  getSnapshot(): UpdaterSnapshot {
    return cloneSnapshot(this.snapshot)
  }

  onStateChanged(listener: StateListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async checkForUpdates(): Promise<UpdaterSnapshot> {
    if (this.unsupportedReason !== null) {
      return this.getSnapshot()
    }
    if (this.snapshot.status === 'checking') {
      return this.getSnapshot()
    }

    this.applyPreferencesToUpdater(this.snapshot.preferences)
    this.snapshot = {
      ...this.snapshot,
      status: 'checking',
      error: null,
      progress: null
    }
    this.emit()

    try {
      await this.autoUpdaterAdapter.checkForUpdates()
    } catch (error) {
      if (this.snapshot.status !== 'error') {
        this.snapshot = {
          ...this.snapshot,
          status: 'error',
          progress: null,
          error: toErrorInfo(error)
        }
        this.emit()
      }
    }

    return this.getSnapshot()
  }

  async downloadUpdate(): Promise<UpdaterSnapshot> {
    if (this.unsupportedReason !== null) {
      return this.getSnapshot()
    }
    if (this.snapshot.status === 'downloading') {
      return this.getSnapshot()
    }

    const token = this.createCancellationToken()
    this.activeCancellationToken = token
    this.isCancelling = false

    this.snapshot = {
      ...this.snapshot,
      status: 'downloading',
      progress: {
        percent: 0,
        transferredBytes: 0,
        totalBytes: this.snapshot.updateInfo?.fileSizeBytes ?? 0,
        bytesPerSecond: 0
      },
      error: null
    }
    this.emit()

    try {
      await this.autoUpdaterAdapter.downloadUpdate(token)
    } catch (error) {
      if (this.isCancelling || token.cancelled) {
        this.isCancelling = false
        if (this.snapshot.status === 'downloading') {
          this.snapshot = {
            ...this.snapshot,
            status: this.snapshot.updateInfo ? 'available' : 'idle',
            progress: null,
            error: null
          }
          this.emit()
        }
      } else {
        this.snapshot = {
          ...this.snapshot,
          status: 'error',
          progress: null,
          error: toErrorInfo(error)
        }
        this.emit()
      }
    } finally {
      if (this.activeCancellationToken === token) {
        this.activeCancellationToken = null
        this.isCancelling = false
      }
    }

    return this.getSnapshot()
  }

  cancelDownload(): UpdaterSnapshot {
    if (this.activeCancellationToken) {
      this.isCancelling = true
      this.activeCancellationToken.cancel()
    }

    if (this.snapshot.status === 'downloading') {
      this.snapshot = {
        ...this.snapshot,
        status: this.snapshot.updateInfo ? 'available' : 'idle',
        progress: null,
        error: null
      }
      this.emit()
    }

    return this.getSnapshot()
  }

  quitAndInstall(): void {
    if (this.unsupportedReason !== null) return
    if (this.snapshot.status !== 'ready') return
    this.autoUpdaterAdapter.quitAndInstall()
  }

  async updatePreferences(patch: Partial<UpdaterPreferences>): Promise<UpdaterSnapshot> {
    const nextPrefs = parseUpdaterPreferences(
      { ...this.snapshot.preferences, ...patch },
      this.snapshot.currentVersion
    )

    await writeUpdaterPreferences(this.storagePath, nextPrefs)

    this.snapshot = {
      ...this.snapshot,
      preferences: nextPrefs
    }

    if (this.unsupportedReason === null) {
      this.applyPreferencesToUpdater(nextPrefs)
      this.schedulePeriodicChecks()
    }

    this.emit()
    return this.getSnapshot()
  }

  async skipVersion(version: string | null): Promise<UpdaterSnapshot> {
    const normalized = version === null ? null : version.trim() || null
    return this.updatePreferences({ skippedVersion: normalized })
  }

  dispose(): void {
    this.clearPeriodicTimer()
    if (this.activeCancellationToken) {
      this.isCancelling = true
      this.activeCancellationToken.cancel()
      this.activeCancellationToken = null
    }
    this.detachListeners()
    this.listeners.clear()
    this.initialized = false
  }
}
