import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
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
})
