import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './render-route'

describe('Settings screen', () => {
  it('renders appearance and editor preferences and updates font size, tab width, and color scheme', async () => {
    const user = userEvent.setup()
    renderRoute('/settings')

    expect(await screen.findByRole('heading', { level: 2, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Appearance & Color Scheme' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editor & Formatting' })).toBeInTheDocument()

    const fontSizeGroup = screen.getByRole('group', { name: 'Font Size' })
    const btn16 = within(fontSizeGroup).getByRole('button', { name: '16px' })
    expect(btn16).toHaveAttribute('aria-pressed', 'false')
    await user.click(btn16)
    expect(btn16).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.style.getPropertyValue('--dt-editor-font-size')).toBe('16px')

    const tabWidthGroup = screen.getByRole('group', { name: 'Tab Width' })
    const btn4 = within(tabWidthGroup).getByRole('button', { name: '4 spaces' })
    await user.click(btn4)
    expect(btn4).toHaveAttribute('aria-pressed', 'true')

    const schemeCombobox = screen.getByRole('combobox', { name: 'Color Scheme' })
    await user.click(schemeCombobox)

    const searchInput = await screen.findByRole('textbox', { name: 'Search color schemes' })
    await user.type(searchInput, 'Dracula')

    const listbox = screen.getByRole('listbox', { name: 'Color schemes' })
    const draculaOption = within(listbox).getByRole('option', { name: 'Dracula' })
    await user.click(draculaOption)

    expect(screen.getByText(/Palette Preview — Dracula/i)).toBeInTheDocument()
  })

  it('navigates to ?tab=updates when clicking the Software Updates tab', async () => {
    const user = userEvent.setup()
    const { router } = renderRoute('/settings')

    expect(await screen.findByRole('tab', { name: 'General' })).toHaveAttribute(
      'aria-selected',
      'true'
    )

    const updatesTab = screen.getByRole('tab', { name: /Software Updates/i })
    await user.click(updatesTab)

    expect(updatesTab).toHaveAttribute('aria-selected', 'true')
    expect(router.state.location.pathname).toBe('/settings')
    expect(router.state.location.search).toEqual({ tab: 'updates' })
    expect(await screen.findByRole('heading', { name: 'Software Updates' })).toBeInTheDocument()
  })
})
