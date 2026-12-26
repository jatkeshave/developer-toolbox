import { describe, expect, it } from 'vitest'
import type { VaultEntry } from '@shared/ipc/domains/password.ipc'
import {
  PORTABLE_BACKUP_PREFIX,
  VAULT_AAD,
  VAULT_ENVELOPE_VERSION,
  decodePortableBackup,
  decryptVaultPayload,
  decryptWithDerivedKey,
  deriveVaultKey,
  encodePortableBackup,
  encryptVaultPayload,
  encryptWithDerivedKey,
  isEncryptedVaultEnvelope,
  zeroBuffer,
  type Argon2Params,
  type EncryptedVaultEnvelope
} from './vault.crypto'

const FAST_ARGON2: Argon2Params = {
  t: 1,
  m: 64,
  p: 1,
  dkLen: 32
}

const SAMPLE_ENTRY: VaultEntry = {
  id: 'entry-1',
  name: 'GitHub',
  username: 'alex@example.com',
  password: 'correct-horse-battery-staple',
  website: 'https://github.com',
  tag: 'Work',
  note: '2FA enabled',
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:00:00.000Z'
}

describe('vault.crypto', () => {
  it('derives deterministic 32-byte keys with Argon2id and validates parameters', () => {
    const secret = Buffer.from('my-strong-passphrase', 'utf8')
    const salt = Buffer.alloc(16, 0x42)

    const key1 = deriveVaultKey(secret, salt, FAST_ARGON2)
    const key2 = deriveVaultKey(secret, salt, FAST_ARGON2)

    expect(key1).toHaveLength(32)
    expect(Buffer.from(key1).equals(Buffer.from(key2))).toBe(true)

    expect(() => deriveVaultKey(secret, Buffer.alloc(8), FAST_ARGON2)).toThrow(
      'Salt must be at least 16 bytes.'
    )
    expect(() => deriveVaultKey(new Uint8Array(), salt, FAST_ARGON2)).toThrow(
      'Secret key material must not be empty.'
    )
    expect(() => deriveVaultKey(secret, salt, { t: 0, m: 64, p: 1, dkLen: 32 })).toThrow(
      'Invalid Argon2id parameters.'
    )
  })

  it('encrypts and decrypts payloads with fresh salt/IV and rejects wrong secret or tampering', () => {
    const secret = Buffer.from('super-secret-passphrase', 'utf8')
    const wrongSecret = Buffer.from('wrong-secret-passphrase', 'utf8')
    const plaintext = JSON.stringify({ entries: [SAMPLE_ENTRY] })

    const envelope1 = encryptVaultPayload(plaintext, secret, FAST_ARGON2)
    const envelope2 = encryptVaultPayload(plaintext, secret, FAST_ARGON2)

    expect(envelope1.version).toBe(VAULT_ENVELOPE_VERSION)
    expect(envelope1.kdf).toBe('argon2id')
    expect(envelope1.aad).toBe(VAULT_AAD)
    expect(envelope1.salt).not.toBe(envelope2.salt)
    expect(envelope1.iv).not.toBe(envelope2.iv)
    expect(isEncryptedVaultEnvelope(envelope1)).toBe(true)

    expect(decryptVaultPayload(envelope1, secret)).toBe(plaintext)
    expect(() => decryptVaultPayload(envelope1, wrongSecret)).toThrow()

    // Tamper ciphertext
    const ctBuf = Buffer.from(envelope1.ciphertext, 'base64')
    ctBuf[0] ^= 0xff
    const tamperedCt: EncryptedVaultEnvelope = {
      ...envelope1,
      ciphertext: ctBuf.toString('base64')
    }
    expect(() => decryptVaultPayload(tamperedCt, secret)).toThrow()

    // Tamper auth tag
    const tagBuf = Buffer.from(envelope1.tag, 'base64')
    tagBuf[0] ^= 0xff
    const tamperedTag: EncryptedVaultEnvelope = {
      ...envelope1,
      tag: tagBuf.toString('base64')
    }
    expect(() => decryptVaultPayload(tamperedTag, secret)).toThrow()

    // Tamper AAD
    const tamperedAad: EncryptedVaultEnvelope = {
      ...envelope1,
      aad: 'developer-toolbox:vault:v2'
    }
    expect(isEncryptedVaultEnvelope(tamperedAad)).toBe(false)
    expect(() => decryptVaultPayload(tamperedAad, secret)).toThrow(
      'Invalid encrypted vault envelope.'
    )
  })

  it('validates key length and envelope schema in low-level helpers', () => {
    const salt = Buffer.alloc(16, 1)
    const key = Buffer.alloc(32, 2)
    const envelope = encryptWithDerivedKey('{"entries":[]}', key, salt, FAST_ARGON2)

    expect(decryptWithDerivedKey(envelope, key)).toBe('{"entries":[]}')
    expect(() => encryptWithDerivedKey('{}', Buffer.alloc(16), salt, FAST_ARGON2)).toThrow(
      'AES-256-GCM key must be 32 bytes.'
    )
    expect(() => decryptWithDerivedKey(envelope, Buffer.alloc(16))).toThrow(
      'AES-256-GCM key must be 32 bytes.'
    )
    expect(() =>
      decryptWithDerivedKey({ ...envelope, version: 2 } as unknown as EncryptedVaultEnvelope, key)
    ).toThrow('Invalid encrypted vault envelope.')

    expect(isEncryptedVaultEnvelope(null)).toBe(false)
    expect(isEncryptedVaultEnvelope({ ...envelope, kdf: 'scrypt' })).toBe(false)
    expect(isEncryptedVaultEnvelope({ ...envelope, kdfParams: null })).toBe(false)
    expect(
      isEncryptedVaultEnvelope({ ...envelope, kdfParams: { t: 0, m: 64, p: 1, dkLen: 32 } })
    ).toBe(false)
    expect(isEncryptedVaultEnvelope({ ...envelope, iv: 'not-base64!' })).toBe(false)
  })

  it('encodes and decodes 6-word encrypted portable backups with strict validation', () => {
    const code = 'abacus-acid-acorn-acre-act-adapt'
    const payload = encodePortableBackup(
      { entries: [SAMPLE_ENTRY], profilesJson: '[{"id":"custom-1"}]' },
      code,
      FAST_ARGON2
    )

    expect(payload.startsWith(PORTABLE_BACKUP_PREFIX)).toBe(true)
    const decoded = decodePortableBackup(payload, code)
    expect(decoded).toEqual({
      entries: [SAMPLE_ENTRY],
      profilesJson: '[{"id":"custom-1"}]'
    })

    // Wrong 6-word code fails
    expect(() => decodePortableBackup(payload, 'wrong-code-here-one-two-three')).toThrow()
    // Missing header
    expect(() => decodePortableBackup('INVALID::abc', code)).toThrow('missing Developer Toolbox')
    // Empty code
    expect(() => encodePortableBackup({ entries: [] }, '   ', FAST_ARGON2)).toThrow(
      'Backup code must not be empty.'
    )
    expect(() => decodePortableBackup(payload, '  ')).toThrow('Backup code must not be empty.')
    // Corrupted base64
    expect(() => decodePortableBackup(`${PORTABLE_BACKUP_PREFIX}!!!`, code)).toThrow(
      'corrupted payload encoding'
    )
    // Invalid JSON inside base64
    expect(() =>
      decodePortableBackup(
        `${PORTABLE_BACKUP_PREFIX}${Buffer.from('{not-json', 'utf8').toString('base64')}`,
        code
      )
    ).toThrow('unable to parse vault envelope')
    // Invalid envelope schema
    expect(() =>
      decodePortableBackup(
        `${PORTABLE_BACKUP_PREFIX}${Buffer.from('{}', 'utf8').toString('base64')}`,
        code
      )
    ).toThrow('envelope schema check failed')
    // Invalid entries in encode
    expect(() =>
      encodePortableBackup({ entries: [{ bad: true } as unknown as VaultEntry] }, code, FAST_ARGON2)
    ).toThrow('Invalid backup entries.')

    // Corrupted decrypted JSON
    const badJsonEnv = encryptVaultPayload('not-json', Buffer.from(code, 'utf8'), FAST_ARGON2)
    const badJsonPayload = `${PORTABLE_BACKUP_PREFIX}${Buffer.from(JSON.stringify(badJsonEnv), 'utf8').toString('base64')}`
    expect(() => decodePortableBackup(badJsonPayload, code)).toThrow('Backup payload is corrupted.')

    // Invalid schema inside decrypted JSON
    const badSchemaEnv = encryptVaultPayload(
      JSON.stringify({ entries: 'oops' }),
      Buffer.from(code, 'utf8'),
      FAST_ARGON2
    )
    const badSchemaPayload = `${PORTABLE_BACKUP_PREFIX}${Buffer.from(JSON.stringify(badSchemaEnv), 'utf8').toString('base64')}`
    expect(() => decodePortableBackup(badSchemaPayload, code)).toThrow(
      'Backup payload schema is invalid.'
    )

    // Invalid entry inside decrypted JSON
    const badEntryEnv = encryptVaultPayload(
      JSON.stringify({ entries: [{ id: 123 }] }),
      Buffer.from(code, 'utf8'),
      FAST_ARGON2
    )
    const badEntryPayload = `${PORTABLE_BACKUP_PREFIX}${Buffer.from(JSON.stringify(badEntryEnv), 'utf8').toString('base64')}`
    expect(() => decodePortableBackup(badEntryPayload, code)).toThrow(
      'Backup contains invalid vault entries.'
    )

    // Invalid profilesJson inside decrypted JSON
    const badProfilesEnv = encryptVaultPayload(
      JSON.stringify({ entries: [SAMPLE_ENTRY], profilesJson: 42 }),
      Buffer.from(code, 'utf8'),
      FAST_ARGON2
    )
    const badProfilesPayload = `${PORTABLE_BACKUP_PREFIX}${Buffer.from(JSON.stringify(badProfilesEnv), 'utf8').toString('base64')}`
    expect(() => decodePortableBackup(badProfilesPayload, code)).toThrow(
      'Backup profiles data is invalid.'
    )
  })

  it('zeros byte buffers via zeroBuffer', () => {
    const buf = new Uint8Array([1, 2, 3, 4])
    zeroBuffer(buf)
    expect(Array.from(buf)).toEqual([0, 0, 0, 0])
    expect(() => zeroBuffer(null)).not.toThrow()
    expect(() => zeroBuffer(undefined)).not.toThrow()
  })
})
