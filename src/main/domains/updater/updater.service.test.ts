import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApp, mockAutoUpdater } = vi.hoisted(() => ({
  mockApp: {
    isPackaged: true,
    getVersion: vi.fn(() => '0.1.0')
  },
  mockAutoUpdater: {
    logger: null as unknown,
    allowPrerelease: false,
    checkForUpdatesAndNotify: vi.fn<() => Promise<unknown>>()
  }
}))

vi.mock('electron', () => ({
  app: mockApp
}))

vi.mock('electron-updater', () => ({
  autoUpdater: mockAutoUpdater
}))

import { initAutoUpdates } from './updater.service'

describe('initAutoUpdates', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
  const originalSnap = process.env['SNAP']

  beforeEach(() => {
    mockApp.isPackaged = true
    mockApp.getVersion.mockReturnValue('0.1.0')
    mockAutoUpdater.logger = null
    mockAutoUpdater.allowPrerelease = false
    mockAutoUpdater.checkForUpdatesAndNotify.mockReset().mockResolvedValue(null)
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true })
    delete process.env['SNAP']
  })

  afterEach(() => {
    if (originalPlatform) {
      Object.defineProperty(process, 'platform', originalPlatform)
    }
    if (originalSnap === undefined) {
      delete process.env['SNAP']
    } else {
      process.env['SNAP'] = originalSnap
    }
    vi.restoreAllMocks()
  })

  it('skips updates when app is not packaged', () => {
    mockApp.isPackaged = false

    initAutoUpdates()

    expect(mockAutoUpdater.checkForUpdatesAndNotify).not.toHaveBeenCalled()
  })

  it('skips updates on non-linux platforms', () => {
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })

    initAutoUpdates()

    expect(mockAutoUpdater.checkForUpdatesAndNotify).not.toHaveBeenCalled()
  })

  it('skips updates when running inside a snap package', () => {
    process.env['SNAP'] = '/snap/developer-toolbox/current'

    initAutoUpdates()

    expect(mockAutoUpdater.checkForUpdatesAndNotify).not.toHaveBeenCalled()
  })

  it('configures logger, disables prereleases for stable versions, and checks for updates', () => {
    mockApp.getVersion.mockReturnValue('0.1.0')

    initAutoUpdates()

    expect(mockAutoUpdater.logger).toBe(console)
    expect(mockAutoUpdater.allowPrerelease).toBe(false)
    expect(mockAutoUpdater.checkForUpdatesAndNotify).toHaveBeenCalledTimes(1)
  })

  it('enables prereleases when version includes a prerelease tag', () => {
    mockApp.getVersion.mockReturnValue('0.2.0-beta.1')

    initAutoUpdates()

    expect(mockAutoUpdater.allowPrerelease).toBe(true)
    expect(mockAutoUpdater.checkForUpdatesAndNotify).toHaveBeenCalledTimes(1)
  })

  it('logs an error when checkForUpdatesAndNotify rejects', async () => {
    const error = new Error('network error')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockAutoUpdater.checkForUpdatesAndNotify.mockRejectedValue(error)

    initAutoUpdates()

    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith('[updater]', error)
    })
  })
})
