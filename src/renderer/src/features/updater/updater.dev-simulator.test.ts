import { describe, expect, it } from 'vitest'
import type { UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import { createSimulatedSnapshot, SIMULATED_UPDATER_STATES } from './updater.dev-simulator'
import { computePendingVersionBadge, createFallbackSnapshot } from './updater-context'

function createBaseSnapshot(): UpdaterSnapshot {
  return {
    status: 'unsupported',
    unsupportedReason: 'dev-build',
    currentVersion: '0.1.5',
    platform: 'linux',
    arch: 'arm64',
    lastCheckedAt: null,
    updateInfo: null,
    progress: null,
    error: null,
    preferences: {
      channel: 'beta',
      checkFrequency: 'daily',
      autoDownload: false,
      installOnQuit: true,
      showInAppToast: false,
      skippedVersion: '0.1.9'
    }
  }
}

describe('updater.dev-simulator', () => {
  it('exposes all 6 simulated updater states in order', () => {
    expect(SIMULATED_UPDATER_STATES).toEqual([
      'up-to-date',
      'checking',
      'available',
      'downloading',
      'ready',
      'error'
    ])
  })

  it('preserves base runtime metadata and clones preferences for every state', () => {
    const base = createBaseSnapshot()

    for (const state of SIMULATED_UPDATER_STATES) {
      const result = createSimulatedSnapshot(state, base)
      expect(result.status).toBe(state)
      expect(result.unsupportedReason).toBeNull()
      expect(result.currentVersion).toBe('0.1.5')
      expect(result.platform).toBe('linux')
      expect(result.arch).toBe('arm64')
      expect(result.preferences).toEqual(base.preferences)
      expect(result.preferences).not.toBe(base.preferences)
    }
  })

  it('produces expected payloads for each state', () => {
    const base = createBaseSnapshot()

    const upToDate = createSimulatedSnapshot('up-to-date', base)
    expect(upToDate.lastCheckedAt).toBeTruthy()
    expect(upToDate.updateInfo).toBeNull()
    expect(upToDate.progress).toBeNull()
    expect(upToDate.error).toBeNull()

    const checking = createSimulatedSnapshot('checking', base)
    expect(checking.lastCheckedAt).toBeNull()
    expect(checking.updateInfo).toBeNull()
    expect(checking.progress).toBeNull()
    expect(checking.error).toBeNull()

    const available = createSimulatedSnapshot('available', base)
    expect(available.updateInfo).toMatchObject({
      version: '0.2.0',
      fileName: 'developer-toolbox-0.2.0-linux-x64.AppImage',
      feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
    })
    expect(available.updateInfo?.releaseNotes).toContain('## Added')
    expect(available.updateInfo?.releaseNotes).toContain('## Improved')
    expect(available.updateInfo?.releaseNotes).toContain('## Fixed')
    expect(available.updateInfo?.sha512).toBeTruthy()
    expect(available.progress).toBeNull()
    expect(available.error).toBeNull()

    const downloading = createSimulatedSnapshot('downloading', base)
    expect(downloading.updateInfo?.version).toBe('0.2.0')
    expect(downloading.progress?.percent).toBe(48)
    expect(downloading.progress?.transferredBytes).toBeGreaterThan(0)
    expect(downloading.progress?.totalBytes).toBeGreaterThan(
      downloading.progress?.transferredBytes ?? 0
    )
    expect(downloading.progress?.bytesPerSecond).toBeGreaterThan(0)
    expect(downloading.error).toBeNull()

    const ready = createSimulatedSnapshot('ready', base)
    expect(ready.updateInfo?.version).toBe('0.2.0')
    expect(ready.progress).toBeNull()
    expect(ready.error).toBeNull()

    const error = createSimulatedSnapshot('error', base)
    expect(error.updateInfo).toBeNull()
    expect(error.progress).toBeNull()
    expect(error.error?.code).toBe('ERR_CONNECTION_TIMED_OUT')
    expect(error.error?.message).toBeTruthy()
  })

  it('computes pendingVersionBadge accurately and respects skippedVersion', () => {
    const fallback = createFallbackSnapshot()
    expect(computePendingVersionBadge(fallback)).toBeNull()

    const available = createSimulatedSnapshot('available', fallback)
    expect(computePendingVersionBadge(available)).toBe('v0.2.0')

    const skipped = {
      ...available,
      preferences: { ...available.preferences, skippedVersion: '0.2.0' }
    }
    expect(computePendingVersionBadge(skipped)).toBeNull()

    const upToDate = createSimulatedSnapshot('up-to-date', fallback)
    expect(computePendingVersionBadge(upToDate)).toBeNull()
  })
})
