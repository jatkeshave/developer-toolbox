import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './render-route'

describe('Home screen', () => {
  it('renders the tool catalog and navigates to a selected tool', async () => {
    const user = userEvent.setup()
    const { router } = renderRoute('/')

    expect(await screen.findByRole('heading', { level: 2, name: 'Home' })).toBeInTheDocument()
    const main = screen.getByRole('main')

    expect(
      within(main).getByText('All local developer utilities in one workspace.')
    ).toBeInTheDocument()
    expect(within(main).getByText('9 Tools Ready')).toBeInTheDocument()

    expect(within(main).getByRole('heading', { name: 'JSON Formatter' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Base64 Encoder' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Regex Debugger' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'JWT Decoder' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Password Generator' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Hash Generator' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Color Converter' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Date & Time' })).toBeInTheDocument()
    expect(within(main).getByRole('heading', { name: 'Text Codec' })).toBeInTheDocument()

    await user.click(within(main).getByRole('link', { name: /Text Codec/i }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Text Codec' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/tools/codec')
  })
})
