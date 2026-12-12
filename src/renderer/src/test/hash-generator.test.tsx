import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_HASH_OPTIONS } from '@renderer/features/hash/algorithms'
import { clearHashCache, setHashSessionSnapshot } from '@renderer/features/hash/hash-cache'
import type { RunHashRequest, RunHashResult } from '@renderer/features/hash/hash-client'
import type { HashDigestEntry } from '@renderer/features/hash/types'
import { renderRoute } from './render-route'

const SHA256_HELLO_WORLD = '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069'
const SHA256_HELLO = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'

vi.mock('@renderer/features/hash/hash-client', () => ({
  terminateHashWorker: vi.fn(),
  runHashCalculation: vi.fn((req: RunHashRequest) => {
    const text = req.source.kind === 'text' ? req.source.text : ''
    const digests: Record<string, HashDigestEntry> = {}
    for (const id of req.algorithmIds) {
      let hex = `${id}-digest-${text}`
      if (id === 'sha256') {
        if (text === 'hello') hex = SHA256_HELLO
        else if (text === 'Hello World!') hex = SHA256_HELLO_WORLD
      }
      digests[id] = {
        algorithmId: id,
        hex,
        hmacApplied: Boolean(req.options?.hmacEnabled)
      }
    }
    const result: RunHashResult = {
      digests,
      durationMs: 1.5,
      fromCache: false
    }
    return {
      requestId: 1,
      promise: Promise.resolve(result),
      cancel: vi.fn()
    }
  })
}))

describe('Hash Generator screen', () => {
  beforeEach(() => {
    clearHashCache()
    setHashSessionSnapshot({
      activeTab: 'single',
      selectedAlgorithmId: 'sha256',
      plainText: 'Hello World!',
      inputEncoding: 'utf8',
      loadedFile: null,
      outputFormat: 'hex-lower',
      options: { ...DEFAULT_HASH_OPTIONS },
      verifyInput: '',
      batchCategory: 'all',
      batchQuery: ''
    })
  })

  it('renders Hash Generator, hashes input via mocked client, and verifies digest match', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/hash-generator')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Hash Generator' })
    ).toBeInTheDocument()
    expect(screen.getByText('Text Input')).toBeInTheDocument()
    expect(screen.getByText('Active algorithm: SHA-256')).toBeInTheDocument()

    const digestOutput = screen.getByLabelText('Digest Output')
    await waitFor(() => {
      expect(digestOutput).toHaveValue(SHA256_HELLO_WORLD)
    })

    const textInput = screen.getByPlaceholderText('Enter text to hash, or drop a file here…')
    await user.clear(textInput)
    await user.type(textInput, 'hello')

    await waitFor(() => {
      expect(digestOutput).toHaveValue(SHA256_HELLO)
    })

    const verifyInput = screen.getByLabelText('Verify digest')
    await user.type(verifyInput, SHA256_HELLO)
    expect(screen.getByText('Match')).toBeInTheDocument()
  })

  it('switches to All 54 Algorithms tab and renders algorithm cards', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/hash-generator')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Hash Generator' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /All 54 Algorithms/i }))

    expect(await screen.findByText('Showing 54 of 54 algorithms')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('Enter text to hash with all 54 algorithms, or drop a file here…')
    ).toHaveValue('Hello World!')
  })
})
