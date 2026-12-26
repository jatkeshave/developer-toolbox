import type { UpdateReleaseMetadata, UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'

export type SimulatedUpdaterState =
  'up-to-date' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'

export const SIMULATED_UPDATER_STATES: readonly SimulatedUpdaterState[] = [
  'up-to-date',
  'checking',
  'available',
  'downloading',
  'ready',
  'error'
] as const

const SAMPLE_FILE_SIZE_BYTES = 88_709_530
const SAMPLE_BYTES_PER_SECOND = 14_889_779
const SAMPLE_RELEASE_NOTES = `## Added
- Added Software Updates settings tab with live download progress and release channel controls.
- Added floating in-app update notification toast with quick navigation to release details.

## Improved
- Improved release note parsing to safely strip HTML and format structured sections.
- Improved periodic update check scheduling with manual cancellation support.

## Fixed
- Fixed download cancellation incorrectly surfacing as a network error.
- Fixed skipped update versions re-appearing before a newer release is published.`

const SAMPLE_UPDATE_INFO: UpdateReleaseMetadata = {
  version: '0.2.0',
  releaseDate: '2026-12-24T10:30:00.000Z',
  releaseNotes: SAMPLE_RELEASE_NOTES,
  fileName: 'developer-toolbox-0.2.0-linux-x64.AppImage',
  fileSizeBytes: SAMPLE_FILE_SIZE_BYTES,
  sha512:
    'Y3J5cHRvLXNhbXBsZS1zaGE1MTItZGlnZXN0LWZvci1kZXZlbG9wZXItdG9vbGJveC0wLTItMC1saW51eC14NjQ=',
  feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
}

export function createSimulatedSnapshot(
  state: SimulatedUpdaterState,
  base: UpdaterSnapshot
): UpdaterSnapshot {
  const shared: Omit<
    UpdaterSnapshot,
    'status' | 'updateInfo' | 'progress' | 'error' | 'lastCheckedAt'
  > = {
    unsupportedReason: null,
    currentVersion: base.currentVersion,
    platform: base.platform,
    arch: base.arch,
    preferences: { ...base.preferences }
  }
  const checkedAt = base.lastCheckedAt ?? new Date().toISOString()

  switch (state) {
    case 'up-to-date':
      return {
        ...shared,
        status: 'up-to-date',
        lastCheckedAt: checkedAt,
        updateInfo: null,
        progress: null,
        error: null
      }
    case 'checking':
      return {
        ...shared,
        status: 'checking',
        lastCheckedAt: base.lastCheckedAt,
        updateInfo: null,
        progress: null,
        error: null
      }
    case 'available':
      return {
        ...shared,
        status: 'available',
        lastCheckedAt: checkedAt,
        updateInfo: { ...SAMPLE_UPDATE_INFO },
        progress: null,
        error: null
      }
    case 'downloading':
      return {
        ...shared,
        status: 'downloading',
        lastCheckedAt: checkedAt,
        updateInfo: { ...SAMPLE_UPDATE_INFO },
        progress: {
          percent: 48,
          transferredBytes: Math.round(SAMPLE_FILE_SIZE_BYTES * 0.48),
          totalBytes: SAMPLE_FILE_SIZE_BYTES,
          bytesPerSecond: SAMPLE_BYTES_PER_SECOND
        },
        error: null
      }
    case 'ready':
      return {
        ...shared,
        status: 'ready',
        lastCheckedAt: checkedAt,
        updateInfo: { ...SAMPLE_UPDATE_INFO },
        progress: null,
        error: null
      }
    case 'error':
      return {
        ...shared,
        status: 'error',
        lastCheckedAt: checkedAt,
        updateInfo: null,
        progress: null,
        error: {
          code: 'ERR_CONNECTION_TIMED_OUT',
          message:
            'Connection timed out while checking GitHub Releases. Please verify your network connection and try again.'
        }
      }
  }
}
