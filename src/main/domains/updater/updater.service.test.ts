import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CancellationToken } from 'electron-updater'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import {
  DEFAULT_UPDATER_FEED_URL,
  UpdaterService,
  type AutoUpdaterAdapter,
  type ProgressInfoLike,
  type UpdateInfoLike,
  type UpdaterAppAdapter
} from './updater.service'

class FakeAutoUpdater extends EventEmitter implements AutoUpdaterAdapter {
  logger: AutoUpdaterAdapter['logger'] = null
  autoDownload = true
  autoInstallOnAppQuit = true
  allowPrerelease = false
  allowDowngrade = false
  private _channel: string | null = null

  get channel(): string | null {
    return this._channel
  }

  set channel(value: string | null) {
    this._channel = value
    // Mirror electron-updater behavior: setting channel resets allowDowngrade to true.
    this.allowDowngrade = true
  }

  checkForUpdates = vi.fn<() => Promise<unknown>>().mockResolvedValue(null)
  downloadUpdate = vi.fn<(token?: CancellationToken) => Promise<unknown>>().mockResolvedValue([])
  quitAndInstall = vi.fn<(isSilent?: boolean, isForceRunAfter?: boolean) => void>()

  override on(event: 'checking-for-update', listener: () => void): this
  override on(event: 'update-available', listener: (info: UpdateInfoLike) => void): this
  override on(event: 'update-not-available', listener: (info: UpdateInfoLike) => void): this
  override on(event: 'download-progress', listener: (info: ProgressInfoLike) => void): this
  override on(event: 'update-downloaded', listener: (info: UpdateInfoLike) => void): this
  override on(event: 'error', listener: (error: Error, message?: string) => void): this
  override on(event: string, listener: (...args: never[]) => void): this {
    return super.on(event, listener as Parameters<EventEmitter['on']>[1])
  }

  override removeListener(event: 'checking-for-update', listener: () => void): this
  override removeListener(event: 'update-available', listener: (info: UpdateInfoLike) => void): this
  override removeListener(
    event: 'update-not-available',
    listener: (info: UpdateInfoLike) => void
  ): this
  override removeListener(
    event: 'download-progress',
    listener: (info: ProgressInfoLike) => void
  ): this
  override removeListener(
    event: 'update-downloaded',
    listener: (info: UpdateInfoLike) => void
  ): this
  override removeListener(event: 'error', listener: (error: Error, message?: string) => void): this
  override removeListener(event: string, listener: (...args: never[]) => void): this {
    return super.removeListener(event, listener as Parameters<EventEmitter['removeListener']>[1])
  }
}

describe('UpdaterService', () => {
  const tempDirs: string[] = []
  let fakeUpdater: FakeAutoUpdater
  let fakeApp: UpdaterAppAdapter
  let storagePath: string
  let currentNow: number

  function makeService(
    overrides: Partial<ConstructorParameters<typeof UpdaterService>[0]> = {}
  ): UpdaterService {
    return new UpdaterService({
      appAdapter: fakeApp,
      autoUpdaterAdapter: fakeUpdater,
      storagePath,
      platform: 'linux',
      arch: 'x64',
      env: {},
      now: () => currentNow,
      ...overrides
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    currentNow = Date.parse('2026-12-26T12:00:00.000Z')
    const dir = mkdtempSync(join(tmpdir(), 'updater-svc-test-'))
    tempDirs.push(dir)
    storagePath = join(dir, 'updater-preferences.json')
    fakeUpdater = new FakeAutoUpdater()
    fakeApp = {
      isPackaged: true,
      getVersion: () => '0.1.0',
      getPath: () => dir
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
  })

  it('reports unsupported reasons for dev builds, non-linux platforms, and snap packages', async () => {
    const devService = makeService({
      appAdapter: { isPackaged: false, getVersion: () => '0.1.0', getPath: () => '/tmp' }
    })
    devService.init()
    expect(devService.getSnapshot().status).toBe('unsupported')
    expect(devService.getSnapshot().unsupportedReason).toBe('dev-build')
    expect((await devService.checkForUpdates()).status).toBe('unsupported')
    expect((await devService.downloadUpdate()).status).toBe('unsupported')
    devService.quitAndInstall()
    expect(fakeUpdater.checkForUpdates).not.toHaveBeenCalled()
    expect(fakeUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(fakeUpdater.quitAndInstall).not.toHaveBeenCalled()

    const winService = makeService({ platform: 'win32' })
    winService.init()
    expect(winService.getSnapshot().unsupportedReason).toBe('platform-unsupported')

    const snapService = makeService({ env: { SNAP: '/snap/developer-toolbox/current' } })
    snapService.init()
    expect(snapService.getSnapshot().unsupportedReason).toBe('snap-managed')
  })

  it('configures stable and prerelease channels accurately and handles downgrade flag', async () => {
    const prereleaseService = makeService({
      appAdapter: { isPackaged: true, getVersion: () => '0.2.0-rc.1', getPath: () => '/tmp' }
    })
    prereleaseService.init()
    expect(fakeUpdater.logger).toBe(console)
    expect(fakeUpdater.allowPrerelease).toBe(true)
    expect(fakeUpdater.channel).toBe('rc')
    expect(fakeUpdater.allowDowngrade).toBe(false)

    // Switching prerelease user to stable enables downgrade back to latest stable.
    await prereleaseService.updatePreferences({ channel: 'stable' })
    expect(fakeUpdater.allowPrerelease).toBe(false)
    expect(fakeUpdater.channel).toBe('latest')
    expect(fakeUpdater.allowDowngrade).toBe(true)

    await prereleaseService.updatePreferences({
      channel: 'beta',
      autoDownload: false,
      installOnQuit: false
    })
    expect(fakeUpdater.allowPrerelease).toBe(true)
    expect(fakeUpdater.channel).toBe('beta')
    expect(fakeUpdater.allowDowngrade).toBe(false)
    expect(fakeUpdater.autoDownload).toBe(false)
    expect(fakeUpdater.autoInstallOnAppQuit).toBe(false)

    prereleaseService.dispose()

    // Stable user stays allowDowngrade = false on stable channel despite setter side effect.
    const stableService = makeService({
      storagePath: `${storagePath}.stable.json`
    })
    stableService.init()
    expect(fakeUpdater.allowPrerelease).toBe(false)
    expect(fakeUpdater.channel).toBe('latest')
    expect(fakeUpdater.allowDowngrade).toBe(false)
    stableService.dispose()
  })

  it('runs startup check and periodic checks according to checkFrequency', async () => {
    const service = makeService()
    service.init()
    // Calling init twice is idempotent.
    service.init()
    expect(fakeUpdater.checkForUpdates).toHaveBeenCalledTimes(1)

    fakeUpdater.emit('update-not-available', { version: '0.1.0' })
    await vi.advanceTimersByTimeAsync(4 * 3600_000)
    expect(fakeUpdater.checkForUpdates).toHaveBeenCalledTimes(2)

    fakeUpdater.emit('update-not-available', { version: '0.1.0' })
    await service.updatePreferences({ checkFrequency: 'manual' })
    await vi.advanceTimersByTimeAsync(24 * 3600_000)
    expect(fakeUpdater.checkForUpdates).toHaveBeenCalledTimes(2)

    await service.updatePreferences({ checkFrequency: 'daily' })
    await vi.advanceTimersByTimeAsync(24 * 3600_000)
    expect(fakeUpdater.checkForUpdates).toHaveBeenCalledTimes(3)
    service.dispose()
  })

  it('skips startup check when checkFrequency is manual', async () => {
    const preconfigured = makeService()
    await preconfigured.updatePreferences({ checkFrequency: 'manual' })
    preconfigured.dispose()

    const service = makeService()
    service.init()
    expect(fakeUpdater.checkForUpdates).not.toHaveBeenCalled()
    service.dispose()
  })

  it('transitions through checking, available, downloading, ready, and normalizes metadata', async () => {
    const service = makeService()
    const snapshots: UpdaterSnapshot[] = []
    service.onStateChanged((snap) => snapshots.push(snap))
    service.init()

    fakeUpdater.emit('checking-for-update')
    expect(service.getSnapshot().status).toBe('checking')

    fakeUpdater.emit('update-available', {
      version: '0.2.0',
      releaseDate: '2026-12-26T10:00:00.000Z',
      releaseNotes: [
        { version: '0.2.0', note: '- Added updater UI' },
        { note: '- Fixed bug' },
        { version: '0.1.9', note: '   ' }
      ],
      files: [
        {
          url: 'https://github.com/jatkeshave/developer-toolbox/releases/download/v0.2.0/developer-toolbox-0.2.0.AppImage?dl=1',
          size: 123_456,
          sha512: 'abc123=='
        }
      ]
    })

    const available = service.getSnapshot()
    expect(available.status).toBe('available')
    expect(available.lastCheckedAt).toBe('2026-12-26T12:00:00.000Z')
    expect(available.updateInfo).toEqual({
      version: '0.2.0',
      releaseDate: '2026-12-26T10:00:00.000Z',
      releaseNotes: '### 0.2.0\n- Added updater UI\n\n- Fixed bug',
      fileName: 'developer-toolbox-0.2.0.AppImage',
      fileSizeBytes: 123_456,
      sha512: 'abc123==',
      feedUrl: DEFAULT_UPDATER_FEED_URL
    })

    // Returned snapshots are cloned and cannot mutate internal state.
    available.updateInfo!.version = '9.9.9'
    expect(service.getSnapshot().updateInfo?.version).toBe('0.2.0')

    // Progress clamps out-of-range percentages.
    fakeUpdater.emit('download-progress', {
      percent: 125.5,
      transferred: 123_456,
      total: 123_456,
      bytesPerSecond: 10_000
    })
    expect(service.getSnapshot().status).toBe('downloading')
    expect(service.getSnapshot().progress).toEqual({
      percent: 100,
      transferredBytes: 123_456,
      totalBytes: 123_456,
      bytesPerSecond: 10_000
    })

    // quitAndInstall is ignored before status === 'ready'.
    service.quitAndInstall()
    expect(fakeUpdater.quitAndInstall).not.toHaveBeenCalled()

    fakeUpdater.emit('update-downloaded', {
      version: '0.2.0',
      releaseNotes: '  Simple release notes  ',
      path: '/tmp/developer-toolbox-0.2.0.deb',
      sha512: 'fallback-sha=='
    })
    expect(service.getSnapshot().status).toBe('ready')
    expect(service.getSnapshot().progress).toBeNull()
    expect(service.getSnapshot().updateInfo?.releaseNotes).toBe('Simple release notes')
    expect(service.getSnapshot().updateInfo?.fileName).toBe('developer-toolbox-0.2.0.deb')
    expect(service.getSnapshot().updateInfo?.sha512).toBe('fallback-sha==')

    service.quitAndInstall()
    expect(fakeUpdater.quitAndInstall).toHaveBeenCalledTimes(1)
    expect(snapshots.length).toBeGreaterThanOrEqual(4)
    service.dispose()
  })

  it('transitions to up-to-date and handles errors from events and checkForUpdates rejections', async () => {
    const service = makeService()
    service.init()
    fakeUpdater.emit('update-not-available', { version: '0.1.0' })
    expect(service.getSnapshot().status).toBe('up-to-date')
    expect(service.getSnapshot().updateInfo).toBeNull()

    const netError = Object.assign(new Error('Network offline'), { code: 'ERR_NETWORK' })
    fakeUpdater.emit('error', netError)
    expect(service.getSnapshot().status).toBe('error')
    expect(service.getSnapshot().error).toEqual({ code: 'ERR_NETWORK', message: 'Network offline' })

    fakeUpdater.checkForUpdates.mockRejectedValueOnce('string failure')
    const afterReject = await service.checkForUpdates()
    expect(afterReject.status).toBe('error')
    expect(afterReject.error).toEqual({ code: null, message: 'string failure' })

    // Duplicate check while already checking is a no-op.
    fakeUpdater.checkForUpdates.mockImplementationOnce(() => new Promise(() => {}))
    const pendingCheck = service.checkForUpdates()
    expect(service.getSnapshot().status).toBe('checking')
    const duplicate = await service.checkForUpdates()
    expect(duplicate.status).toBe('checking')
    void pendingCheck
    service.dispose()
  })

  it('cancels an in-flight download cleanly without entering error state', async () => {
    let rejectDownload: ((err: Error) => void) | null = null
    let capturedToken: CancellationToken | undefined

    fakeUpdater.downloadUpdate.mockImplementationOnce((token) => {
      capturedToken = token
      return new Promise((_resolve, reject) => {
        rejectDownload = reject
      })
    })

    const service = makeService()
    service.init()
    fakeUpdater.emit('update-available', {
      version: '0.2.0',
      files: [{ url: 'app-0.2.0.AppImage', size: 1000, sha512: 'sha==' }]
    })

    const downloadPromise = service.downloadUpdate()
    expect(service.getSnapshot().status).toBe('downloading')
    expect(capturedToken).toBeInstanceOf(CancellationToken)

    // Calling downloadUpdate again while downloading is ignored.
    await service.downloadUpdate()
    expect(fakeUpdater.downloadUpdate).toHaveBeenCalledTimes(1)

    // Cancel sets token.cancelled and restores status to 'available'.
    const cancelledSnap = service.cancelDownload()
    expect(capturedToken?.cancelled).toBe(true)
    expect(cancelledSnap.status).toBe('available')
    expect(cancelledSnap.progress).toBeNull()
    expect(cancelledSnap.error).toBeNull()

    // Late progress/error events after cancellation are ignored.
    fakeUpdater.emit('download-progress', {
      percent: 50,
      transferred: 500,
      total: 1000,
      bytesPerSecond: 100
    })
    fakeUpdater.emit('error', new Error('Cancelled by user'))
    expect(service.getSnapshot().status).toBe('available')

    rejectDownload!(new Error('Cancelled'))
    const finalSnap = await downloadPromise
    expect(finalSnap.status).toBe('available')
    expect(finalSnap.error).toBeNull()
    service.dispose()
  })

  it('enters error state when downloadUpdate fails without cancellation', async () => {
    fakeUpdater.downloadUpdate.mockRejectedValueOnce(new Error('Disk full'))

    const service = makeService()
    service.init()
    fakeUpdater.emit('update-available', { version: '0.2.0' })

    const snap = await service.downloadUpdate()
    expect(snap.status).toBe('error')
    expect(snap.error).toEqual({ code: null, message: 'Disk full' })
    service.dispose()
  })

  it('persists skippedVersion and unsubscribes/cleans up on dispose', async () => {
    const service = makeService()
    const listener = vi.fn()
    const unsubscribe = service.onStateChanged(listener)
    service.init()

    const skipped = await service.skipVersion('  0.2.0  ')
    expect(skipped.preferences.skippedVersion).toBe('0.2.0')
    expect(listener).toHaveBeenCalled()

    const cleared = await service.skipVersion(null)
    expect(cleared.preferences.skippedVersion).toBeNull()

    unsubscribe()
    const callCountAfterUnsub = listener.mock.calls.length

    expect(fakeUpdater.listenerCount('checking-for-update')).toBe(1)
    expect(fakeUpdater.listenerCount('error')).toBe(1)

    service.dispose()
    expect(fakeUpdater.listenerCount('checking-for-update')).toBe(0)
    expect(fakeUpdater.listenerCount('update-available')).toBe(0)
    expect(fakeUpdater.listenerCount('update-not-available')).toBe(0)
    expect(fakeUpdater.listenerCount('download-progress')).toBe(0)
    expect(fakeUpdater.listenerCount('update-downloaded')).toBe(0)
    expect(fakeUpdater.listenerCount('error')).toBe(0)
    expect(listener).toHaveBeenCalledTimes(callCountAfterUnsub)
  })
})
