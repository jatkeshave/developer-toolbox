import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { computeReplacePreview, executeRegex } from '@renderer/features/regex/engine'
import { renderRoute } from './render-route'

vi.mock('@renderer/features/regex/pcre2-client', () => ({
  terminatePcre2Worker: vi.fn(),
  executePcre2Async: vi.fn(async (opts: { pattern: string; flags: string; input: string }) => ({
    ...executeRegex({
      pattern: opts.pattern,
      flags: opts.flags,
      input: opts.input,
      engine: 'pcre2'
    }),
    engineUsed: 'pcre2-wasm' as const
  })),
  replacePcre2Async: vi.fn(
    async (opts: { pattern: string; flags: string; input: string; replacement: string }) =>
      computeReplacePreview({
        pattern: opts.pattern,
        flags: opts.flags,
        input: opts.input,
        replacement: opts.replacement,
        engine: 'pcre2'
      })
  )
}))

describe('Regex Tester screen', () => {
  it('renders Regex Debugger, switches presets, and inspects matches and tabs', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/regex-tester')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Regex Debugger' })
    ).toBeInTheDocument()
    expect(screen.getByText('Visual Stage')).toBeInTheDocument()
    expect(screen.getByText('Matches & Captures')).toBeInTheDocument()
    expect(screen.getByText(/https:\/\/api\.devtoolbox\.io\/v2\/regex\/debug/)).toBeInTheDocument()

    const presetsGroup = screen.getByRole('group', { name: 'Pattern presets' })
    await user.click(within(presetsGroup).getByRole('button', { name: 'Email' }))

    expect(await screen.findByText('alex.rivera@devtoolbox.io')).toBeInTheDocument()
    expect(screen.getByText('security-alerts@regexstudio.org')).toBeInTheDocument()
    expect(screen.getByText('3 matches · UTF-16 ranges')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Replace' }))
    const replaceInput = await screen.findByLabelText('Replacement Template')
    expect(replaceInput).toHaveValue('$<user> [at] $<host>')
    expect(screen.getByText('alex.rivera [at] devtoolbox.io')).toBeInTheDocument()

    const engineGroup = screen.getByRole('group', { name: 'Regex engine' })
    await user.click(within(engineGroup).getByRole('button', { name: 'PCRE2' }))
    await waitFor(() => {
      expect(screen.getByText('PCRE2 WASM')).toBeInTheDocument()
    })
  })
})
