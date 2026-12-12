import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './render-route'

describe('Text Codec screen', () => {
  it('renders Text Codec and encodes hello to aGVsbG8= in Base64', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/codec')

    expect(await screen.findByRole('heading', { level: 2, name: 'Text Codec' })).toBeInTheDocument()
    expect(screen.getByText('Plain Text (Encode)')).toBeInTheDocument()
    expect(screen.getByText('Encoded Output (Decode)')).toBeInTheDocument()
    expect(screen.getByText('Active method: Base64')).toBeInTheDocument()

    const plainTextarea = screen.getByPlaceholderText('Enter here to encode…')
    const encodedTextarea = screen.getByPlaceholderText('Enter here to decode…')

    expect(plainTextarea).toHaveValue('Hello World!')
    expect(encodedTextarea).toHaveValue('SGVsbG8gV29ybGQh')

    await user.clear(plainTextarea)
    await user.type(plainTextarea, 'hello')

    expect(encodedTextarea).toHaveValue('aGVsbG8=')
  })

  it('switches to All 29 Methods tab and displays batch outputs', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/codec')

    expect(await screen.findByRole('heading', { level: 2, name: 'Text Codec' })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /All 29 Methods/i }))

    const batchInput = await screen.findByPlaceholderText(
      'Enter plain text to encode with all 29 methods…'
    )
    expect(batchInput).toHaveValue('Hello')
    expect(screen.getByText('Showing 29 of 29 methods')).toBeInTheDocument()
    expect(screen.getByText('SGVsbG8=')).toBeInTheDocument()
  })
})
