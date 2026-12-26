import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { argon2id } from '@noble/hashes/argon2.js'
import type { VaultEntry } from '@shared/ipc/domains/password.ipc'

export const VAULT_ENVELOPE_VERSION = 1 as const
export const VAULT_AAD = 'developer-toolbox:vault:v1'
export const PORTABLE_BACKUP_PREFIX = 'DEVTOOLBOX-VAULT-V1::'
export const SALT_BYTE_LENGTH = 16
export const IV_BYTE_LENGTH = 12
export const AUTH_TAG_BYTE_LENGTH = 16

export interface Argon2Params {
  t: number
  m: number
  p: number
  dkLen: number
}

export const DEFAULT_ARGON2_PARAMS: Readonly<Argon2Params> = {
  t: 3,
  m: 65536,
  p: 1,
  dkLen: 32
}

export interface EncryptedVaultEnvelope {
  version: typeof VAULT_ENVELOPE_VERSION
  kdf: 'argon2id'
  kdfParams: Argon2Params
  salt: string
  iv: string
  tag: string
  ciphertext: string
  aad: string
}

export interface PortableBackupPayload {
  entries: VaultEntry[]
  profilesJson?: string
}

const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

function validateArgon2Params(params: Argon2Params): void {
  if (
    !Number.isInteger(params.t) ||
    params.t < 1 ||
    !Number.isInteger(params.m) ||
    params.m < 8 ||
    !Number.isInteger(params.p) ||
    params.p < 1 ||
    params.dkLen !== 32
  ) {
    throw new Error('Invalid Argon2id parameters.')
  }
}

function isBase64String(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && BASE64_RE.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function zeroBuffer(buffer: Uint8Array | null | undefined): void {
  buffer?.fill(0)
}

export function isVaultEntry(value: unknown): value is VaultEntry {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.username === 'string' &&
    typeof value.password === 'string' &&
    typeof value.website === 'string' &&
    typeof value.tag === 'string' &&
    typeof value.note === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string'
  )
}

export function isEncryptedVaultEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  if (!isRecord(value)) return false
  if (value.version !== VAULT_ENVELOPE_VERSION) return false
  if (value.kdf !== 'argon2id') return false
  if (value.aad !== VAULT_AAD) return false
  if (!isRecord(value.kdfParams)) return false

  const kdfParams = value.kdfParams as unknown as Argon2Params
  try {
    validateArgon2Params(kdfParams)
  } catch {
    return false
  }

  if (
    !isBase64String(value.salt) ||
    !isBase64String(value.iv) ||
    !isBase64String(value.tag) ||
    typeof value.ciphertext !== 'string' ||
    !BASE64_RE.test(value.ciphertext)
  ) {
    return false
  }

  const saltBuf = Buffer.from(value.salt, 'base64')
  const ivBuf = Buffer.from(value.iv, 'base64')
  const tagBuf = Buffer.from(value.tag, 'base64')

  return (
    saltBuf.length >= SALT_BYTE_LENGTH &&
    ivBuf.length === IV_BYTE_LENGTH &&
    tagBuf.length === AUTH_TAG_BYTE_LENGTH
  )
}

export function deriveVaultKey(
  secretBytes: Uint8Array,
  salt: Uint8Array,
  params: Argon2Params = DEFAULT_ARGON2_PARAMS
): Uint8Array {
  validateArgon2Params(params)
  if (salt.byteLength < SALT_BYTE_LENGTH) {
    throw new Error(`Salt must be at least ${SALT_BYTE_LENGTH} bytes.`)
  }
  if (secretBytes.byteLength === 0) {
    throw new Error('Secret key material must not be empty.')
  }

  return argon2id(secretBytes, salt, {
    t: params.t,
    m: params.m,
    p: params.p,
    dkLen: params.dkLen
  })
}

export function encryptWithDerivedKey(
  plaintextJson: string,
  key: Uint8Array,
  salt: Uint8Array,
  kdfParams: Argon2Params = DEFAULT_ARGON2_PARAMS
): EncryptedVaultEnvelope {
  validateArgon2Params(kdfParams)
  if (key.byteLength !== 32) {
    throw new Error('AES-256-GCM key must be 32 bytes.')
  }

  const iv = randomBytes(IV_BYTE_LENGTH)
  const plaintextBuffer = Buffer.from(plaintextJson, 'utf8')
  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH
    })
    cipher.setAAD(Buffer.from(VAULT_AAD, 'utf8'))
    const ciphertext = Buffer.concat([cipher.update(plaintextBuffer), cipher.final()])
    const tag = cipher.getAuthTag()

    return {
      version: VAULT_ENVELOPE_VERSION,
      kdf: 'argon2id',
      kdfParams: { ...kdfParams },
      salt: Buffer.from(salt).toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      aad: VAULT_AAD
    }
  } finally {
    zeroBuffer(plaintextBuffer)
  }
}

export function decryptWithDerivedKey(envelope: EncryptedVaultEnvelope, key: Uint8Array): string {
  if (!isEncryptedVaultEnvelope(envelope)) {
    throw new Error('Invalid encrypted vault envelope.')
  }
  if (key.byteLength !== 32) {
    throw new Error('AES-256-GCM key must be 32 bytes.')
  }

  const iv = Buffer.from(envelope.iv, 'base64')
  const tag = Buffer.from(envelope.tag, 'base64')
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64')
  let plaintext: Buffer | null = null

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH
    })
    decipher.setAAD(Buffer.from(envelope.aad, 'utf8'))
    decipher.setAuthTag(tag)
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return plaintext.toString('utf8')
  } finally {
    zeroBuffer(plaintext)
  }
}

export function encryptVaultPayload(
  plaintextJson: string,
  secretBytes: Uint8Array,
  params: Argon2Params = DEFAULT_ARGON2_PARAMS
): EncryptedVaultEnvelope {
  validateArgon2Params(params)
  const secretCopy = new Uint8Array(secretBytes)
  const salt = randomBytes(SALT_BYTE_LENGTH)
  let key: Uint8Array | null = null

  try {
    key = deriveVaultKey(secretCopy, salt, params)
    return encryptWithDerivedKey(plaintextJson, key, salt, params)
  } finally {
    zeroBuffer(secretCopy)
    zeroBuffer(key)
  }
}

export function decryptVaultPayload(
  envelope: EncryptedVaultEnvelope,
  secretBytes: Uint8Array
): string {
  if (!isEncryptedVaultEnvelope(envelope)) {
    throw new Error('Invalid encrypted vault envelope.')
  }

  const secretCopy = new Uint8Array(secretBytes)
  const salt = Buffer.from(envelope.salt, 'base64')
  let key: Uint8Array | null = null

  try {
    key = deriveVaultKey(secretCopy, salt, envelope.kdfParams)
    return decryptWithDerivedKey(envelope, key)
  } finally {
    zeroBuffer(secretCopy)
    zeroBuffer(key)
  }
}

export function encodePortableBackup(
  data: PortableBackupPayload,
  sixWordCode: string,
  params: Argon2Params = DEFAULT_ARGON2_PARAMS
): string {
  const normalizedCode = sixWordCode.normalize('NFC').trim()
  if (!normalizedCode) {
    throw new Error('Backup code must not be empty.')
  }
  if (!Array.isArray(data.entries) || !data.entries.every(isVaultEntry)) {
    throw new Error('Invalid backup entries.')
  }

  const secretBytes = Buffer.from(normalizedCode, 'utf8')
  try {
    const payloadObj: PortableBackupPayload = {
      entries: data.entries,
      ...(data.profilesJson !== undefined ? { profilesJson: data.profilesJson } : {})
    }
    const envelope = encryptVaultPayload(JSON.stringify(payloadObj), secretBytes, params)
    const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64')
    return `${PORTABLE_BACKUP_PREFIX}${encoded}`
  } finally {
    zeroBuffer(secretBytes)
  }
}

export function decodePortableBackup(payload: string, sixWordCode: string): PortableBackupPayload {
  const trimmedPayload = payload.trim()
  if (!trimmedPayload.startsWith(PORTABLE_BACKUP_PREFIX)) {
    throw new Error('Invalid backup format: missing Developer Toolbox vault header.')
  }

  const normalizedCode = sixWordCode.normalize('NFC').trim()
  if (!normalizedCode) {
    throw new Error('Backup code must not be empty.')
  }

  const base64Body = trimmedPayload.slice(PORTABLE_BACKUP_PREFIX.length)
  if (!isBase64String(base64Body)) {
    throw new Error('Invalid backup format: corrupted payload encoding.')
  }

  let parsedEnvelope: unknown
  try {
    const decodedJson = Buffer.from(base64Body, 'base64').toString('utf8')
    parsedEnvelope = JSON.parse(decodedJson)
  } catch {
    throw new Error('Invalid backup format: unable to parse vault envelope.')
  }

  if (!isEncryptedVaultEnvelope(parsedEnvelope)) {
    throw new Error('Invalid backup format: envelope schema check failed.')
  }

  const secretBytes = Buffer.from(normalizedCode, 'utf8')
  let plaintext: string
  try {
    plaintext = decryptVaultPayload(parsedEnvelope, secretBytes)
  } finally {
    zeroBuffer(secretBytes)
  }

  let parsedData: unknown
  try {
    parsedData = JSON.parse(plaintext)
  } catch {
    throw new Error('Backup payload is corrupted.')
  }

  if (!isRecord(parsedData) || !Array.isArray(parsedData.entries)) {
    throw new Error('Backup payload schema is invalid.')
  }
  if (!parsedData.entries.every(isVaultEntry)) {
    throw new Error('Backup contains invalid vault entries.')
  }
  if (parsedData.profilesJson !== undefined && typeof parsedData.profilesJson !== 'string') {
    throw new Error('Backup profiles data is invalid.')
  }

  return {
    entries: parsedData.entries,
    ...(parsedData.profilesJson !== undefined ? { profilesJson: parsedData.profilesJson } : {})
  }
}
