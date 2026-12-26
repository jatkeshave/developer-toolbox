import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { UPDATER_CHANNELS, type UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import type { UpdaterService } from './updater.service'
import { registerUpdaterIpc } from './updater.ipc'

function makeSnapshot(overrides: Partial<UpdaterSnapshot> = {}): UpdaterSnapshot {
  return {
    status: 'idle',
    unsupportedReason: null,
    currentVersion: '0.1.0',
    platform: 'linux',
    arch: 'x64',
    lastCheckedAt: null,
    updateInfo: null,
    progress: null,
    error: null,
    preferences: {
      channel: 'stable',
      checkFrequency: '4h',
      autoDownload: true,
      installOnQuit: true,
      showInAppToast: true,
      skippedVersion: null
    },
    ...overrides
  }
}

function makeFakeWindow(destroyed = false): BrowserWindow {
  return {
    isDestroyed: () => destroyed,
    webContents: { id: destroyed ? 2 : 1 }
  } as unknown as BrowserWindow
}

describe('registerUpdaterIpc', () => {
  it('registers all 7 invoke handlers, broadcasts state changes to live windows, and cleans up on dispose', async () => {
    const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>()
    const disposers: Array<() => void | Promise<void>> = []
    const emitSpy = vi.fn()

    const registrar: DomainIpcRegistrar = {
      handle(channel, handler) {
        handlers.set(channel, handler as (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown)
      },
      on: vi.fn(),
      emit: emitSpy,
      onDispose(cleanup) {
        disposers.push(cleanup)
      }
    }

    let stateListener: ((snapshot: UpdaterSnapshot) => void) | null = null
    const unsubscribeSpy = vi.fn()
    const snapshot = makeSnapshot()
    const fakeService = {
      getSnapshot: vi.fn(() => snapshot),
      checkForUpdates: vi.fn(async () => makeSnapshot({ status: 'checking' })),
      downloadUpdate: vi.fn(async () => makeSnapshot({ status: 'downloading' })),
      cancelDownload: vi.fn(() => makeSnapshot({ status: 'available' })),
      quitAndInstall: vi.fn(),
      updatePreferences: vi.fn(async (patch) =>
        makeSnapshot({ preferences: { ...snapshot.preferences, ...patch } })
      ),
      skipVersion: vi.fn(async (version) =>
        makeSnapshot({ preferences: { ...snapshot.preferences, skippedVersion: version } })
      ),
      onStateChanged: vi.fn((listener: (s: UpdaterSnapshot) => void) => {
        stateListener = listener
        return unsubscribeSpy
      }),
      dispose: vi.fn()
    } as unknown as UpdaterService

    const liveWindow = makeFakeWindow(false)
    const destroyedWindow = makeFakeWindow(true)

    const returned = registerUpdaterIpc(registrar, fakeService, () => [liveWindow, destroyedWindow])
    expect(returned).toBe(fakeService)
    expect(handlers.size).toBe(7)

    const event = {} as IpcMainInvokeEvent
    expect(handlers.get(UPDATER_CHANNELS.UPDATER_GET_STATE)!(event)).toEqual(snapshot)
    expect(await handlers.get(UPDATER_CHANNELS.UPDATER_CHECK)!(event)).toMatchObject({
      status: 'checking'
    })
    expect(await handlers.get(UPDATER_CHANNELS.UPDATER_DOWNLOAD)!(event)).toMatchObject({
      status: 'downloading'
    })
    expect(handlers.get(UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD)!(event)).toMatchObject({
      status: 'available'
    })
    handlers.get(UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL)!(event)
    expect(fakeService.quitAndInstall).toHaveBeenCalledTimes(1)

    expect(
      await handlers.get(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES)!(event, { channel: 'beta' })
    ).toMatchObject({
      preferences: { channel: 'beta' }
    })
    expect(
      await handlers.get(UPDATER_CHANNELS.UPDATER_SKIP_VERSION)!(event, '0.2.0')
    ).toMatchObject({
      preferences: { skippedVersion: '0.2.0' }
    })

    const pushed = makeSnapshot({ status: 'ready' })
    stateListener!(pushed)
    expect(emitSpy).toHaveBeenCalledTimes(1)
    expect(emitSpy).toHaveBeenCalledWith(
      liveWindow.webContents,
      UPDATER_CHANNELS.UPDATER_STATE_CHANGED,
      pushed
    )

    for (const cleanup of disposers) {
      await cleanup()
    }
    expect(unsubscribeSpy).toHaveBeenCalledTimes(1)
    expect(fakeService.dispose).toHaveBeenCalledTimes(1)
  })
})
