import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD_CHANNELS, type VaultEntry, type VaultStatus } from '@shared/ipc'
import {
  computeSha1HexUpper,
  splitSha1KAnonymity
} from '@renderer/features/password/breach-checker'
import { PROFILE_STORAGE_KEY } from '@renderer/features/password/profiles'
import { renderRoute } from './render-route'

function createMockVault(
  initial?: Partial<VaultStatus>,
  initialEntries: VaultEntry[] = []
): { invoke: ReturnType<typeof vi.fn<(channel: string, ...args: unknown[]) => Promise<unknown>>> } {
  let status: VaultStatus = {
    initialized: false,
    unlocked: false,
    authMode: null,
    safeStorageAvailable: true,
    entryCount: initialEntries.length,
    autoLockMs: 5 * 60_000,
    ...initial
  }
  let entries: VaultEntry[] = [...initialEntries]
  let savedSecret = 'correct-horse-battery'

  const invoke = vi.fn<(channel: string, ...args: unknown[]) => Promise<unknown>>(
    async (channel: string, ...args: unknown[]) => {
      switch (channel) {
        case PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH: {
          const prefix = String(args[0] ?? '')
          return { ok: true, prefix, entries: {} }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS:
          return { ...status }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_SETUP: {
          const req = args[0] as { authMode: VaultStatus['authMode']; secret: string }
          savedSecret = req.secret
          status = { ...status, initialized: true, unlocked: true, authMode: req.authMode }
          return { ok: true, status: { ...status } }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_UNLOCK: {
          const req = args[0] as { secret: string }
          if (req.secret !== savedSecret) {
            return { ok: false, error: 'Invalid passphrase or PIN', status: { ...status } }
          }
          status = { ...status, unlocked: true }
          return { ok: true, status: { ...status } }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_LOCK: {
          status = { ...status, unlocked: false }
          return { ...status }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_LIST: {
          if (!status.unlocked) return { ok: false, error: 'Vault is locked' }
          return { ok: true, entries: [...entries] }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_SAVE_ENTRY: {
          if (!status.unlocked) return { ok: false, error: 'Vault is locked' }
          const input = args[0] as Omit<VaultEntry, 'id' | 'createdAt' | 'updatedAt'> & {
            id?: string
          }
          const now = new Date().toISOString()
          const entry: VaultEntry = {
            id: input.id ?? `entry-${entries.length + 1}`,
            name: input.name,
            username: input.username,
            password: input.password,
            website: input.website,
            tag: input.tag,
            note: input.note,
            createdAt: now,
            updatedAt: now
          }
          const existingIdx = entries.findIndex((e) => e.id === entry.id)
          if (existingIdx >= 0) {
            entries[existingIdx] = entry
          } else {
            entries = [...entries, entry]
          }
          status = { ...status, entryCount: entries.length }
          return { ok: true, entry, entries: [...entries] }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_DELETE_ENTRY: {
          const id = String(args[0])
          entries = entries.filter((e) => e.id !== id)
          status = { ...status, entryCount: entries.length }
          return { ok: true, entries: [...entries] }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_EXPORT_BACKUP: {
          return {
            ok: true,
            payload: 'DEVTOOLBOX-VAULT-V1::MOCKPAYLOAD',
            entryCount: entries.length
          }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_IMPORT_BACKUP: {
          const imported: VaultEntry = {
            id: 'imported-1',
            name: 'Imported Entry',
            username: 'ops@acme.test',
            password: 'restored-secret-value',
            website: 'https://acme.test',
            tag: 'Work',
            note: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
          entries = [...entries, imported]
          status = { ...status, entryCount: entries.length }
          return { ok: true, entries: [...entries], importedCount: 1 }
        }
        case PASSWORD_CHANNELS.PASSWORD_VAULT_RESET: {
          status = {
            ...status,
            initialized: false,
            unlocked: false,
            authMode: null,
            entryCount: 0
          }
          entries = []
          return { ...status }
        }
        default:
          throw new Error(`Unexpected IPC channel: ${channel}`)
      }
    }
  )

  return { invoke }
}

describe('Password Generator & Strength Analyzer route', () => {
  let clipboardContent = ''
  let writeTextMock: ReturnType<typeof vi.fn>
  let readTextMock: ReturnType<typeof vi.fn>
  let mockVault: ReturnType<typeof createMockVault>

  beforeEach(() => {
    window.localStorage.clear()
    clipboardContent = ''
    writeTextMock = vi.fn(async (text: string) => {
      clipboardContent = text
    })
    readTextMock = vi.fn(async () => clipboardContent)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
        readText: readTextMock
      }
    })
    mockVault = createMockVault()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { invoke: mockVault.invoke }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('generates random passwords, enforces last-class guard, toggles special chars, and switches sub-modes', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/password-generator')

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Password Generator & Strength Analyzer'
      })
    ).toBeInTheDocument()
    expect(screen.getByText('Offline-First · Local Evaluation')).toBeInTheDocument()

    const secretEl = screen.getByTestId('generated-secret-output')
    expect(secretEl.textContent?.length).toBe(14)

    // Length quick preset
    await user.click(screen.getByRole('button', { name: '32' }))
    expect(secretEl.textContent?.length).toBe(32)

    // Uncheck 3 of 4 classes; last remaining class checkbox must be disabled
    await user.click(screen.getByRole('checkbox', { name: 'Uppercase' }))
    await user.click(screen.getByRole('checkbox', { name: 'Digits' }))
    await user.click(screen.getByRole('checkbox', { name: 'Special Characters' }))
    const lowerChk = screen.getByRole('checkbox', { name: 'Lowercase' })
    expect(lowerChk).toHaveAttribute('aria-disabled', 'true')

    // Re-enable Special Characters and toggle a specific symbol
    await user.click(screen.getByRole('checkbox', { name: 'Special Characters' }))
    await user.click(screen.getByText(/Individual Special Characters/i))
    const quoteBtn = screen.getByRole('button', { name: 'Special character "' })
    expect(quoteBtn).toHaveAttribute('aria-pressed', 'false')
    await user.click(quoteBtn)
    expect(quoteBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('26 / 32 enabled').length).toBeGreaterThanOrEqual(1)

    // Switch to Pronounceable sub-mode
    await user.click(screen.getByRole('tab', { name: 'Pronounceable' }))
    expect(screen.getByText(/12 chars · Syllables/i)).toBeInTheDocument()
    expect(secretEl.textContent?.length).toBe(12)

    // Switch to Generate Passphrase primary tab (EFF English wordlist, no multi-language select)
    await user.click(screen.getByRole('tab', { name: 'Generate Passphrase' }))
    expect(screen.getByText('EFF English (7,776 words)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Word list language')).not.toBeInTheDocument()
    expect(secretEl.textContent?.split('-').length).toBe(6)
  })

  it('supports Batch (500) generation, progress, cancel, and custom profiles CRUD', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/password-generator')
    await screen.findByRole('heading', { level: 2, name: 'Password Generator & Strength Analyzer' })

    // Save custom profile
    await user.click(screen.getByRole('button', { name: '32' }))
    await user.click(screen.getByRole('button', { name: /Save Profile/i }))
    const profileInput = screen.getByLabelText('New profile name')
    await user.type(profileInput, 'Deploy Token{Enter}')
    expect(screen.getByRole('button', { name: 'Deploy Token' })).toBeInTheDocument()
    expect(window.localStorage.getItem(PROFILE_STORAGE_KEY)).toContain('Deploy Token')

    // Apply default then custom profile
    await user.click(screen.getByRole('button', { name: 'Default (14 chars)' }))
    expect(screen.getByTestId('generated-secret-output').textContent?.length).toBe(14)
    await user.click(screen.getByRole('button', { name: 'Deploy Token' }))
    expect(screen.getByTestId('generated-secret-output').textContent?.length).toBe(32)

    // Delete custom profile
    await user.click(screen.getByRole('button', { name: 'Delete profile Deploy Token' }))
    expect(screen.queryByRole('button', { name: 'Deploy Token' })).not.toBeInTheDocument()

    // Start Batch (500) and cancel
    await user.click(screen.getByRole('button', { name: /Batch \(500\)/i }))
    expect(screen.getByText(/Generating \d+ \/ 500 secrets/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText(/Generated \d+ \/ 500 secrets/i)).toBeInTheDocument()
  })

  it('opens Enlarge (Blocks of 4) and real QR Code dialogs', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/password-generator')
    await screen.findByRole('heading', { level: 2, name: 'Password Generator & Strength Analyzer' })

    await user.click(screen.getByRole('button', { name: /Enlarge/i }))
    expect(await screen.findByText('Enlarge Secret (Blocks of 4)')).toBeInTheDocument()
    expect(screen.getByTestId('enlarge-blocks-well')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Show QR Code' }))
    expect(await screen.findByText('QR Code Transfer')).toBeInTheDocument()
    const qrImg = await screen.findByAltText('QR code for generated secret')
    expect(qrImg.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
  })

  it('auto-clears clipboard after timeout when unchanged and preserves when changed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
        readText: readTextMock
      }
    })
    renderRoute('/tools/password-generator')
    await screen.findByRole('heading', { level: 2, name: 'Password Generator & Strength Analyzer' })

    const secret = screen.getByTestId('generated-secret-output').textContent ?? ''
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => {
      expect(clipboardContent).toBe(secret)
    })
    expect(await screen.findByText(/Copied · Auto-clears in 28s/i)).toBeInTheDocument()

    // Case 1: unchanged clipboard gets cleared at 28s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(28_000)
    })
    await waitFor(() => {
      expect(clipboardContent).toBe('')
    })
    expect(screen.getByText('Clipboard cleared')).toBeInTheDocument()

    // Case 2: changed clipboard is preserved
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => {
      expect(clipboardContent).toBe(secret)
    })
    clipboardContent = 'something-else-the-user-copied'
    await act(async () => {
      await vi.advanceTimersByTimeAsync(28_000)
    })
    expect(clipboardContent).toBe('something-else-the-user-copied')
  })

  it('supports Analyze handoff, >256 truncation badge, context tokens, and live HIBP states', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const compromisedSecret = 'Correct-Horse-Battery-Staple-99!'
    const sha1 = await computeSha1HexUpper(compromisedSecret)
    const { prefix, suffix } = splitSha1KAnonymity(sha1)

    let mode: 'compromised' | 'clear' | 'offline' = 'compromised'
    mockVault.invoke.mockImplementation(async (channel: string, ...args: unknown[]) => {
      if (channel === PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH) {
        const reqPrefix = String(args[0])
        if (mode === 'offline') {
          return { ok: false, prefix: reqPrefix, offline: true, error: 'No network connection' }
        }
        if (mode === 'compromised' && reqPrefix === prefix) {
          return { ok: true, prefix: reqPrefix, entries: { [suffix]: 4210 } }
        }
        return { ok: true, prefix: reqPrefix, entries: {} }
      }
      return {
        initialized: false,
        unlocked: false,
        authMode: null,
        safeStorageAvailable: true,
        entryCount: 0,
        autoLockMs: 300_000
      }
    })

    renderRoute('/tools/password-generator')
    await screen.findByRole('heading', { level: 2, name: 'Password Generator & Strength Analyzer' })

    // Handoff via Analyze button
    await user.click(screen.getByRole('button', { name: /Analyze/i }))
    const input = await screen.findByLabelText('Candidate password')
    expect((input as HTMLInputElement).value.length).toBe(14)

    // Test compromised verdict override on a strong-looking password
    fireEvent.change(input, { target: { value: compromisedSecret } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => {
      expect(screen.getByTestId('strength-verdict-badge').textContent).toContain('Compromised')
    })
    expect(screen.getByRole('alert').textContent).toContain('4,210')

    // Regression #1: switching away from a compromised password clears Compromised immediately before 350ms
    fireEvent.change(input, { target: { value: 'FreshTempPassword!42' } })
    expect(screen.getByTestId('strength-verdict-badge').textContent).not.toContain('Compromised')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // Return to compromised password and verify Pause + manual Recheck (#2)
    fireEvent.change(input, { target: { value: compromisedSecret } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => {
      expect(screen.getByTestId('strength-verdict-badge').textContent).toContain('Compromised')
    })

    // Pause clears displayed live verdict and shows paused state
    await user.click(screen.getByRole('button', { name: /Pause Live Check/i }))
    expect(screen.getByText(/Live HIBP Check is paused/i)).toBeInTheDocument()

    // Regression #2: manual Recheck while paused still executes and displays result
    await user.click(screen.getByRole('button', { name: 'Recheck' }))
    await waitFor(() => {
      expect(screen.getByTestId('strength-verdict-badge').textContent).toContain('Compromised')
    })
    expect(screen.getByRole('alert').textContent).toContain('4,210')

    // Resume with clear response on a fresh value
    mode = 'clear'
    await user.click(screen.getByRole('button', { name: /Resume Live Check/i }))
    fireEvent.change(input, { target: { value: 'Z!8mQ#2pL@9vK$5nR' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => {
      expect(screen.getByText(/Not found in breached credential corpus/i)).toBeInTheDocument()
    })

    // Offline degradation
    mode = 'offline'
    fireEvent.change(input, { target: { value: 'OfflineTestPass!9922' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    await waitFor(() => {
      expect(screen.getByText(/Offline — breach lookup skipped/i)).toBeInTheDocument()
    })

    // >256 code-point paste truncation badge
    fireEvent.change(input, { target: { value: 'a'.repeat(300) } })
    expect(screen.getByText('First 256 code points analyzed')).toBeInTheDocument()
    expect(screen.getByText(/300 code points · first 256 analyzed/i)).toBeInTheDocument()

    // Personal context tokens
    await user.click(screen.getByText(/Personal Context Tokens/i))
    const tokenInput = screen.getByLabelText('New personal context token')
    await user.type(tokenInput, 'alex.dev@acme-corp.io{Enter}')
    expect(screen.getByText('alex.dev@acme-corp.io')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove alex.dev@acme-corp.io' }))
    expect(screen.queryByText('alex.dev@acme-corp.io')).not.toBeInTheDocument()
  })

  it('handles encrypted Vault setup, add, reveal, lock, unlock, backup, and delete flows', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/password-generator?mode=vault')

    expect(await screen.findByText('Create Encrypted Password List')).toBeInTheDocument()

    // Set up with Master Passphrase
    await user.type(
      screen.getByLabelText('Master Passphrase (min 8 chars)'),
      'correct-horse-battery'
    )
    await user.type(screen.getByLabelText('Confirm Passphrase'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Create Encrypted Vault' }))

    expect(await screen.findByText('Protected Password List')).toBeInTheDocument()

    // Add entry
    await user.click(screen.getAllByRole('button', { name: 'Add Entry' })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Entry Name *'), 'Primary Bank')
    await user.type(within(dialog).getByLabelText('Username / Email'), 'alex@bank.test')
    await user.type(within(dialog).getByLabelText('Password *'), 'SuperSecret!1234')
    await user.click(within(dialog).getByRole('button', { name: 'Save Entry' }))

    expect(await screen.findByText('Primary Bank')).toBeInTheDocument()
    expect(screen.getByTestId('vault-password-entry-1').textContent).toBe('••••••••••••')

    // Reveal and hide
    await user.click(screen.getByRole('button', { name: 'Reveal password for Primary Bank' }))
    expect(screen.getByTestId('vault-password-entry-1').textContent).toBe('SuperSecret!1234')
    await user.click(screen.getByRole('button', { name: 'Hide password for Primary Bank' }))
    expect(screen.getByTestId('vault-password-entry-1').textContent).toBe('••••••••••••')

    // Encrypted Backup modal (Export & Restore)
    await user.click(screen.getByRole('button', { name: /Encrypted Backup/i }))
    const backupDialog = await screen.findByRole('dialog')
    await user.click(
      within(backupDialog).getByRole('button', { name: 'Generate Encrypted Backup' })
    )
    expect(
      await within(backupDialog).findByDisplayValue('DEVTOOLBOX-VAULT-V1::MOCKPAYLOAD')
    ).toBeInTheDocument()
    await user.click(within(backupDialog).getByRole('tab', { name: 'Restore Backup' }))
    await user.type(
      within(backupDialog).getByLabelText('Encrypted Backup Payload'),
      'DEVTOOLBOX-VAULT-V1::MOCKPAYLOAD'
    )
    await user.type(
      within(backupDialog).getByLabelText('6-Word Recovery Code'),
      'alpha-bravo-charlie-delta-echo-foxtrot'
    )
    await user.click(
      within(backupDialog).getByRole('button', { name: /Decrypt & Import Entries/i })
    )
    expect(await within(backupDialog).findByText(/Restored 1 entry/i)).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Lock and unlock with wrong then right passphrase
    await user.click(screen.getByRole('button', { name: /Lock List/i }))
    expect(await screen.findByText('Password List Locked')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Master Passphrase'), 'wrong-passphrase')
    await user.click(screen.getByRole('button', { name: 'Unlock Vault' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid passphrase or PIN')

    const unlockInput = screen.getByLabelText('Master Passphrase')
    await user.clear(unlockInput)
    await user.type(unlockInput, 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Unlock Vault' }))
    expect(await screen.findByText('Primary Bank')).toBeInTheDocument()

    // Delete entry
    await user.click(screen.getByRole('button', { name: 'Delete Primary Bank' }))
    await waitFor(() => {
      expect(screen.queryByText('Primary Bank')).not.toBeInTheDocument()
    })
  })
})
