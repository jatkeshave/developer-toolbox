import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app, safeStorage } from 'electron'
import type {
  VaultActionResult,
  VaultAuthMode,
  VaultBackupExportRequest,
  VaultBackupExportResult,
  VaultBackupImportRequest,
  VaultBackupImportResult,
  VaultEntry,
  VaultEntryInput,
  VaultListResult,
  VaultSaveResult,
  VaultSetupRequest,
  VaultStatus,
  VaultUnlockRequest
} from '@shared/ipc/domains/password.ipc'
import {
  DEFAULT_ARGON2_PARAMS,
  SALT_BYTE_LENGTH,
  decodePortableBackup,
  decryptWithDerivedKey,
  deriveVaultKey,
  encodePortableBackup,
  encryptWithDerivedKey,
  isEncryptedVaultEnvelope,
  isVaultEntry,
  zeroBuffer,
  type Argon2Params,
  type EncryptedVaultEnvelope
} from './vault.crypto'

export const DEFAULT_VAULT_AUTO_LOCK_MS = 5 * 60_000
const MIN_PASSPHRASE_LENGTH = 8
const PIN_RE = /^\d{5,8}$/
const PEPPER_BYTE_LENGTH = 32
const MAX_BACKOFF_MS = 30_000
const BASE_BACKOFF_MS = 500
const BACKOFF_START_ATTEMPT = 2

export interface SafeStorageAdapter {
  isEncryptionAvailable(): boolean
  encryptString(plainText: string): Buffer
  decryptString(encrypted: Buffer): string
}

export interface PasswordVaultServiceOptions {
  storagePath?: string
  safeStorageAdapter?: SafeStorageAdapter
  argon2Params?: Argon2Params
  autoLockMs?: number
  now?: () => number
}

interface StoredVaultFile {
  version: 1
  authMode: VaultAuthMode
  encryptedPepper?: string
  envelope: EncryptedVaultEnvelope
}

interface DecryptedVaultContent {
  entries: VaultEntry[]
}

function isStoredVaultFile(value: unknown): value is StoredVaultFile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (record.version !== 1) return false
  if (record.authMode !== 'passphrase' && record.authMode !== 'pin-safestorage') return false
  if (record.authMode === 'pin-safestorage' && typeof record.encryptedPepper !== 'string') {
    return false
  }
  return isEncryptedVaultEnvelope(record.envelope)
}

function buildKeyMaterial(secret: string, pepper: Uint8Array | null): Uint8Array {
  const secretBytes = Buffer.from(secret, 'utf8')
  if (!pepper) {
    return new Uint8Array(secretBytes)
  }

  const combined = new Uint8Array(secretBytes.byteLength + pepper.byteLength)
  combined.set(secretBytes, 0)
  combined.set(pepper, secretBytes.byteLength)
  zeroBuffer(secretBytes)
  return combined
}

function cloneEntries(entries: readonly VaultEntry[]): VaultEntry[] {
  return entries.map((entry) => ({ ...entry }))
}

function validateEntryInput(input: VaultEntryInput): string | null {
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return 'Entry name is required.'
  }
  if (typeof input.password !== 'string' || input.password.length === 0) {
    return 'Password is required.'
  }
  if (
    typeof input.username !== 'string' ||
    typeof input.website !== 'string' ||
    typeof input.tag !== 'string' ||
    typeof input.note !== 'string'
  ) {
    return 'Entry fields must be strings.'
  }
  return null
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  )
}

export class PasswordVaultService {
  private readonly storagePath: string
  private readonly safeStorageAdapter: SafeStorageAdapter
  private readonly argon2Params: Argon2Params
  private readonly autoLockMs: number
  private readonly now: () => number

  private unlocked = false
  private authMode: VaultAuthMode | null = null
  private encryptedPepper: string | undefined
  private activeKey: Uint8Array | null = null
  private activeSalt: Uint8Array | null = null
  private activeKdfParams: Argon2Params | null = null
  private entries: VaultEntry[] = []
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private failedAttempts = 0
  private lockedUntilMs = 0

  constructor(options: PasswordVaultServiceOptions = {}) {
    this.storagePath =
      options.storagePath ?? join(app.getPath('userData'), 'password-vault.enc.json')
    this.safeStorageAdapter = options.safeStorageAdapter ?? safeStorage
    this.argon2Params = options.argon2Params ? { ...options.argon2Params } : DEFAULT_ARGON2_PARAMS
    this.autoLockMs = options.autoLockMs ?? DEFAULT_VAULT_AUTO_LOCK_MS
    this.now = options.now ?? (() => Date.now())
  }

  private isSafeStorageAvailable(): boolean {
    try {
      return this.safeStorageAdapter.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  private readStoredVault(): StoredVaultFile | null {
    if (!existsSync(this.storagePath)) {
      return null
    }
    const raw = readFileSync(this.storagePath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredVaultFile(parsed)) {
      throw new Error('Stored vault file is invalid or corrupted.')
    }
    return parsed
  }

  private async writeStoredVault(stored: StoredVaultFile): Promise<void> {
    const dir = dirname(this.storagePath)
    await mkdir(dir, { recursive: true })
    const tmpPath = `${this.storagePath}.tmp`
    await writeFile(tmpPath, JSON.stringify(stored), { encoding: 'utf8', mode: 0o600 })
    await rename(tmpPath, this.storagePath)
  }

  private resetIdleTimer(): void {
    this.clearIdleTimer()
    if (!this.unlocked || this.autoLockMs <= 0) return

    this.idleTimer = setTimeout(() => {
      this.lock()
    }, this.autoLockMs)
    this.idleTimer.unref?.()
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private async persistCurrentEntries(): Promise<void> {
    if (!this.unlocked || !this.activeKey || !this.activeSalt || !this.activeKdfParams) {
      throw new Error('Vault is locked.')
    }
    if (!this.authMode) {
      throw new Error('Vault auth mode is missing.')
    }

    const content: DecryptedVaultContent = { entries: this.entries }
    const envelope = encryptWithDerivedKey(
      JSON.stringify(content),
      this.activeKey,
      this.activeSalt,
      this.activeKdfParams
    )
    const stored: StoredVaultFile = {
      version: 1,
      authMode: this.authMode,
      ...(this.encryptedPepper ? { encryptedPepper: this.encryptedPepper } : {}),
      envelope
    }
    await this.writeStoredVault(stored)
  }

  getStatus(): VaultStatus {
    let initialized = this.unlocked
    let authMode: VaultAuthMode | null = this.authMode

    if (!initialized) {
      try {
        const stored = this.readStoredVault()
        if (stored) {
          initialized = true
          authMode = stored.authMode
        } else {
          initialized = false
          authMode = null
        }
      } catch {
        initialized = existsSync(this.storagePath)
        authMode = null
      }
    }

    return {
      initialized,
      unlocked: this.unlocked,
      authMode,
      safeStorageAvailable: this.isSafeStorageAvailable(),
      entryCount: this.unlocked ? this.entries.length : 0,
      autoLockMs: this.autoLockMs
    }
  }

  async setup(request: VaultSetupRequest): Promise<VaultActionResult> {
    const existing = existsSync(this.storagePath)
    if (existing) {
      return {
        ok: false,
        error: 'Vault is already initialized. Reset it before creating a new one.',
        status: this.getStatus()
      }
    }

    if (typeof request.secret !== 'string') {
      return {
        ok: false,
        error: 'Secret must be a string.',
        status: this.getStatus()
      }
    }

    const nfcSecret = request.secret.normalize('NFC')
    let pepper: Uint8Array | null = null
    let encryptedPepper: string | undefined

    if (request.authMode === 'passphrase') {
      if (nfcSecret.length < MIN_PASSPHRASE_LENGTH) {
        return {
          ok: false,
          error: `Master passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`,
          status: this.getStatus()
        }
      }
    } else if (request.authMode === 'pin-safestorage') {
      if (!this.isSafeStorageAvailable()) {
        return {
          ok: false,
          error: 'OS keyring encryption (safeStorage) is not available on this system.',
          status: this.getStatus()
        }
      }
      if (!PIN_RE.test(nfcSecret)) {
        return {
          ok: false,
          error: 'PIN must be 5 to 8 numeric digits.',
          status: this.getStatus()
        }
      }
      pepper = new Uint8Array(randomBytes(PEPPER_BYTE_LENGTH))
      const encryptedBuf = this.safeStorageAdapter.encryptString(
        Buffer.from(pepper).toString('base64')
      )
      encryptedPepper = encryptedBuf.toString('base64')
    } else {
      return {
        ok: false,
        error: 'Unsupported vault authentication mode.',
        status: this.getStatus()
      }
    }

    let keyMaterial: Uint8Array | null = null
    let derivedKey: Uint8Array | null = null
    const salt = new Uint8Array(randomBytes(SALT_BYTE_LENGTH))

    try {
      keyMaterial = buildKeyMaterial(nfcSecret, pepper)
      derivedKey = deriveVaultKey(keyMaterial, salt, this.argon2Params)

      const content: DecryptedVaultContent = { entries: [] }
      const envelope = encryptWithDerivedKey(
        JSON.stringify(content),
        derivedKey,
        salt,
        this.argon2Params
      )
      const stored: StoredVaultFile = {
        version: 1,
        authMode: request.authMode,
        ...(encryptedPepper ? { encryptedPepper } : {}),
        envelope
      }
      await this.writeStoredVault(stored)

      this.lock()
      this.unlocked = true
      this.authMode = request.authMode
      this.encryptedPepper = encryptedPepper
      this.activeKey = derivedKey
      derivedKey = null
      this.activeSalt = salt
      this.activeKdfParams = { ...this.argon2Params }
      this.entries = []
      this.failedAttempts = 0
      this.lockedUntilMs = 0
      this.resetIdleTimer()

      return { ok: true, status: this.getStatus() }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to initialize vault.'
      return { ok: false, error: message, status: this.getStatus() }
    } finally {
      zeroBuffer(pepper)
      zeroBuffer(keyMaterial)
      zeroBuffer(derivedKey)
    }
  }

  unlock(request: VaultUnlockRequest): VaultActionResult {
    const currentNow = this.now()
    if (currentNow < this.lockedUntilMs) {
      const retryAfterMs = this.lockedUntilMs - currentNow
      return {
        ok: false,
        error: 'Too many failed unlock attempts. Please wait before trying again.',
        status: this.getStatus(),
        retryAfterMs
      }
    }

    let stored: StoredVaultFile | null
    try {
      stored = this.readStoredVault()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to read vault file.'
      return { ok: false, error: message, status: this.getStatus() }
    }

    if (!stored) {
      return {
        ok: false,
        error: 'Vault is not initialized yet.',
        status: this.getStatus()
      }
    }

    if (typeof request.secret !== 'string' || request.secret.length === 0) {
      return {
        ok: false,
        error: 'Credential is required to unlock the vault.',
        status: this.getStatus()
      }
    }

    const nfcSecret = request.secret.normalize('NFC')
    let pepper: Uint8Array | null = null
    let keyMaterial: Uint8Array | null = null
    let derivedKey: Uint8Array | null = null

    try {
      if (stored.authMode === 'pin-safestorage') {
        if (!this.isSafeStorageAvailable()) {
          return {
            ok: false,
            error: 'OS keyring encryption (safeStorage) is unavailable to unlock PIN vault.',
            status: this.getStatus()
          }
        }
        if (!stored.encryptedPepper) {
          return {
            ok: false,
            error: 'Vault keyring pepper is missing.',
            status: this.getStatus()
          }
        }
        const pepperBase64 = this.safeStorageAdapter.decryptString(
          Buffer.from(stored.encryptedPepper, 'base64')
        )
        pepper = new Uint8Array(Buffer.from(pepperBase64, 'base64'))
      }

      const salt = new Uint8Array(Buffer.from(stored.envelope.salt, 'base64'))
      keyMaterial = buildKeyMaterial(nfcSecret, pepper)
      derivedKey = deriveVaultKey(keyMaterial, salt, stored.envelope.kdfParams)
      const plaintext = decryptWithDerivedKey(stored.envelope, derivedKey)
      const parsed: unknown = JSON.parse(plaintext)

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !Array.isArray((parsed as DecryptedVaultContent).entries) ||
        !(parsed as DecryptedVaultContent).entries.every(isVaultEntry)
      ) {
        return {
          ok: false,
          error: 'Decrypted vault payload is corrupted.',
          status: this.getStatus()
        }
      }

      this.lock()
      this.unlocked = true
      this.authMode = stored.authMode
      this.encryptedPepper = stored.encryptedPepper
      this.activeKey = derivedKey
      derivedKey = null
      this.activeSalt = salt
      this.activeKdfParams = { ...stored.envelope.kdfParams }
      this.entries = (parsed as DecryptedVaultContent).entries
      this.failedAttempts = 0
      this.lockedUntilMs = 0
      this.resetIdleTimer()

      return { ok: true, status: this.getStatus() }
    } catch {
      this.failedAttempts += 1
      let retryAfterMs: number | undefined
      if (this.failedAttempts >= BACKOFF_START_ATTEMPT) {
        retryAfterMs = Math.min(
          MAX_BACKOFF_MS,
          BASE_BACKOFF_MS * 2 ** (this.failedAttempts - BACKOFF_START_ATTEMPT)
        )
        this.lockedUntilMs = this.now() + retryAfterMs
      }

      return {
        ok: false,
        error: 'Incorrect passphrase or PIN.',
        status: this.getStatus(),
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {})
      }
    } finally {
      zeroBuffer(pepper)
      zeroBuffer(keyMaterial)
      zeroBuffer(derivedKey)
    }
  }

  lock(): VaultStatus {
    this.clearIdleTimer()
    zeroBuffer(this.activeKey)
    zeroBuffer(this.activeSalt)
    this.activeKey = null
    this.activeSalt = null
    this.activeKdfParams = null
    this.encryptedPepper = undefined
    this.entries = []
    this.unlocked = false
    this.authMode = null
    return this.getStatus()
  }

  list(): VaultListResult {
    if (!this.unlocked) {
      return { ok: false, error: 'Vault is locked.' }
    }
    this.resetIdleTimer()
    return { ok: true, entries: cloneEntries(this.entries) }
  }

  async saveEntry(input: VaultEntryInput): Promise<VaultSaveResult> {
    if (!this.unlocked) {
      return { ok: false, error: 'Vault is locked.' }
    }

    const validationError = validateEntryInput(input)
    if (validationError) {
      return { ok: false, error: validationError }
    }

    const timestamp = new Date(this.now()).toISOString()
    const previousEntries = cloneEntries(this.entries)
    let savedEntry: VaultEntry

    if (input.id) {
      const existingIndex = this.entries.findIndex((entry) => entry.id === input.id)
      if (existingIndex === -1) {
        return { ok: false, error: 'Vault entry not found.' }
      }
      const existing = this.entries[existingIndex]
      savedEntry = {
        id: existing.id,
        name: input.name.trim(),
        username: input.username.trim(),
        password: input.password,
        website: input.website.trim(),
        tag: input.tag.trim(),
        note: input.note.trim(),
        createdAt: existing.createdAt,
        updatedAt: timestamp
      }
      this.entries[existingIndex] = savedEntry
    } else {
      savedEntry = {
        id: randomUUID(),
        name: input.name.trim(),
        username: input.username.trim(),
        password: input.password,
        website: input.website.trim(),
        tag: input.tag.trim(),
        note: input.note.trim(),
        createdAt: timestamp,
        updatedAt: timestamp
      }
      this.entries.push(savedEntry)
    }

    try {
      await this.persistCurrentEntries()
    } catch (error) {
      this.entries = previousEntries
      const message = error instanceof Error ? error.message : 'Failed to save vault entry.'
      return { ok: false, error: message }
    }

    this.resetIdleTimer()
    return {
      ok: true,
      entry: { ...savedEntry },
      entries: cloneEntries(this.entries)
    }
  }

  async deleteEntry(id: string): Promise<VaultListResult> {
    if (!this.unlocked) {
      return { ok: false, error: 'Vault is locked.' }
    }

    const index = this.entries.findIndex((entry) => entry.id === id)
    if (index === -1) {
      return { ok: false, error: 'Vault entry not found.' }
    }

    const previousEntries = cloneEntries(this.entries)
    this.entries.splice(index, 1)

    try {
      await this.persistCurrentEntries()
    } catch (error) {
      this.entries = previousEntries
      const message = error instanceof Error ? error.message : 'Failed to delete vault entry.'
      return { ok: false, error: message }
    }

    this.resetIdleTimer()
    return { ok: true, entries: cloneEntries(this.entries) }
  }

  exportBackup(request: VaultBackupExportRequest): VaultBackupExportResult {
    if (!this.unlocked) {
      return { ok: false, error: 'Vault must be unlocked to export a backup.' }
    }

    try {
      const payload = encodePortableBackup(
        {
          entries: this.entries,
          ...(request.profilesJson !== undefined ? { profilesJson: request.profilesJson } : {})
        },
        request.sixWordCode,
        this.argon2Params
      )
      this.resetIdleTimer()
      return { ok: true, payload, entryCount: this.entries.length }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to export backup.'
      return { ok: false, error: message }
    }
  }

  async importBackup(request: VaultBackupImportRequest): Promise<VaultBackupImportResult> {
    if (!this.unlocked) {
      return { ok: false, error: 'Vault must be unlocked to import a backup.' }
    }

    let decoded: ReturnType<typeof decodePortableBackup>
    try {
      decoded = decodePortableBackup(request.payload, request.sixWordCode)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to decrypt backup with provided code.'
      return { ok: false, error: message }
    }

    const previousEntries = cloneEntries(this.entries)
    const indexById = new Map<string, number>()
    this.entries.forEach((entry, idx) => indexById.set(entry.id, idx))

    let importedCount = 0
    for (const incoming of decoded.entries) {
      const normalizedId = incoming.id.trim() || randomUUID()
      const candidate: VaultEntry = { ...incoming, id: normalizedId }
      const existingIdx = indexById.get(normalizedId)
      if (existingIdx === undefined) {
        indexById.set(normalizedId, this.entries.length)
        this.entries.push(candidate)
        importedCount += 1
      } else if (candidate.updatedAt > this.entries[existingIdx].updatedAt) {
        this.entries[existingIdx] = candidate
        importedCount += 1
      }
    }

    try {
      await this.persistCurrentEntries()
    } catch (error) {
      this.entries = previousEntries
      const message = error instanceof Error ? error.message : 'Failed to persist imported entries.'
      return { ok: false, error: message }
    }

    this.resetIdleTimer()
    return {
      ok: true,
      entries: cloneEntries(this.entries),
      importedCount,
      ...(decoded.profilesJson !== undefined ? { profilesJson: decoded.profilesJson } : {})
    }
  }

  async reset(): Promise<VaultStatus> {
    this.lock()
    this.failedAttempts = 0
    this.lockedUntilMs = 0

    try {
      await unlink(this.storagePath)
    } catch (error) {
      if (!isEnoent(error)) {
        throw error
      }
    }

    return this.getStatus()
  }

  dispose(): void {
    this.lock()
  }
}
