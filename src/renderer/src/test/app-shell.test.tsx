import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { UPDATER_CHANNELS, type UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import { renderRoute } from './render-route'

describe('App Shell navigation and About popup', () => {
  it('renders primary navigation, filters tools in SideNav, and navigates to Settings', async () => {
    const user = userEvent.setup()
    const { router } = renderRoute('/')

    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()

    const sideNav = screen.getByRole('complementary', { name: 'Primary navigation' })
    expect(within(sideNav).getByRole('heading', { name: 'Developer Toolbox' })).toBeInTheDocument()

    const searchInput = within(sideNav).getByRole('textbox', { name: 'Search tools' })
    await user.type(searchInput, 'Hash')

    expect(within(sideNav).getByRole('link', { name: /Hash Generator/i })).toBeInTheDocument()
    expect(
      within(sideNav).queryByRole('link', { name: /Color Converter/i })
    ).not.toBeInTheDocument()

    await user.click(within(sideNav).getByRole('button', { name: 'Clear search' }))
    expect(within(sideNav).getByRole('link', { name: /Color Converter/i })).toBeInTheDocument()

    await user.click(within(sideNav).getByRole('link', { name: 'Settings' }))
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings')
  })

  it('opens and closes the About popup from the Help menu', async () => {
    const user = userEvent.setup()
    renderRoute('/')

    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: 'Help' }))
    const aboutItem = await screen.findByRole('menuitem', { name: 'About' })
    await user.click(aboutItem)

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Developer Toolbox' })).toBeInTheDocument()
    expect(
      within(dialog).getByText(/Originated from the need of tool that can help developer/i)
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('shows pending version badge in Help -> Check for Updates… and navigates to /settings?tab=updates', async () => {
    const user = userEvent.setup()
    const availableSnapshot: UpdaterSnapshot = {
      status: 'available',
      unsupportedReason: null,
      currentVersion: '1.0.0',
      platform: 'linux',
      arch: 'x64',
      lastCheckedAt: '2026-12-26T10:00:00.000Z',
      updateInfo: {
        version: '2.4.0',
        releaseDate: '2026-12-26T00:00:00.000Z',
        releaseNotes: '- Bug fixes',
        fileName: 'Developer-Toolbox-2.4.0.AppImage',
        fileSizeBytes: 80 * 1024 * 1024,
        sha512: 'deadbeef',
        feedUrl: 'https://github.com/jatkeshave/developer-toolbox/releases'
      },
      progress: null,
      error: null,
      preferences: {
        channel: 'stable',
        checkFrequency: '4h',
        autoDownload: true,
        installOnQuit: true,
        showInAppToast: false,
        skippedVersion: null
      }
    }

    const invokeMock = vi.mocked(window.api.invoke)
    invokeMock.mockImplementation(async (...args: unknown[]) => {
      const channel = args[0]
      if (channel === UPDATER_CHANNELS.UPDATER_GET_STATE) {
        return availableSnapshot as never
      }
      return undefined as never
    })

    const { router } = renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_GET_STATE)
    })

    await user.click(screen.getByRole('menuitem', { name: 'Help' }))
    const checkItem = await screen.findByRole('menuitem', { name: /Check for Updates…/i })
    expect(within(checkItem).getByText('v2.4.0')).toBeInTheDocument()

    await user.click(checkItem)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings')
      expect(router.state.location.search).toMatchObject({ tab: 'updates' })
    })
    expect(invokeMock).not.toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CHECK)
  })

  it('triggers updater:check from Help -> Check for Updates… when up-to-date', async () => {
    const user = userEvent.setup()
    const upToDateSnapshot: UpdaterSnapshot = {
      status: 'up-to-date',
      unsupportedReason: null,
      currentVersion: '1.0.0',
      platform: 'linux',
      arch: 'x64',
      lastCheckedAt: '2026-12-26T10:00:00.000Z',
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
      }
    }

    const invokeMock = vi.mocked(window.api.invoke)
    invokeMock.mockImplementation(async (...args: unknown[]) => {
      const channel = args[0]
      if (
        channel === UPDATER_CHANNELS.UPDATER_GET_STATE ||
        channel === UPDATER_CHANNELS.UPDATER_CHECK
      ) {
        return upToDateSnapshot as never
      }
      return undefined as never
    })

    const { router } = renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_GET_STATE)
    })

    await user.click(screen.getByRole('menuitem', { name: 'Help' }))
    await user.click(await screen.findByRole('menuitem', { name: /Check for Updates…/i }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings')
      expect(router.state.location.search).toMatchObject({ tab: 'updates' })
      expect(invokeMock).toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CHECK)
    })
  })

  it('navigates to /settings?tab=updates&section=release-notes from Help -> Release Notes without triggering updater:check', async () => {
    const user = userEvent.setup()
    const invokeMock = vi.mocked(window.api.invoke)
    const { router } = renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: 'Help' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Release Notes' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings')
      expect(router.state.location.search).toMatchObject({
        tab: 'updates',
        section: 'release-notes'
      })
    })
    expect(invokeMock).not.toHaveBeenCalledWith(UPDATER_CHANNELS.UPDATER_CHECK)
  })
})
