import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_CHANNELS, type AppVersions } from '@shared/ipc/domains/app.ipc'
import {
  UPDATER_CHANNELS,
  type UpdateReleaseMetadata,
  type UpdaterPreferences,
  type UpdaterSnapshot
} from '@shared/ipc/domains/updater.ipc'
import { renderRoute } from './render-route'

const SAMPLE_VERSIONS: AppVersions = {
  electron: '35.2.0',
  chrome: '134.0.0',
  node: '22.14.0'
}

const SAMPLE_UPDATE: UpdateReleaseMetadata = {
  version: '0.2.0',
  releaseDate: '2026-12-24T10:30:00.000Z',
  releaseNotes:
    '<h2>Added</h2><ul><li>Added live update progress<script>window.__xss=1</script></li></ul><h2>Fixed</h2><ul><li><img src=x onerror="window.__xss=2" />Fixed download cancel handling</li></ul>',
  fileName: 'developer-toolbox-0.2.0-linux-x64.AppImage',
  fileSizeBytes: 88_709_530,
  sha512: 'abc123sha512digest==',
  feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
}

function createSnapshot(overrides: Partial<UpdaterSnapshot> = {}): UpdaterSnapshot {
  const defaultPrefs: UpdaterPreferences = {
    channel: 'stable',
    checkFrequency: '4h',
    autoDownload: true,
    installOnQuit: true,
    showInAppToast: true,
    skippedVersion: null
  }
  return {
    status: 'up-to-date',
    unsupportedReason: null,
    currentVersion: '0.1.0',
    platform: 'linux',
    arch: 'x64',
    lastCheckedAt: new Date().toISOString(),
    updateInfo: null,
    progress: null,
    error: null,
    preferences: defaultPrefs,
    ...overrides
  }
}

function mockUpdaterApi(initialSnapshot: UpdaterSnapshot): {
  invokeMock: ReturnType<typeof vi.mocked<typeof window.api.invoke>>
  emit: (next: UpdaterSnapshot) => void
  getState: () => UpdaterSnapshot
} {
  let state = structuredClone(initialSnapshot)
  const listeners = new Set<(snapshot: UpdaterSnapshot) => void>()

  const emit = (next: UpdaterSnapshot): void => {
    state = structuredClone(next)
    for (const listener of listeners) {
      listener(structuredClone(state))
    }
  }

  const invokeMock = vi.mocked(window.api.invoke)
  invokeMock.mockImplementation(async (channel: string, ...args: unknown[]) => {
    switch (channel) {
      case APP_CHANNELS.APP_GET_VERSIONS:
        return SAMPLE_VERSIONS as never
      case UPDATER_CHANNELS.UPDATER_GET_STATE:
        return structuredClone(state) as never
      case UPDATER_CHANNELS.UPDATER_CHECK:
        return structuredClone(state) as never
      case UPDATER_CHANNELS.UPDATER_DOWNLOAD:
        emit({
          ...state,
          status: 'downloading',
          progress: {
            percent: 42,
            transferredBytes: 37_258_002,
            totalBytes: 88_709_530,
            bytesPerSecond: 10_485_760
          }
        })
        return structuredClone(state) as never
      case UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD:
        emit({
          ...state,
          status: 'available',
          progress: null
        })
        return structuredClone(state) as never
      case UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL:
        return undefined as never
      case UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES: {
        const patch = (args[0] ?? {}) as Partial<UpdaterPreferences>
        emit({
          ...state,
          preferences: { ...state.preferences, ...patch }
        })
        return structuredClone(state) as never
      }
      case UPDATER_CHANNELS.UPDATER_SKIP_VERSION: {
        const version = (args[0] ?? null) as string | null
        emit({
          ...state,
          preferences: { ...state.preferences, skippedVersion: version }
        })
        return structuredClone(state) as never
      }
      default:
        return undefined as never
    }
  })

  const onMock = vi.mocked(window.api.on)
  onMock.mockImplementation((channel: string, listener: (payload: never) => void) => {
    if (channel === UPDATER_CHANNELS.UPDATER_STATE_CHANGED) {
      const typed = listener as (snapshot: UpdaterSnapshot) => void
      listeners.add(typed)
      return () => {
        listeners.delete(typed)
      }
    }
    return () => {}
  })

  return { invokeMock, emit, getState: () => state }
}

describe('Software Updates panel', () => {
  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).__xss
  })

  it('renders up-to-date state with runtime versions and invokes check on Check Again', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(createSnapshot({ status: 'up-to-date' }))

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText("You're up to date")).toBeInTheDocument()
    expect(await screen.findByText(/v0\.1\.0 · Electron 35\.2\.0/)).toBeInTheDocument()
    expect(screen.getByText('134.0.0')).toBeInTheDocument()
    expect(screen.getByText('22.14.0')).toBeInTheDocument()
    expect(screen.getByText('No release notes available')).toBeInTheDocument()
    expect(screen.getByText('Pending update manifest')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Check Again' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CHECK)
  })

  it('disables update checks while checking', async () => {
    mockUpdaterApi(createSnapshot({ status: 'checking' }))

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText('Checking for updates…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check for Updates' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
  })

  it('handles available update with safe XSS-stripped release notes, SHA-512, tab badge, Skip Version, and Download & Install', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(
      createSnapshot({
        status: 'available',
        updateInfo: SAMPLE_UPDATE
      })
    )

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText('Version 0.2.0 is available')).toBeInTheDocument()
    const releaseNotesHeading = screen.getByRole('heading', { name: 'Release Notes — v0.2.0' })
    const releaseNotesSection = releaseNotesHeading.closest('section')
    expect(releaseNotesSection).not.toBeNull()
    const notesScope = within(releaseNotesSection as HTMLElement)
    expect(notesScope.getByText('Added live update progress')).toBeInTheDocument()
    expect(notesScope.getByText('Fixed download cancel handling')).toBeInTheDocument()
    expect(notesScope.getByText('abc123sha512digest==')).toBeInTheDocument()
    expect((window as unknown as Record<string, unknown>).__xss).toBeUndefined()
    expect(document.querySelector('#release-notes-section script')).toBeNull()
    expect(document.querySelector('#release-notes-section img')).toBeNull()

    const updatesTab = screen.getByRole('tab', { name: /Software Updates/i })
    expect(within(updatesTab).getByText('v0.2.0')).toBeInTheDocument()

    const statusSection = screen.getByRole('region', { name: 'Update status' })
    const statusScope = within(statusSection)

    await user.click(statusScope.getByRole('button', { name: 'Skip Version' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_SKIP_VERSION, '0.2.0')
    await waitFor(() => {
      expect(within(updatesTab).queryByText('v0.2.0')).not.toBeInTheDocument()
    })

    await user.click(statusScope.getByRole('button', { name: 'Download & Install' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_DOWNLOAD)
    expect(await screen.findByText('Downloading v0.2.0…')).toBeInTheDocument()
  })

  it('shows download telemetry, Cancel button, and no Pause/Resume buttons while downloading', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(
      createSnapshot({
        status: 'downloading',
        updateInfo: SAMPLE_UPDATE,
        progress: {
          percent: 48,
          transferredBytes: 42_580_574,
          totalBytes: 88_709_530,
          bytesPerSecond: 14_889_779
        }
      })
    )

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText('Downloading v0.2.0…')).toBeInTheDocument()
    expect(screen.getByText('developer-toolbox-0.2.0-linux-x64.AppImage')).toBeInTheDocument()
    expect(screen.getByText('48%')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Update download progress' })).toHaveAttribute(
      'aria-valuenow',
      '48'
    )
    expect(screen.getByText(/40\.6 MB \/ 84\.6 MB · 14\.2 MB\/s/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /pause/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /resume/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD)
    expect(await screen.findByText('Version 0.2.0 is available')).toBeInTheDocument()
  })

  it('renders ready state with Install on Quit and Restart & Install actions', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(
      createSnapshot({
        status: 'ready',
        updateInfo: SAMPLE_UPDATE
      })
    )

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText('v0.2.0 is ready to install')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Install on Quit' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      installOnQuit: true
    })

    await user.click(screen.getByRole('button', { name: 'Restart & Install' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL)
  })

  it('renders error state and triggers Retry Check', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(
      createSnapshot({
        status: 'error',
        error: {
          code: 'ERR_CONNECTION_TIMED_OUT',
          message: 'Connection timed out while checking GitHub Releases.'
        }
      })
    )

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText('Unable to check for updates')).toBeInTheDocument()
    expect(
      screen.getByText('Connection timed out while checking GitHub Releases.')
    ).toBeInTheDocument()
    expect(screen.getByText('Code: ERR_CONNECTION_TIMED_OUT')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry Check' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CHECK)
  })

  it.each([
    { reason: 'dev-build' as const, text: /unpackaged development build/i },
    { reason: 'snap-managed' as const, text: /managed by the Snap Store/i },
    {
      reason: 'platform-unsupported' as const,
      text: /currently supported on Linux builds only/i
    }
  ])('renders explicit unsupported messaging for $reason', async ({ reason, text }) => {
    mockUpdaterApi(
      createSnapshot({
        status: 'unsupported',
        unsupportedReason: reason
      })
    )

    renderRoute('/settings?tab=updates')

    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check for Updates' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Check Again' })).not.toBeInTheDocument()
  })

  it('updates release channel, check frequency, and preference switches', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterApi(createSnapshot({ status: 'up-to-date' }))

    renderRoute('/settings?tab=updates')

    expect(await screen.findByRole('group', { name: 'Release Channel' })).toBeInTheDocument()
    const channelGroup = screen.getByRole('group', { name: 'Release Channel' })

    for (const [label, channel] of [
      ['RC', 'rc'],
      ['Beta', 'beta'],
      ['Alpha', 'alpha'],
      ['Stable', 'stable']
    ] as const) {
      await user.click(within(channelGroup).getByRole('button', { name: label }))
      expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
        channel
      })
    }

    const freqSelect = screen.getByLabelText('Check Frequency')
    await user.selectOptions(freqSelect, 'daily')
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      checkFrequency: 'daily'
    })

    await user.click(screen.getByRole('switch', { name: 'Auto-download updates' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      autoDownload: false
    })

    await user.click(screen.getByRole('switch', { name: 'Install on quit' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      installOnQuit: false
    })

    await user.click(screen.getByRole('switch', { name: 'In-app update toast' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      showInAppToast: false
    })
  })

  it('deep-links to release notes section via ?tab=updates&section=release-notes', async () => {
    mockUpdaterApi(
      createSnapshot({
        status: 'available',
        updateInfo: SAMPLE_UPDATE
      })
    )

    const scrollSpy = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scrollSpy,
      configurable: true,
      writable: true
    })

    renderRoute('/settings?tab=updates&section=release-notes')

    expect(
      await screen.findByRole('heading', { name: 'Release Notes — v0.2.0' })
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    })
  })
})
