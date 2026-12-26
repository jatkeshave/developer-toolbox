import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATER_CHANNELS, type UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import { renderRoute } from './render-route'

function makeSnapshot(overrides: Partial<UpdaterSnapshot> = {}): UpdaterSnapshot {
  return {
    status: 'available',
    unsupportedReason: null,
    currentVersion: '1.0.0',
    platform: 'linux',
    arch: 'x64',
    lastCheckedAt: '2026-12-26T10:00:00.000Z',
    updateInfo: {
      version: '2.4.0',
      releaseDate: '2026-12-26T00:00:00.000Z',
      releaseNotes: '## Added\n- Faster JSON formatting engine.\n- New color presets.',
      fileName: 'Developer-Toolbox-2.4.0.AppImage',
      fileSizeBytes: 85 * 1024 * 1024,
      sha512: 'abc123def456',
      feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
    },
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

function mockUpdaterIpc(initial: UpdaterSnapshot): {
  emit: (next: UpdaterSnapshot) => void
  invokeMock: ReturnType<typeof vi.mocked<typeof window.api.invoke>>
} {
  let listener: ((snapshot: UpdaterSnapshot) => void) | null = null
  const invokeMock = vi.mocked(window.api.invoke)
  const onMock = vi.mocked(window.api.on)

  invokeMock.mockImplementation(async (channel: string, ...args: unknown[]) => {
    switch (channel) {
      case UPDATER_CHANNELS.UPDATER_GET_STATE:
        return initial as never
      case UPDATER_CHANNELS.UPDATER_DOWNLOAD:
        return makeSnapshot({
          ...initial,
          status: 'downloading',
          progress: {
            percent: 42,
            transferredBytes: 35 * 1024 * 1024,
            totalBytes: 85 * 1024 * 1024,
            bytesPerSecond: 2 * 1024 * 1024
          }
        }) as never
      case UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD:
        return makeSnapshot({ ...initial, status: 'available', progress: null }) as never
      case UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES: {
        const patch = (args[0] ?? {}) as Partial<UpdaterSnapshot['preferences']>
        return makeSnapshot({
          ...initial,
          preferences: { ...initial.preferences, ...patch }
        }) as never
      }
      case UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL:
        return undefined as never
      case UPDATER_CHANNELS.UPDATER_CHECK:
        return initial as never
      default:
        return undefined as never
    }
  })

  onMock.mockImplementation((channel, cb) => {
    if (channel === UPDATER_CHANNELS.UPDATER_STATE_CHANGED) {
      listener = cb as (snapshot: UpdaterSnapshot) => void
    }
    return () => {
      if (listener === cb) {
        listener = null
      }
    }
  })

  return {
    emit(next: UpdaterSnapshot) {
      act(() => {
        listener?.(next)
      })
    },
    invokeMock
  }
}

describe('UpdateToast and UpdateMenubarPill', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('auto-shows toast and menubar pill when update is available and strips unsafe HTML in summary', async () => {
    const user = userEvent.setup()
    const snapshot = makeSnapshot({
      updateInfo: {
        version: '2.4.0',
        releaseDate: '2026-12-26T00:00:00.000Z',
        releaseNotes: '<script>alert(1)</script><ul><li>Improved diff viewer speed.</li></ul>',
        fileName: 'Developer-Toolbox-2.4.0.AppImage',
        fileSizeBytes: 85 * 1024 * 1024,
        sha512: 'abc123',
        feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
      }
    })
    const { invokeMock } = mockUpdaterIpc(snapshot)

    renderRoute('/')

    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    expect(within(toast).getByText('Update Available')).toBeInTheDocument()
    expect(within(toast).getByText('v2.4.0')).toBeInTheDocument()
    expect(within(toast).getByText('85.0 MB · SHA-512 Verified')).toBeInTheDocument()
    expect(within(toast).getByText('Improved diff viewer speed.')).toBeInTheDocument()
    expect(within(toast).queryByText(/alert\(1\)/i)).not.toBeInTheDocument()

    // Menubar pill shows available state
    expect(screen.getByRole('button', { name: /v2\.4\.0 available/i })).toBeInTheDocument()

    // Download & Install triggers IPC download
    await user.click(within(toast).getByRole('button', { name: /Download & Install/i }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_DOWNLOAD)
  })

  it('renders fallback copy when metadata fields are null in available state', async () => {
    const snapshot = makeSnapshot({
      updateInfo: {
        version: '2.5.0',
        releaseDate: null,
        releaseNotes: null,
        fileName: null,
        fileSizeBytes: null,
        sha512: null,
        feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
      }
    })
    mockUpdaterIpc(snapshot)

    renderRoute('/')

    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    expect(within(toast).getByText('— · Signed Release')).toBeInTheDocument()
    expect(
      within(toast).getByText('A new version of Developer Toolbox is ready to download.')
    ).toBeInTheDocument()
  })

  it('dismisses available toast with Later and X button, and toggles back open via menubar pill', async () => {
    const user = userEvent.setup()
    mockUpdaterIpc(makeSnapshot())

    renderRoute('/')

    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    await user.click(within(toast).getByRole('button', { name: 'Later' }))
    await waitFor(() => {
      expect(
        screen.queryByRole('status', { name: 'Software update notification' })
      ).not.toBeInTheDocument()
    })

    const pill = screen.getByRole('button', { name: /v2\.4\.0 available/i })
    expect(pill).toHaveAttribute('aria-pressed', 'false')

    await user.click(pill)
    const reopened = await screen.findByRole('status', { name: 'Software update notification' })
    expect(pill).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(reopened).getByRole('button', { name: 'Dismiss update notification' }))
    await waitFor(() => {
      expect(
        screen.queryByRole('status', { name: 'Software update notification' })
      ).not.toBeInTheDocument()
    })
  })

  it('suppresses auto-show when showInAppToast is false while keeping the menubar pill clickable', async () => {
    const user = userEvent.setup()
    const base = makeSnapshot()
    mockUpdaterIpc({
      ...base,
      preferences: { ...base.preferences, showInAppToast: false }
    })

    renderRoute('/')

    const pill = await screen.findByRole('button', { name: /v2\.4\.0 available/i })
    expect(
      screen.queryByRole('status', { name: 'Software update notification' })
    ).not.toBeInTheDocument()

    await user.click(pill)
    expect(
      await screen.findByRole('status', { name: 'Software update notification' })
    ).toBeInTheDocument()
  })

  it('suppresses both toast and menubar pill when skippedVersion matches updateInfo.version', async () => {
    const base = makeSnapshot()
    const { emit } = mockUpdaterIpc({
      ...base,
      preferences: { ...base.preferences, skippedVersion: '2.4.0' }
    })

    renderRoute('/')

    await waitFor(() => {
      expect(window.api.invoke).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_GET_STATE)
    })
    expect(
      screen.queryByRole('status', { name: 'Software update notification' })
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /v2\.4\.0 available/i })).not.toBeInTheDocument()

    // Newer version surfaces normally
    emit(
      makeSnapshot({
        updateInfo: {
          ...base.updateInfo!,
          version: '2.5.0'
        },
        preferences: { ...base.preferences, skippedVersion: '2.4.0' }
      })
    )

    expect(await screen.findByRole('button', { name: /v2\.5\.0 available/i })).toBeInTheDocument()
    expect(
      await screen.findByRole('status', { name: 'Software update notification' })
    ).toBeInTheDocument()
  })

  it('shows downloading progress, real Cancel button (no Pause), and Hide button', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterIpc(
      makeSnapshot({
        status: 'downloading',
        progress: {
          percent: 63.4,
          transferredBytes: 54 * 1024 * 1024,
          totalBytes: 85 * 1024 * 1024,
          bytesPerSecond: 3 * 1024 * 1024
        }
      })
    )

    renderRoute('/')

    const pill = await screen.findByRole('button', { name: /Downloading 63%/i })
    await user.click(pill)

    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    expect(within(toast).getByText('Downloading Update')).toBeInTheDocument()
    expect(within(toast).getByText('Developer-Toolbox-2.4.0.AppImage')).toBeInTheDocument()
    expect(within(toast).getByText('63% · 3.0 MB/s')).toBeInTheDocument()
    expect(
      within(toast).getByRole('progressbar', { name: 'Update download progress' })
    ).toBeInTheDocument()
    expect(within(toast).queryByRole('button', { name: /Pause|Resume/i })).not.toBeInTheDocument()

    await user.click(within(toast).getByRole('button', { name: 'Cancel download' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CANCEL_DOWNLOAD)

    const nextToast = await screen.findByRole('status', { name: 'Software update notification' })
    await user.click(within(nextToast).getByRole('button', { name: 'Details' }))
    await waitFor(() => {
      expect(
        screen.queryByRole('status', { name: 'Software update notification' })
      ).not.toBeInTheDocument()
    })
  })

  it('supports Hide button on downloading state', async () => {
    const user = userEvent.setup()
    mockUpdaterIpc(
      makeSnapshot({
        status: 'downloading',
        progress: {
          percent: 25,
          transferredBytes: 20 * 1024 * 1024,
          totalBytes: 85 * 1024 * 1024,
          bytesPerSecond: 1024 * 1024
        }
      })
    )

    renderRoute('/')

    await user.click(await screen.findByRole('button', { name: /Downloading 25%/i }))
    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    await user.click(within(toast).getByRole('button', { name: 'Hide' }))

    await waitFor(() => {
      expect(
        screen.queryByRole('status', { name: 'Software update notification' })
      ).not.toBeInTheDocument()
    })
  })

  it('auto-shows ready toast and handles On Quit and Restart Now actions', async () => {
    const user = userEvent.setup()
    const { invokeMock } = mockUpdaterIpc(makeSnapshot({ status: 'ready' }))

    renderRoute('/')

    const pill = await screen.findByRole('button', { name: /v2\.4\.0 ready/i })
    expect(pill).toBeInTheDocument()

    const toast = await screen.findByRole('status', { name: 'Software update notification' })
    expect(within(toast).getByText('Ready to Restart')).toBeInTheDocument()
    expect(within(toast).getByText('SHA-512 Verified')).toBeInTheDocument()
    expect(
      within(toast).getByText(
        'Developer Toolbox v2.4.0 is staged and ready. Restart now to apply the update.'
      )
    ).toBeInTheDocument()

    await user.click(within(toast).getByRole('button', { name: 'Restart Now' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_QUIT_AND_INSTALL)

    await user.click(within(toast).getByRole('button', { name: 'On Quit' }))
    expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_UPDATE_PREFERENCES, {
      installOnQuit: true
    })
    await waitFor(() => {
      expect(
        screen.queryByRole('status', { name: 'Software update notification' })
      ).not.toBeInTheDocument()
    })
  })

  it('navigates to /settings?tab=updates and dismisses toast when clicking Details in all 3 states', async () => {
    const user = userEvent.setup()
    const states: Array<{ status: 'available' | 'downloading' | 'ready'; openViaPill?: boolean }> =
      [{ status: 'available' }, { status: 'downloading', openViaPill: true }, { status: 'ready' }]

    for (const entry of states) {
      vi.clearAllMocks()
      mockUpdaterIpc(
        makeSnapshot({
          status: entry.status,
          progress:
            entry.status === 'downloading'
              ? {
                  percent: 50,
                  transferredBytes: 42 * 1024 * 1024,
                  totalBytes: 85 * 1024 * 1024,
                  bytesPerSecond: 2 * 1024 * 1024
                }
              : null
        })
      )

      const { router, unmount } = renderRoute('/')
      if (entry.openViaPill) {
        await user.click(await screen.findByRole('button', { name: /Downloading 50%/i }))
      }
      const toast = await screen.findByRole('status', { name: 'Software update notification' })
      await user.click(within(toast).getByRole('button', { name: 'Details' }))

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/settings')
        expect(router.state.location.search).toMatchObject({ tab: 'updates' })
        expect(
          screen.queryByRole('status', { name: 'Software update notification' })
        ).not.toBeInTheDocument()
      })
      unmount()
    }
  })
})
