import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './render-route'

describe('Color Converter screen', () => {
  it('renders Color Converter and converts #ff0000 to rgb(255 0 0)', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/color-converter')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Color Converter' })
    ).toBeInTheDocument()
    expect(screen.getByText('15 Formats')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Converted Notations' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Channel Adjustments' })).toBeInTheDocument()

    const colorInput = screen.getByLabelText('Color Input')
    await user.clear(colorInput)
    await user.type(colorInput, '#ff0000')

    expect(screen.getByText('rgb(255 0 0)')).toBeInTheDocument()
    expect(screen.getByText('hsl(0 100% 50%)')).toBeInTheDocument()
    expect(screen.getByText('hwb(0 0% 0%)')).toBeInTheDocument()
  })

  it('switches workspace tabs to Contrast Checker', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/color-converter')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Color Converter' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Contrast Checker' }))
    expect(await screen.findByRole('heading', { name: 'Live Accessibility Preview' })).toBeVisible()
  })
})
