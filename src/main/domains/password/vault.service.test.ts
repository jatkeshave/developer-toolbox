import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD_CHANNELS } from '@shared/ipc/domains/password.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import { registerPasswordIpc } from './password.ipc'
import { PasswordBreachService } from './password.service'
import { encodePortableBackup, type Argon2Params } from './vault.crypto'
import { PasswordVaultService, type SafeStorageAdapter } from './vault.service'

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '/tmp/mock-userdata')
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => false),
    encryptString: vi.fn(),
    decryptString: vi.fn()
  }
}))

const FAST_ARGON2: Argon2Params = {
  t: 1,
  m: 64,
  p: 1,
  dkLen: 32
}

function createMockSafeStorage(available = true): SafeStorageAdapter {
  const key = 0x5a
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText: string) =>
      Buffer.from(Array.from(Buffer.from(plainText, 'utf8')).map((b) => b ^ key)),
    decryptString: (encrypted: Buffer) =>
      Buffer.from(Array.from(encrypted).map((b) => b ^ key)).toString('utf8')
  }
}

describe('PasswordVaultService', () => {
  let tempDir: string
  let storagePath: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'devtoolbox-vault-test-'))
    storagePath = join(tempDir, 'password-vault.enc.json')
  })

  afterEach(() => {
    vi.useRealTimers()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('supports passphrase setup, CRUD, atomic encrypted persistence, lock, and unlock', async () => {
    const service = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })

    expect(service.getStatus()).toEqual({
      initialized: false,
      unlocked: false,
      authMode: null,
      safeStorageAvailable: false,
      entryCount: 0,
      autoLockMs: 5 * 60_000
    })

    // Rejects short passphrase
    const shortRes = await service.setup({ authMode: 'passphrase', secret: 'short' })
    expect(shortRes.ok).toBe(false)

    // Setup succeeds
    const setupRes = await service.setup({
      authMode: 'passphrase',
      secret: 'MyMasterPassphrase!'
    })
    expect(setupRes.ok).toBe(true)
    expect(setupRes.status.initialized).toBe(true)
    expect(setupRes.status.unlocked).toBe(true)
    expect(setupRes.status.authMode).toBe('passphrase')

    // Re-setup rejected when vault exists
    const duplicateRes = await service.setup({
      authMode: 'passphrase',
      secret: 'AnotherLongPassphrase!'
    })
    expect(duplicateRes.ok).toBe(false)

    // Save entry
    const saveRes = await service.saveEntry({
      name: 'Banking',
      username: 'alice',
      password: 'SecretBankPassword99!',
      website: 'https://bank.example',
      tag: 'Banking',
      note: 'Checking'
    })
    expect(saveRes.ok).toBe(true)
    if (!saveRes.ok) throw new Error('expected ok')
    expect(saveRes.entries).toHaveLength(1)

    // Verify zero plaintext on disk
    const rawOnDisk = readFileSync(storagePath, 'utf8')
    expect(rawOnDisk).not.toContain('SecretBankPassword99!')
    expect(rawOnDisk).not.toContain('alice')
    expect(rawOnDisk).not.toContain('Banking')

    // Update entry
    const updateRes = await service.saveEntry({
      id: saveRes.entry.id,
      name: 'Primary Banking',
      username: 'alice@bank.example',
      password: 'UpdatedPassword100!',
      website: 'https://bank.example',
      tag: 'Banking',
      note: 'Updated'
    })
    expect(updateRes.ok).toBe(true)
    if (!updateRes.ok) throw new Error('expected ok')
    expect(updateRes.entry.name).toBe('Primary Banking')
    expect(updateRes.entry.createdAt).toBe(saveRes.entry.createdAt)

    // Validation & missing id checks
    expect((await service.saveEntry({ ...saveRes.entry, id: undefined, name: '   ' })).ok).toBe(
      false
    )
    expect((await service.saveEntry({ ...saveRes.entry, id: undefined, password: '' })).ok).toBe(
      false
    )
    expect((await service.saveEntry({ ...saveRes.entry, id: 'missing-id' })).ok).toBe(false)

    // Lock clears access
    const lockedStatus = service.lock()
    expect(lockedStatus.unlocked).toBe(false)
    expect(lockedStatus.entryCount).toBe(0)
    expect(service.list()).toEqual({ ok: false, error: 'Vault is locked.' })
    expect((await service.saveEntry({ ...saveRes.entry, id: undefined })).ok).toBe(false)
    expect((await service.deleteEntry(saveRes.entry.id)).ok).toBe(false)
    expect(service.exportBackup({ sixWordCode: 'a-b-c-d-e-f' }).ok).toBe(false)
    expect((await service.importBackup({ payload: 'x', sixWordCode: 'a-b-c-d-e-f' })).ok).toBe(
      false
    )

    // Unlock with wrong passphrase fails
    expect(service.unlock({ secret: 'WrongPassphrase!' }).ok).toBe(false)

    // Unlock with correct passphrase works
    const unlockRes = service.unlock({ secret: 'MyMasterPassphrase!' })
    expect(unlockRes.ok).toBe(true)
    const listRes = service.list()
    expect(listRes.ok).toBe(true)
    if (!listRes.ok) throw new Error('expected ok')
    expect(listRes.entries).toHaveLength(1)
    expect(listRes.entries[0].password).toBe('UpdatedPassword100!')

    // Delete entry
    expect((await service.deleteEntry('does-not-exist')).ok).toBe(false)
    const delRes = await service.deleteEntry(saveRes.entry.id)
    expect(delRes.ok).toBe(true)
    if (delRes.ok) {
      expect(delRes.entries).toHaveLength(0)
    }

    // Reset removes file and clears state
    const resetStatus = await service.reset()
    expect(resetStatus.initialized).toBe(false)
    expect(resetStatus.unlocked).toBe(false)

    // Reset when file already missing is safe
    const secondReset = await service.reset()
    expect(secondReset.initialized).toBe(false)
    service.dispose()
  })

  it('supports PIN + safeStorage pepper flow and rejects when safeStorage unavailable', async () => {
    const unavailable = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })
    expect((await unavailable.setup({ authMode: 'pin-safestorage', secret: '123456' })).ok).toBe(
      false
    )

    const adapter = createMockSafeStorage(true)
    const service = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: adapter,
      argon2Params: FAST_ARGON2
    })

    // Rejects invalid PIN format
    expect((await service.setup({ authMode: 'pin-safestorage', secret: '1234' })).ok).toBe(false)
    expect((await service.setup({ authMode: 'pin-safestorage', secret: '12ab56' })).ok).toBe(false)

    // Setup succeeds and stores encryptedPepper
    const setupRes = await service.setup({ authMode: 'pin-safestorage', secret: '654321' })
    expect(setupRes.ok).toBe(true)
    expect(setupRes.status.safeStorageAvailable).toBe(true)
    expect(setupRes.status.authMode).toBe('pin-safestorage')

    const onDisk = JSON.parse(readFileSync(storagePath, 'utf8')) as { encryptedPepper?: string }
    expect(typeof onDisk.encryptedPepper).toBe('string')

    service.lock()
    expect(service.unlock({ secret: '000000' }).ok).toBe(false)
    expect(service.unlock({ secret: '654321' }).ok).toBe(true)

    // Cannot unlock PIN vault if safeStorage becomes unavailable
    const lockedOut = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })
    expect(lockedOut.unlock({ secret: '654321' }).ok).toBe(false)
    service.dispose()
  })

  it('auto-locks after idle timeout and applies exponential backoff on repeated failures', async () => {
    vi.useFakeTimers()
    let nowMs = 1_000_000
    const service = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2,
      autoLockMs: 5 * 60_000,
      now: () => nowMs
    })

    await service.setup({ authMode: 'passphrase', secret: 'CorrectPass123!' })
    expect(service.getStatus().unlocked).toBe(true)

    // Activity at 4m resets timer
    vi.advanceTimersByTime(4 * 60_000)
    expect(service.list().ok).toBe(true)

    // Still unlocked 4m later
    vi.advanceTimersByTime(4 * 60_000)
    expect(service.getStatus().unlocked).toBe(true)

    // Auto-locks after remaining 1m idle
    vi.advanceTimersByTime(60_000)
    expect(service.getStatus().unlocked).toBe(false)

    // Backoff after 2 consecutive failures
    const fail1 = service.unlock({ secret: 'wrong-1' })
    expect(fail1.ok).toBe(false)
    if (!fail1.ok) expect(fail1.retryAfterMs).toBeUndefined()

    const fail2 = service.unlock({ secret: 'wrong-2' })
    expect(fail2.ok).toBe(false)
    if (!fail2.ok) expect(fail2.retryAfterMs).toBe(500)

    const blocked = service.unlock({ secret: 'CorrectPass123!' })
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) expect(blocked.retryAfterMs).toBeGreaterThan(0)

    nowMs += 500
    const unlocked = service.unlock({ secret: 'CorrectPass123!' })
    expect(unlocked.ok).toBe(true)
    service.dispose()
  })

  it('exports and imports encrypted 6-word backup and merges entries', async () => {
    const source = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })
    await source.setup({ authMode: 'passphrase', secret: 'SourceVaultPass!' })
    await source.saveEntry({
      name: 'GitLab',
      username: 'dev',
      password: 'GitLabPassword123!',
      website: 'https://gitlab.example',
      tag: 'Work',
      note: 'Token'
    })

    const code = 'abacus-acid-acorn-acre-act-adapt'
    const exported = source.exportBackup({ sixWordCode: code, profilesJson: '[{"id":"p1"}]' })
    expect(exported.ok).toBe(true)
    if (!exported.ok) throw new Error('expected ok')
    expect(exported.entryCount).toBe(1)

    // Import into a second vault
    const destPath = join(tempDir, 'dest-vault.enc.json')
    const dest = new PasswordVaultService({
      storagePath: destPath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })
    await dest.setup({ authMode: 'passphrase', secret: 'DestVaultPass!' })

    const wrongCode = await dest.importBackup({ payload: exported.payload, sixWordCode: 'wrong' })
    expect(wrongCode.ok).toBe(false)

    const imported = await dest.importBackup({ payload: exported.payload, sixWordCode: code })
    expect(imported.ok).toBe(true)
    if (!imported.ok) throw new Error('expected ok')
    expect(imported.importedCount).toBe(1)
    expect(imported.entries[0].name).toBe('GitLab')
    expect(imported.profilesJson).toBe('[{"id":"p1"}]')

    // Re-importing same payload is idempotent (0 newly imported)
    const reimported = await dest.importBackup({ payload: exported.payload, sixWordCode: code })
    expect(reimported.ok).toBe(true)
    if (reimported.ok) expect(reimported.importedCount).toBe(0)

    // Importing a newer version of an existing entry updates it
    const existing = imported.entries[0]
    const newerPayload = encodePortableBackup(
      {
        entries: [
          {
            ...existing,
            name: 'GitLab Updated',
            updatedAt: '2099-01-01T00:00:00.000Z'
          }
        ]
      },
      code,
      FAST_ARGON2
    )
    const updatedImport = await dest.importBackup({ payload: newerPayload, sixWordCode: code })
    expect(updatedImport.ok).toBe(true)
    if (updatedImport.ok) {
      expect(updatedImport.importedCount).toBe(1)
      expect(updatedImport.entries[0].name).toBe('GitLab Updated')
    }

    source.dispose()
    dest.dispose()
  })

  it('handles corrupted vault file gracefully on status and unlock', () => {
    writeFileSync(storagePath, '{"version":999}', 'utf8')
    const service = new PasswordVaultService({
      storagePath,
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })

    const status = service.getStatus()
    expect(status.initialized).toBe(true)
    expect(status.authMode).toBeNull()
    expect(service.unlock({ secret: 'anything' }).ok).toBe(false)
  })
})

describe('registerPasswordIpc', () => {
  it('registers all PASSWORD_CHANNELS handlers and disposes the vault service', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const disposers: Array<() => void | Promise<void>> = []

    const registrar: DomainIpcRegistrar = {
      handle(channel, handler) {
        handlers.set(channel, handler as (...args: unknown[]) => unknown)
      },
      on: vi.fn(),
      emit: vi.fn(),
      onDispose(cleanup) {
        disposers.push(cleanup)
      }
    }

    const tempDir = mkdtempSync(join(tmpdir(), 'devtoolbox-ipc-test-'))
    const vaultService = new PasswordVaultService({
      storagePath: join(tempDir, 'vault.enc.json'),
      safeStorageAdapter: createMockSafeStorage(false),
      argon2Params: FAST_ARGON2
    })
    const breachService = new PasswordBreachService({
      fetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response('AAAA:3\n', { status: 200 }))
    })

    try {
      registerPasswordIpc(registrar, breachService, vaultService)

      for (const channel of Object.values(PASSWORD_CHANNELS)) {
        expect(handlers.has(channel)).toBe(true)
      }

      const breachResult = await handlers.get(PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH)?.(
        {},
        '5BAA6'
      )
      expect(breachResult).toEqual({
        ok: true,
        prefix: '5BAA6',
        entries: { AAAA: 3 }
      })

      expect(handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS)?.({})).toMatchObject({
        initialized: false,
        unlocked: false
      })
      const setupRes = await handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_SETUP)?.(
        {},
        { authMode: 'passphrase', secret: 'IpcTestPassphrase!' }
      )
      expect(setupRes).toMatchObject({ ok: true })
      await handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_SAVE_ENTRY)?.(
        {},
        {
          name: 'Test',
          username: 'u',
          password: 'p',
          website: '',
          tag: '',
          note: ''
        }
      )
      expect(handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST)?.({})).toMatchObject({ ok: true })
      const expRes = handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_EXPORT_BACKUP)?.(
        {},
        { sixWordCode: 'one-two-three-four-five-six' }
      ) as { ok: boolean; payload?: string }
      expect(expRes.ok).toBe(true)
      expect(
        await handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_IMPORT_BACKUP)?.(
          {},
          { payload: expRes.payload ?? '', sixWordCode: 'one-two-three-four-five-six' }
        )
      ).toMatchObject({ ok: true })
      handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_LOCK)?.({})
      expect(
        handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_UNLOCK)?.(
          {},
          { secret: 'IpcTestPassphrase!' }
        )
      ).toMatchObject({ ok: true })
      await handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_DELETE_ENTRY)?.({}, 'missing')
      await handlers.get(PASSWORD_CHANNELS.PASSWORD_VAULT_RESET)?.({})

      expect(disposers).toHaveLength(1)
      await disposers[0]()
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
