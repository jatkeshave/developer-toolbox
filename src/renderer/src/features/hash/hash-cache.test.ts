import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_HASH_OPTIONS, getHashAlgorithmById } from './algorithms'
import {
  MAX_CACHE_ENTRIES,
  clearHashCache,
  getAlgorithmOptionsKey,
  getCachedDigests,
  getHashSessionSnapshot,
  getSourceCacheId,
  setCachedDigests,
  setHashSessionSnapshot
} from './hash-cache'
import type { HashDigestEntry, HashSessionSnapshot } from './types'

describe('getSourceCacheId', () => {
  it('formats distinct IDs for text sources by encoding and content', () => {
    const utf8Id = getSourceCacheId({ kind: 'text', text: 'abc', encoding: 'utf8' })
    const hexId = getSourceCacheId({ kind: 'text', text: 'abc', encoding: 'hex' })
    const otherId = getSourceCacheId({ kind: 'text', text: 'abcd', encoding: 'utf8' })

    expect(utf8Id).toBe('text:utf8:abc')
    expect(hexId).toBe('text:hex:abc')
    expect(otherId).toBe('text:utf8:abcd')
    expect(new Set([utf8Id, hexId, otherId]).size).toBe(3)
  })

  it('assigns stable per-File IDs via WeakMap and distinguishes separate File instances', () => {
    const fileA = { name: 'sample.bin', size: 12, lastModified: 1000 } as unknown as File
    const fileB = { name: 'sample.bin', size: 12, lastModified: 1000 } as unknown as File
    const fileNoMtime = { name: 'empty.bin', size: 0 } as unknown as File

    const idA1 = getSourceCacheId({ kind: 'file', file: fileA })
    const idA2 = getSourceCacheId({ kind: 'file', file: fileA })
    const idB = getSourceCacheId({ kind: 'file', file: fileB })
    const idNoMtime = getSourceCacheId({ kind: 'file', file: fileNoMtime })

    expect(idA1).toBe(idA2)
    expect(idA1).toMatch(/^file:\d+:sample\.bin:12:1000$/)
    expect(idB).not.toBe(idA1)
    expect(idNoMtime).toMatch(/^file:\d+:empty\.bin:0:0$/)
  })
})

describe('getAlgorithmOptionsKey', () => {
  it('returns "default" for non-HMAC algorithms with no parameter kind', () => {
    const crc32 = getHashAlgorithmById('crc32')
    expect(getAlgorithmOptionsKey(crc32)).toBe('default')
    expect(getAlgorithmOptionsKey(crc32, { hmacEnabled: true, hmacKey: 'secret' })).toBe('default')
  })

  it('includes HMAC encoding and key only when hmacEnabled is true', () => {
    const sha256 = getHashAlgorithmById('sha256')
    const noHmac = getAlgorithmOptionsKey(sha256, { hmacEnabled: false, hmacKey: 'ignored' })
    const defaultHmac = getAlgorithmOptionsKey(sha256, { hmacEnabled: true })
    const customHmac = getAlgorithmOptionsKey(sha256, {
      hmacEnabled: true,
      hmacKeyEncoding: 'hex',
      hmacKey: 'deadbeef'
    })

    expect(noHmac).toBe(JSON.stringify(['hmac', false]))
    expect(defaultHmac).toBe(
      JSON.stringify([
        'hmac',
        true,
        DEFAULT_HASH_OPTIONS.hmacKeyEncoding,
        DEFAULT_HASH_OPTIONS.hmacKey
      ])
    )
    expect(customHmac).toBe(JSON.stringify(['hmac', true, 'hex', 'deadbeef']))
  })

  it('serializes algorithm-specific parameter kinds with defaults and custom overrides', () => {
    expect(getAlgorithmOptionsKey(getHashAlgorithmById('shake128'))).toBe(
      JSON.stringify(['xof', DEFAULT_HASH_OPTIONS.xofOutputBytes])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('kmac128'), {
        hmacEnabled: true,
        hmacKey: 'k',
        xofOutputBytes: 64
      })
    ).toBe(JSON.stringify(['hmac', true, DEFAULT_HASH_OPTIONS.hmacKeyEncoding, 'k', 'xof', 64]))

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('xxhash32'), { xxhashSeed: 42 })).toBe(
      JSON.stringify(['seed', 42])
    )
    expect(getAlgorithmOptionsKey(getHashAlgorithmById('xxhash32'))).toBe(
      JSON.stringify(['seed', DEFAULT_HASH_OPTIONS.xxhashSeed])
    )

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('argon2id'))).toBe(
      JSON.stringify([
        'argon2',
        DEFAULT_HASH_OPTIONS.kdfSalt,
        DEFAULT_HASH_OPTIONS.argon2Iterations,
        DEFAULT_HASH_OPTIONS.argon2MemoryKiB,
        DEFAULT_HASH_OPTIONS.argon2Parallelism,
        DEFAULT_HASH_OPTIONS.kdfKeyLength
      ])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('argon2id'), {
        kdfSalt: 's1',
        argon2Iterations: 4,
        argon2MemoryKiB: 1024,
        argon2Parallelism: 2,
        kdfKeyLength: 16
      })
    ).toBe(JSON.stringify(['argon2', 's1', 4, 1024, 2, 16]))

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('bcrypt'))).toBe(
      JSON.stringify(['bcrypt', DEFAULT_HASH_OPTIONS.kdfSalt, DEFAULT_HASH_OPTIONS.bcryptCost])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('bcrypt'), { kdfSalt: 's2', bcryptCost: 10 })
    ).toBe(JSON.stringify(['bcrypt', 's2', 10]))

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('scrypt'))).toBe(
      JSON.stringify([
        'scrypt',
        DEFAULT_HASH_OPTIONS.kdfSalt,
        DEFAULT_HASH_OPTIONS.scryptCostN,
        DEFAULT_HASH_OPTIONS.scryptBlockSizeR,
        DEFAULT_HASH_OPTIONS.kdfKeyLength
      ])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('scrypt'), {
        kdfSalt: 's3',
        scryptCostN: 2048,
        scryptBlockSizeR: 4,
        kdfKeyLength: 64
      })
    ).toBe(JSON.stringify(['scrypt', 's3', 2048, 4, 64]))

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('pbkdf2-sha256'))).toBe(
      JSON.stringify([
        'pbkdf2',
        DEFAULT_HASH_OPTIONS.kdfSalt,
        DEFAULT_HASH_OPTIONS.pbkdf2Iterations,
        DEFAULT_HASH_OPTIONS.kdfKeyLength
      ])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('pbkdf2-sha256'), {
        kdfSalt: 's4',
        pbkdf2Iterations: 5000,
        kdfKeyLength: 24
      })
    ).toBe(JSON.stringify(['pbkdf2', 's4', 5000, 24]))

    expect(getAlgorithmOptionsKey(getHashAlgorithmById('hkdf-sha256'))).toBe(
      JSON.stringify([
        'hkdf',
        DEFAULT_HASH_OPTIONS.kdfSalt,
        DEFAULT_HASH_OPTIONS.hkdfInfo,
        DEFAULT_HASH_OPTIONS.kdfKeyLength
      ])
    )
    expect(
      getAlgorithmOptionsKey(getHashAlgorithmById('hkdf-sha256'), {
        kdfSalt: 's5',
        hkdfInfo: 'auth',
        kdfKeyLength: 48
      })
    ).toBe(JSON.stringify(['hkdf', 's5', 'auth', 48]))
  })
})

describe('digest LRU cache (getCachedDigests / setCachedDigests / clearHashCache)', () => {
  beforeEach(() => {
    clearHashCache()
  })

  afterEach(() => {
    clearHashCache()
  })

  it('reports misses, stores hits, deduplicates missing IDs, and returns defensive clones', () => {
    const sourceId = 'text:utf8:hello'
    const initial = getCachedDigests(['sha256', 'sha256', 'md5'], sourceId)
    expect(initial.cached).toEqual({})
    expect(initial.missingIds).toEqual(['sha256', 'md5'])

    const stored: HashDigestEntry = {
      algorithmId: '',
      hex: '2cf24dba',
      hmacApplied: false
    }
    setCachedDigests({ sha256: stored }, sourceId)

    // Mutating original input after set must not alter cached value
    stored.hex = 'mutated'

    const second = getCachedDigests(['sha256', 'md5'], sourceId)
    expect(second.missingIds).toEqual(['md5'])
    expect(second.cached.sha256).toEqual({
      algorithmId: '',
      hex: '2cf24dba',
      hmacApplied: false
    })

    // Mutating returned entry must not alter subsequent reads
    second.cached.sha256.hex = 'changed-after-read'
    const third = getCachedDigests(['sha256'], sourceId)
    expect(third.cached.sha256.hex).toBe('2cf24dba')

    clearHashCache()
    const cleared = getCachedDigests(['sha256'], sourceId)
    expect(cleared.cached).toEqual({})
    expect(cleared.missingIds).toEqual(['sha256'])
  })

  it('skips caching and returns skippedReason for non-HMAC algorithms when HMAC is enabled', () => {
    const sourceId = 'text:utf8:payload'
    const opts = { hmacEnabled: true, hmacKey: 'secret' }

    setCachedDigests(
      {
        crc32: { algorithmId: 'crc32', hex: 'abcd', hmacApplied: false },
        sha256: { algorithmId: 'sha256', hex: '1234', hmacApplied: true }
      },
      sourceId,
      opts
    )

    const res = getCachedDigests(['crc32', 'sha256'], sourceId, opts)
    expect(res.missingIds).toEqual([])
    expect(res.cached.crc32).toEqual({
      algorithmId: 'crc32',
      hex: '',
      hmacApplied: false,
      skippedReason: 'HMAC is not supported for this checksum or KDF'
    })
    expect(res.cached.sha256).toEqual({
      algorithmId: 'sha256',
      hex: '1234',
      hmacApplied: true
    })

    // Verify crc32 was not stored under non-HMAC cache either
    const withoutHmac = getCachedDigests(['crc32'], sourceId)
    expect(withoutHmac.missingIds).toEqual(['crc32'])
  })

  it('isolates cache entries by options and overwrites existing keys cleanly', () => {
    const sourceId = 'text:utf8:seed-test'
    setCachedDigests(
      { xxhash32: { algorithmId: 'xxhash32', hex: '00000001', hmacApplied: false } },
      sourceId,
      { xxhashSeed: 1 }
    )
    setCachedDigests(
      { xxhash32: { algorithmId: 'xxhash32', hex: '00000002', hmacApplied: false } },
      sourceId,
      { xxhashSeed: 2 }
    )
    // Overwrite seed=1 entry
    setCachedDigests(
      { xxhash32: { algorithmId: 'xxhash32', hex: '00000011', hmacApplied: false } },
      sourceId,
      { xxhashSeed: 1 }
    )

    expect(getCachedDigests(['xxhash32'], sourceId, { xxhashSeed: 1 }).cached.xxhash32.hex).toBe(
      '00000011'
    )
    expect(getCachedDigests(['xxhash32'], sourceId, { xxhashSeed: 2 }).cached.xxhash32.hex).toBe(
      '00000002'
    )
    expect(getCachedDigests(['xxhash32'], sourceId, { xxhashSeed: 3 }).missingIds).toEqual([
      'xxhash32'
    ])
  })

  it('evicts the least-recently-used entry once MAX_CACHE_ENTRIES is exceeded', () => {
    for (let i = 0; i < MAX_CACHE_ENTRIES; i += 1) {
      setCachedDigests(
        { sha256: { algorithmId: 'sha256', hex: `hex-${i}`, hmacApplied: false } },
        `text:utf8:item-${i}`
      )
    }

    // Touch item-0 to promote it to most-recently-used; item-1 becomes oldest
    const promoted = getCachedDigests(['sha256'], 'text:utf8:item-0')
    expect(promoted.cached.sha256.hex).toBe('hex-0')

    // Insert one more entry to trigger eviction of item-1
    setCachedDigests(
      { sha256: { algorithmId: 'sha256', hex: 'hex-overflow', hmacApplied: false } },
      'text:utf8:item-overflow'
    )

    expect(getCachedDigests(['sha256'], 'text:utf8:item-0').missingIds).toEqual([])
    expect(getCachedDigests(['sha256'], 'text:utf8:item-1').missingIds).toEqual(['sha256'])
    expect(getCachedDigests(['sha256'], 'text:utf8:item-overflow').cached.sha256.hex).toBe(
      'hex-overflow'
    )
  })
})

describe('hash session snapshot', () => {
  let baselineSnapshot: HashSessionSnapshot

  beforeEach(() => {
    baselineSnapshot = getHashSessionSnapshot()
  })

  afterEach(() => {
    setHashSessionSnapshot(baselineSnapshot)
  })

  it('returns defensive copies and merges partial patches including nested options', () => {
    const initial = getHashSessionSnapshot()
    expect(initial.selectedAlgorithmId).toBe('sha256')
    expect(initial.activeTab).toBe('single')

    initial.options.hmacKey = 'tampered'
    expect(getHashSessionSnapshot().options.hmacKey).toBe(DEFAULT_HASH_OPTIONS.hmacKey)

    const updated = setHashSessionSnapshot({
      activeTab: 'all',
      plainText: 'updated input',
      options: { hmacEnabled: true, hmacKey: 'my-key' }
    })

    expect(updated.activeTab).toBe('all')
    expect(updated.plainText).toBe('updated input')
    expect(updated.options.hmacEnabled).toBe(true)
    expect(updated.options.hmacKey).toBe('my-key')
    expect(updated.options.xofOutputBytes).toBe(DEFAULT_HASH_OPTIONS.xofOutputBytes)

    const secondUpdate = setHashSessionSnapshot({ batchQuery: 'blake' })
    expect(secondUpdate.batchQuery).toBe('blake')
    expect(secondUpdate.options.hmacKey).toBe('my-key')
  })
})
