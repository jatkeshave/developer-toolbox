import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './render-route'

describe('renderRoute', () => {
  it('renders the home route at /', async () => {
    renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
  })
})
