import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALL_HASH_ALGORITHM_IDS,
  DEFAULT_HASH_OPTIONS,
  HASH_ALGORITHMS,
  HASH_CATEGORIES,
  encodeInputBytes,
  formatByteSize,
  formatDigestHex,
  getHashAlgorithmById,
  getHashCategoryLabel,
  verifyDigestMatch
} from './algorithms'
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
import { runHashCalculation, terminateHashWorker } from './hash-client'
import { MAX_KDF_FILE_BYTES, computeBlobHashes, computeBytesHashes } from './hash-engine'

const textEncoder = new TextEncoder()

function utf8(text: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(text)
  const copy = new Uint8Array(new ArrayBuffer(encoded.byteLength))
  copy.set(encoded)
  return copy
}

function buildBinaryPayload(length: number): Uint8Array<ArrayBuffer> {
  const seed = [0x00, 0xff, 0x80, 0xfe, 0x01, 0x7f, 0x10, 0xef, 0xaa, 0x55]
  const out = new Uint8Array(new ArrayBuffer(length))
  for (let i = 0; i < length; i += 1) {
    out[i] = (seed[i % seed.length] + i) & 0xff
  }
  return out
}

describe('HASH_ALGORITHMS registry', () => {
  it('contains all 54 algorithms in exact order with 37 hash-wasm and 17 noble engines', () => {
    expect(HASH_ALGORITHMS).toHaveLength(54)
    expect(ALL_HASH_ALGORITHM_IDS).toHaveLength(54)
    expect(HASH_ALGORITHMS.map((algo) => algo.order)).toEqual(
      Array.from({ length: 54 }, (_, idx) => idx + 1)
    )

    const uniqueIds = new Set(HASH_ALGORITHMS.map((algo) => algo.id))
    expect(uniqueIds.size).toBe(54)

    const wasmCount = HASH_ALGORITHMS.filter((algo) => algo.engine === 'hash-wasm').length
    const nobleCount = HASH_ALGORITHMS.filter((algo) => algo.engine === 'noble').length
    const streamingCount = HASH_ALGORITHMS.filter(
      (algo) => algo.executionKind === 'streaming'
    ).length
    const kdfCount = HASH_ALGORITHMS.filter((algo) => algo.executionKind === 'kdf').length

    expect(wasmCount).toBe(37)
    expect(nobleCount).toBe(17)
    expect(streamingCount).toBe(46)
    expect(kdfCount).toBe(8)

    for (const algo of HASH_ALGORITHMS) {
      expect(algo.id.trim().length).toBeGreaterThan(0)
      expect(algo.name.trim().length).toBeGreaterThan(0)
      expect(algo.description.trim().length).toBeGreaterThan(0)
      expect(algo.example.trim().length).toBeGreaterThan(0)
      expect(algo.digestBits).toBeGreaterThan(0)
      if (algo.executionKind === 'streaming') {
        expect(typeof algo.createHasher).toBe('function')
      } else {
        expect(typeof algo.computeKdf).toBe('function')
      }
    }

    expect(HASH_CATEGORIES.map((c) => c.id)).toEqual([
      'all',
      'sha2',
      'sha3',
      'blake',
      'legacy',
      'checksums',
      'kdf'
    ])
    expect(getHashAlgorithmById('nonexistent-id').id).toBe('sha256')
    expect(getHashCategoryLabel('sha3')).toBe('SHA-3 & XOF')
  })
})

describe('standard hash and checksum vectors', () => {
  it('computes accurate vectors for empty, abc, Hello World!, and emoji UTF-8 inputs', async () => {
    const vectorInputs: Array<{ label: string; bytes: Uint8Array }> = [
      { label: '', bytes: utf8('') },
      { label: 'abc', bytes: utf8('abc') },
      { label: 'Hello World!', bytes: utf8('Hello World!') },
      { label: '🚀 Café', bytes: utf8('🚀 Café') }
    ]

    const expected: Record<string, Record<string, string>> = {
      '': {
        md5: 'd41d8cd98f00b204e9800998ecf8427e',
        sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        sha512:
          'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
        'sha512-256': 'c672b8d1ef56ed28ab87c3622c5114069bdd3ad7b8f9737498d0c01ecef0967a',
        'sha3-256': 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
        'keccak-256': 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
        shake128: '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26',
        shake256: '46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762f',
        cshake128: '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26',
        turboshake128: '1e415f1c5983aff2169217277d17bb538cd945a397ddec541f1ce41af2c1b74c',
        kmac128: '5c135c615152fb4d9784dd1155f9b6034e013fd77165c327dfa4d36701983ef7',
        kt128: '1ac2d450fc3b4205d19da7bfca1b37513c0803577ac7167f06fe2ce1f0ef39e5',
        'blake2b-512':
          '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce',
        blake3: 'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262',
        blake256: '716f6e863f744b9ac22c97ec7b76ea5f5908bc5b2f67c61510bfc4751384ea7a',
        ripemd160: '9c1185a5c5e9fc54612808977ee8f548b2258d31',
        sm3: '1ab21d8355cfa17f8e61194831e81a8f22bec8c728fefb747ed035eb5082aa2b',
        whirlpool:
          '19fa61d75522a4669b44e39c1d2e1726c530232130d407f89afee0964997f7a73e83be698b288febcf88e3e03c4f0757ea8964e59b63d93708b138cc42a66eb3',
        crc32: '00000000',
        crc32c: '00000000',
        adler32: '00000001',
        xxhash64: 'ef46db3751d8e999',
        xxhash3: '2d06800538d394c2',
        xxhash128: '99aa06d3014798d86001c324468d497f'
      },
      abc: {
        md5: '900150983cd24fb0d6963f7d28e17f72',
        sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        sha512:
          'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
        'sha512-256': '53048e2681941ef99b2e29b76b4c7dabe4c2d0c634fc6d46e0e2f13107e7af23',
        'sha3-256': '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532',
        'keccak-256': '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
        shake128: '5881092dd818bf5cf8a3ddb793fbcba74097d5c526a6d35f97b83351940f2cc8',
        shake256: '483366601360a8771c6863080cc4114d8db44530f8f1e1ee4f94ea37e78b5739',
        cshake128: '5881092dd818bf5cf8a3ddb793fbcba74097d5c526a6d35f97b83351940f2cc8',
        turboshake128: 'dcf1646dfe993a8eb6b782d1faaca6d82416a5dcf1de98ee3c6dbc5e1dc63018',
        kmac128: 'bad8c820c19c56d72b2dd4955b9bfab692d925dad1b6a65075ba60fd6f739e4a',
        kt128: 'ab174f328c55a5510b0b209791bf8b60e801a7cfc2aa42042dcb8f547fbe3a7d',
        'blake2b-512':
          'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923',
        blake3: '6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85',
        blake256: '1833a9fa7cf4086bd5fda73da32e5a1d75b4c3f89d5c436369f9d78bb2da5c28',
        ripemd160: '8eb208f7e05d987a9b044a8e98c6b087f15a0bfc',
        sm3: '66c7f0f462eeedd9d1f2d46bdc10e4e24167c4875cf2f7a2297da02b8f4ba8e0',
        whirlpool:
          '4e2448a4c6f486bb16b6562c73b4020bf3043e3a731bce721ae1b303d97e6d4c7181eebdb6c57e277d0e34957114cbd6c797fc9d95d8b582d225292076d4eef5',
        crc32: '352441c2',
        crc32c: '364b3fb7',
        adler32: '024d0127',
        xxhash64: '44bc2cf5ad770999',
        xxhash3: '78af5f94892f3950',
        xxhash128: '06b05ab6733a618578af5f94892f3950'
      },
      'Hello World!': {
        md5: 'ed076287532e86365e841e92bfc50d8c',
        sha1: '2ef7bde608ce5404e97d5f042f95f89f1c232871',
        sha256: '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069',
        sha512:
          '861844d6704e8573fec34d967e20bcfef3d424cf48be04e6dc08f2bd58c729743371015ead891cc3cf1c9d34b49264b510751b1ff9e537937bc46b5d6ff4ecc8',
        'sha512-256': 'f371319eee6b39b058ec262d4e723a26710e46761301c8b54c56fa722267581a',
        'sha3-256': 'd0e47486bbf4c16acac26f8b653592973c1362909f90262877089f9c8a4536af',
        'keccak-256': '3ea2f1d0abf3fc66cf29eebb70cbd4e7fe762ef8a09bcc06c8edf641230afec0',
        shake128: 'aacfe6ebd3737d9f195c837c5281d3f87646ecd7e43864e1a40456e40f264046',
        shake256: '35259d2903a1303d3115c669e2008510fc79acb50679b727ccb567cc3f786de3',
        cshake128: 'aacfe6ebd3737d9f195c837c5281d3f87646ecd7e43864e1a40456e40f264046',
        turboshake128: 'fc6f136d2a285836bd82c245adab4b8b7a27043a4dfa08706663152315dfbc25',
        kmac128: 'afa2527be60350b1c22162348d85ec6e8c2505c871844ed33c72e062df861975',
        kt128: '818199f8f29df1db8e735ee7bf07a999daeeeb75858f3ed2f49694e2e9afeafa',
        'blake2b-512':
          '54b113f499799d2f3c0711da174e3bc724737ad18f63feb286184f0597e1466436705d6c8e8c7d3d3b88f5a22e83496e0043c44a3c2b1700e0e02259f8ac468e',
        blake3: '5ca7815adcb484e9a136c11efe69c1d530176d549b5d18d038eb5280b4b3470c',
        blake256: 'c3c7bc887e6b79c078ef9af6882e508bdb443086f7a10e43abcc1f1d8ce31811',
        ripemd160: '8476ee4631b9b30ac2754b0ee0c47e161d3f724c',
        sm3: '0ac0a9fef0d212aa76a3c431f793853ce145659ca1d14b114e96c1215cf26582',
        whirlpool:
          'd4b3ad3619bc70157376c5426b558dbdad30654cf441ab21d7c08e993873256becc80f32448d0218d5b1aab30bf4209e20e3928df002d3cbcfbe501a184680a8',
        crc32: '1c291ca3',
        crc32c: 'fe6cf1dc',
        adler32: '1c49043e',
        xxhash64: 'a52b286a3e7f4d91',
        xxhash3: '673e3c493921a2d5',
        xxhash128: 'bbce2257f0cec895f56f7a348bed5898'
      },
      '🚀 Café': {
        md5: 'a81adae1ce1c3ecaa3ccd5074e382614',
        sha1: '3a545084a2e2a4114e561752ff2eee2d74df3200',
        sha256: '742dfd7f8d219fd4d9b67b43056253ed6fb2e13e82a443503351a9ac2f21493a',
        sha512:
          'f47d79c489195d53a432d9e8c6ffd6c067dcb49ed6e86675b965b2881bbba49d801f66187a002926249c6843944099630f1b261bb6e7280883109801ec556694',
        'sha512-256': '149ce3faeb45e917604b255ede423831e4fd3788373b607b91d4c5ae309ded67',
        'sha3-256': '0d85ecddbad9cb973e5a859c177e4c835e1e838053dd1eb579bdacf23c04fd07',
        'keccak-256': '4b55f112f7a7657aeb0257330ab387daca815ae9d9bb9fa4ca1f8b4c491d9f20',
        shake128: '0ec65506155a9a31aa38151b928ba24c99f18c959db070594351225557c19965',
        shake256: 'cb7882231b88053ab5d541947368c62e155f677c9ba8b8492b2adde5df706092',
        cshake128: '0ec65506155a9a31aa38151b928ba24c99f18c959db070594351225557c19965',
        turboshake128: 'f62b00d5aafa05673c251a4f502d0dad0a348b15e9ccbff92dcb4b33447c86b4',
        kmac128: 'fa93d64a407e98b5409d99603dae19d63e725105f8751950d5ed06ef5be7faf7',
        kt128: 'adde8c0ee848ae32aeb786eb48ace8bfea5cc19d6ed293b19bd51a2d13414d93',
        'blake2b-512':
          'b5405bd6546d2f84f43c86d43dfc74ca11a96d3ffee513a0eaafbe197e6dd0872b60a97a858c0b3963e31c5f8da92ecbf909af3085c09c7c40b6dc10c7efb125',
        blake3: 'd638132185cff01372303f576b7484fe2123f75e304274fac3ac945b0e8cfb59',
        blake256: 'cf8eb73b27ed91d8c7f627af60b6516f90584ad70b3101c5ca66fcad670b0b7c',
        ripemd160: 'b9d6d5f189628f1d59ec63f35a59926a0834a729',
        sm3: 'c03ff56433ff782270a1f5042080ed33faa9d8c55ea3febea53907bd58464c57',
        whirlpool:
          '4bfd47a74af3dc8ad42cefaaa51c209b03122854527959c4d3b8ffee334eeaf9f149f5d6d08497fd1fc4e888b5898e1ea0840fe32102cb9f1de8864016792909',
        crc32: '485eb451',
        crc32c: '48dfbdd6',
        adler32: '1e450540',
        xxhash64: '2ae142d13f2c8c63',
        xxhash3: '81098e770d27df83',
        xxhash128: '36cf075a07a7cd348599060b1e804dd8'
      }
    }

    const algorithmIds = Object.keys(expected[''])
    for (const { label, bytes } of vectorInputs) {
      const results = await computeBytesHashes(algorithmIds, bytes)
      for (const id of algorithmIds) {
        expect(results[id]?.hex, `${id} failed for "${label}"`).toBe(expected[label][id])
      }
    }

    const checkVectors = await computeBytesHashes(['crc32', 'crc32c'], utf8('123456789'))
    expect(checkVectors.crc32.hex).toBe('cbf43926')
    expect(checkVectors.crc32c.hex).toBe('e3069283')

    const adlerWiki = await computeBytesHashes(['adler32'], utf8('Wikipedia'))
    expect(adlerWiki.adler32.hex).toBe('11e60398')

    const xof64 = await computeBytesHashes(['shake256'], utf8('abc'), { xofOutputBytes: 64 })
    expect(xof64.shake256.hex).toHaveLength(128)

    const seeded = await computeBytesHashes(['xxhash64'], utf8('Hello World!'), { xxhashSeed: 42 })
    expect(seeded.xxhash64.hex).not.toBe(expected['Hello World!'].xxhash64)
  })

  it('computes Argon2id, bcrypt, scrypt, PBKDF2-SHA256, and HKDF-SHA256 KDF vectors', async () => {
    const kdfIds = ['argon2id', 'bcrypt', 'scrypt', 'pbkdf2-sha256', 'hkdf-sha256']
    const results = await computeBytesHashes(kdfIds, utf8('Hello World!'))

    expect(results.argon2id.hex).toBe(
      '2d9349a582d37cb2edbcc11a8b2b9b874c8705cbd043c8c3ca212f33de82679f'
    )
    expect(results.argon2id.encoded).toMatch(/^\$argon2id\$v=19\$m=4096,t=2,p=1\$/)

    expect(results.bcrypt.hex).toBe('8c4d454896330404ca345b55b734ada87ce8e64e256ce488')
    expect(results.bcrypt.encoded).toBe(
      '$2a$08$bNPfvd9ZH493i.hsDHdNMOhCzDQHWx/.RILDrTrxQroFxm3i2jZMO'
    )

    expect(results.scrypt.hex).toBe(
      '01be650d9edcbdaa2a0a40d54574393e77ef51934dab35f3a581b5a55cdb01cb'
    )
    expect(results['pbkdf2-sha256'].hex).toBe(
      'bab2fb522a771e001f7cf43b2cdda92e4bfb1eebc8667641c11613f6378b0d40'
    )
    expect(results['hkdf-sha256'].hex).toBe(
      'f0eb4c85a096dc05d7374aa8d1e0763865c613d8a0e987008e5277f9366af52c'
    )

    const emptyArgon2 = await computeBytesHashes(['argon2id'], utf8(''))
    expect(emptyArgon2.argon2id.hex).toBe(
      'fa74daa67d8814d17d5726b4733b5e24433598d32dcd4c2df74800f5957b85b1'
    )

    const longBcrypt = await computeBytesHashes(['bcrypt'], new Uint8Array(80).fill(0x61))
    expect(longBcrypt.bcrypt.note).toBe('Input truncated to 72 bytes (bcrypt limit)')

    const hkdfWithInfo = await computeBytesHashes(['hkdf-sha256'], utf8('Hello World!'), {
      hkdfInfo: 'session-key'
    })
    expect(hkdfWithInfo['hkdf-sha256'].hex).not.toBe(results['hkdf-sha256'].hex)
  })
})

describe('streaming Blob engine and cancellation', () => {
  it('matches computeBytesHashes across all 46 streaming algorithms using 7-byte non-UTF8 binary chunks', async () => {
    const streamingIds = HASH_ALGORITHMS.filter((algo) => algo.executionKind === 'streaming').map(
      (algo) => algo.id
    )
    expect(streamingIds).toHaveLength(46)

    const payload = buildBinaryPayload(103)
    const blob = new Blob([payload], { type: 'application/octet-stream' })

    const bytesResult = await computeBytesHashes(streamingIds, payload)
    const progressEvents: Array<{ processed: number; total: number }> = []
    let partialCount = 0

    const blobResult = await computeBlobHashes(streamingIds, blob, undefined, {
      chunkSize: 7,
      onProgress: (bytesProcessed, totalBytes) => {
        progressEvents.push({ processed: bytesProcessed, total: totalBytes })
      },
      onPartialResult: (entries) => {
        partialCount = Object.keys(entries).length
      }
    })

    expect(progressEvents.length).toBe(Math.ceil(payload.length / 7))
    expect(progressEvents[progressEvents.length - 1]).toEqual({ processed: 103, total: 103 })
    expect(partialCount).toBe(46)

    for (const id of streamingIds) {
      expect(blobResult[id]?.hex, `Mismatch on ${id}`).toBe(bytesResult[id]?.hex)
    }
  })

  it('skips KDFs for blobs exceeding MAX_KDF_FILE_BYTES without buffering the full blob', async () => {
    const oversized = new Blob([new Uint8Array(MAX_KDF_FILE_BYTES + 1)], {
      type: 'application/octet-stream'
    })
    const arrayBufferSpy = vi.spyOn(oversized, 'arrayBuffer')

    const result = await computeBlobHashes(
      ['sha256', 'argon2id', 'bcrypt', 'scrypt', 'pbkdf2-sha256', 'hkdf-sha256'],
      oversized
    )

    expect(arrayBufferSpy).not.toHaveBeenCalled()
    expect(result.sha256.hex).toHaveLength(64)
    for (const kdfId of ['argon2id', 'bcrypt', 'scrypt', 'pbkdf2-sha256', 'hkdf-sha256']) {
      expect(result[kdfId].hex).toBe('')
      expect(result[kdfId].hmacApplied).toBe(false)
      expect(result[kdfId].skippedReason).toBe('Password KDFs run on text or files up to 1 MB')
    }
  })

  it('aborts mid-stream cleanly when shouldAbort returns true', async () => {
    const payload = buildBinaryPayload(8192)
    const blob = new Blob([payload])
    let chunksRead = 0
    const onPartialResult = vi.fn()

    const result = await computeBlobHashes(['sha256', 'md5'], blob, undefined, {
      chunkSize: 1024,
      onProgress: () => {
        chunksRead += 1
      },
      shouldAbort: () => chunksRead >= 2,
      onPartialResult
    })

    expect(chunksRead).toBe(2)
    expect(onPartialResult).not.toHaveBeenCalled()
    expect(result).toEqual({})
  })
})

describe('hash-cache and runHashCalculation client', () => {
  beforeEach(() => {
    clearHashCache()
    terminateHashWorker()
  })

  it('scopes algorithm option keys strictly and manages LRU and session state', () => {
    const sha256Algo = getHashAlgorithmById('sha256')
    const crc32Algo = getHashAlgorithmById('crc32')
    const shakeAlgo = getHashAlgorithmById('shake128')
    const kmacAlgo = getHashAlgorithmById('kmac128')
    const xxhashAlgo = getHashAlgorithmById('xxhash64')

    expect(
      getAlgorithmOptionsKey(sha256Algo, {
        ...DEFAULT_HASH_OPTIONS,
        hmacEnabled: false,
        hmacKey: 'ignored-when-disabled',
        xofOutputBytes: 128,
        xxhashSeed: 99,
        pbkdf2Iterations: 50000
      })
    ).toBe(getAlgorithmOptionsKey(sha256Algo, DEFAULT_HASH_OPTIONS))

    expect(getAlgorithmOptionsKey(sha256Algo, { hmacEnabled: true, hmacKey: 'secret-a' })).not.toBe(
      getAlgorithmOptionsKey(sha256Algo, { hmacEnabled: true, hmacKey: 'secret-b' })
    )

    expect(getAlgorithmOptionsKey(crc32Algo, { xofOutputBytes: 64, xxhashSeed: 99 })).toBe(
      getAlgorithmOptionsKey(crc32Algo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(shakeAlgo, { xofOutputBytes: 64 })).not.toBe(
      getAlgorithmOptionsKey(shakeAlgo, { xofOutputBytes: 32 })
    )
    expect(getAlgorithmOptionsKey(xxhashAlgo, { xxhashSeed: 7 })).not.toBe(
      getAlgorithmOptionsKey(xxhashAlgo, { xxhashSeed: 0 })
    )
    expect(
      getAlgorithmOptionsKey(kmacAlgo, { hmacEnabled: true, hmacKey: 'k', xofOutputBytes: 64 })
    ).not.toBe(
      getAlgorithmOptionsKey(kmacAlgo, { hmacEnabled: true, hmacKey: 'k', xofOutputBytes: 32 })
    )

    const argonAlgo = getHashAlgorithmById('argon2id')
    const bcryptAlgo = getHashAlgorithmById('bcrypt')
    const scryptAlgo = getHashAlgorithmById('scrypt')
    const pbkdf2Algo = getHashAlgorithmById('pbkdf2-sha256')
    const hkdfAlgo = getHashAlgorithmById('hkdf-sha256')

    expect(getAlgorithmOptionsKey(argonAlgo, { bcryptCost: 12, hkdfInfo: 'x' })).toBe(
      getAlgorithmOptionsKey(argonAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(argonAlgo, { argon2MemoryKiB: 8192 })).not.toBe(
      getAlgorithmOptionsKey(argonAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(bcryptAlgo, { argon2MemoryKiB: 8192, kdfKeyLength: 64 })).toBe(
      getAlgorithmOptionsKey(bcryptAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(bcryptAlgo, { bcryptCost: 10 })).not.toBe(
      getAlgorithmOptionsKey(bcryptAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(scryptAlgo, { pbkdf2Iterations: 20000 })).toBe(
      getAlgorithmOptionsKey(scryptAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(scryptAlgo, { scryptCostN: 2048 })).not.toBe(
      getAlgorithmOptionsKey(scryptAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(pbkdf2Algo, { hkdfInfo: 'other' })).toBe(
      getAlgorithmOptionsKey(pbkdf2Algo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(pbkdf2Algo, { pbkdf2Iterations: 20000 })).not.toBe(
      getAlgorithmOptionsKey(pbkdf2Algo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(hkdfAlgo, { pbkdf2Iterations: 20000 })).toBe(
      getAlgorithmOptionsKey(hkdfAlgo, DEFAULT_HASH_OPTIONS)
    )
    expect(getAlgorithmOptionsKey(hkdfAlgo, { hkdfInfo: 'context-v2' })).not.toBe(
      getAlgorithmOptionsKey(hkdfAlgo, DEFAULT_HASH_OPTIONS)
    )

    const fileA = new File([utf8('alpha')], 'sample.bin', { lastModified: 100 })
    const fileB = new File([utf8('alpha')], 'sample.bin', { lastModified: 100 })
    expect(getSourceCacheId({ kind: 'file', file: fileA })).toBe(
      getSourceCacheId({ kind: 'file', file: fileA })
    )
    expect(getSourceCacheId({ kind: 'file', file: fileA })).not.toBe(
      getSourceCacheId({ kind: 'file', file: fileB })
    )

    for (let i = 0; i < MAX_CACHE_ENTRIES + 5; i += 1) {
      setCachedDigests(
        {
          sha256: {
            algorithmId: 'sha256',
            hex: `digest-${i}`,
            hmacApplied: false
          }
        },
        `text:utf8:item-${i}`
      )
    }

    const evicted = getCachedDigests(['sha256'], 'text:utf8:item-0')
    expect(evicted.missingIds).toEqual(['sha256'])
    const retained = getCachedDigests(['sha256'], `text:utf8:item-${MAX_CACHE_ENTRIES + 4}`)
    expect(retained.missingIds).toEqual([])

    const defaults = getHashSessionSnapshot()
    expect(defaults.activeTab).toBe('single')
    expect(defaults.selectedAlgorithmId).toBe('sha256')
    expect(defaults.plainText).toBe('Hello World!')

    const updated = setHashSessionSnapshot({
      activeTab: 'all',
      selectedAlgorithmId: 'blake3',
      outputFormat: 'base64'
    })
    expect(updated.activeTab).toBe('all')
    expect(updated.selectedAlgorithmId).toBe('blake3')
    expect(updated.outputFormat).toBe('base64')
    setHashSessionSnapshot({
      activeTab: 'single',
      selectedAlgorithmId: 'sha256',
      outputFormat: 'hex-lower'
    })
  })

  it('caches sha256 then computes only the remaining 53 algorithms and serves repeat runs from cache', async () => {
    const source = { kind: 'text', text: 'Hello World!', encoding: 'utf8' } as const

    const singleFirst = await runHashCalculation({
      source,
      algorithmIds: ['sha256']
    }).promise
    expect(singleFirst.fromCache).toBe(false)
    expect(singleFirst.digests.sha256.hex).toBe(
      '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069'
    )

    const partialBatches: Array<string[]> = []
    const allRun = await runHashCalculation({
      source,
      algorithmIds: ALL_HASH_ALGORITHM_IDS,
      onPartialDigests: (digests) => {
        partialBatches.push(Object.keys(digests))
      }
    }).promise

    expect(allRun.fromCache).toBe(false)
    expect(Object.keys(allRun.digests)).toHaveLength(54)
    expect(partialBatches[0]).toEqual(['sha256'])
    expect(partialBatches[1]).toHaveLength(46)

    const singleRepeat = await runHashCalculation({
      source,
      algorithmIds: ['sha256']
    }).promise
    expect(singleRepeat.fromCache).toBe(true)
    expect(singleRepeat.durationMs).toBe(0)

    const allRepeat = await runHashCalculation({
      source,
      algorithmIds: ALL_HASH_ALGORITHM_IDS
    }).promise
    expect(allRepeat.fromCache).toBe(true)
    expect(allRepeat.durationMs).toBe(0)
    expect(Object.keys(allRepeat.digests)).toHaveLength(54)

    const emptyRun = await runHashCalculation({
      source: { kind: 'text', text: '', encoding: 'utf8' },
      algorithmIds: ['sha256']
    }).promise
    expect(emptyRun).toEqual({ digests: {}, durationMs: 0, fromCache: true })

    const invalidHexRun = await runHashCalculation({
      source: { kind: 'text', text: '0xZZ', encoding: 'hex' },
      algorithmIds: ['sha256']
    }).promise
    expect(invalidHexRun.fromCache).toBe(true)
    expect(invalidHexRun.digests).toEqual({})
    expect(invalidHexRun.error).toBeTruthy()

    const file = new File([utf8('Hello World!')], 'hello.txt', { lastModified: 42 })
    const fileRun1 = await runHashCalculation({
      source: { kind: 'file', file },
      algorithmIds: ['sha256']
    }).promise
    expect(fileRun1.fromCache).toBe(false)
    expect(fileRun1.digests.sha256.hex).toBe(
      '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069'
    )

    const fileRun2 = await runHashCalculation({
      source: { kind: 'file', file },
      algorithmIds: ['sha256']
    }).promise
    expect(fileRun2.fromCache).toBe(true)
    expect(fileRun2.durationMs).toBe(0)

    const slowReq = runHashCalculation({
      source: { kind: 'text', text: 'cancel-me', encoding: 'utf8' },
      algorithmIds: ['argon2id', 'scrypt']
    })
    slowReq.cancel()
    const cancelledRes = await slowReq.promise
    expect(cancelledRes.cancelled).toBe(true)
    expect(cancelledRes.fromCache).toBe(false)

    const firstInFlight = runHashCalculation({
      source: { kind: 'text', text: 'first-job', encoding: 'utf8' },
      algorithmIds: ['argon2id', 'scrypt']
    })
    const secondReplacement = runHashCalculation({
      source: { kind: 'text', text: 'abc', encoding: 'utf8' },
      algorithmIds: ['sha256']
    })
    const [firstResult, secondResult] = await Promise.all([
      firstInFlight.promise,
      secondReplacement.promise
    ])
    expect(firstResult.cancelled).toBe(true)
    expect(secondResult.cancelled).toBeUndefined()
    expect(secondResult.digests.sha256.hex).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    )
  })

  it('handles HMAC-unsupported checksums and KDFs consistently in cache without overwriting non-HMAC entries', async () => {
    const sourceId = 'text:utf8:Hello World!'
    setCachedDigests(
      {
        crc32: {
          algorithmId: 'crc32',
          hex: '1c291ca3',
          hmacApplied: false
        }
      },
      sourceId,
      { hmacEnabled: false }
    )

    const hmacQuery = getCachedDigests(['crc32', 'argon2id'], sourceId, {
      hmacEnabled: true,
      hmacKey: 'secret'
    })
    expect(hmacQuery.missingIds).toEqual([])
    expect(hmacQuery.cached.crc32.skippedReason).toBe(
      'HMAC is not supported for this checksum or KDF'
    )
    expect(hmacQuery.cached.argon2id.skippedReason).toBe(
      'HMAC is not supported for this checksum or KDF'
    )

    setCachedDigests(hmacQuery.cached, sourceId, { hmacEnabled: true, hmacKey: 'secret' })
    const nonHmacQuery = getCachedDigests(['crc32'], sourceId, { hmacEnabled: false })
    expect(nonHmacQuery.cached.crc32.hex).toBe('1c291ca3')
  })
})

describe('HMAC vectors, input decoding, formatting, and verification', () => {
  it('computes RFC 4231 and RFC 2104 HMAC vectors plus KMAC128 and skips non-HMAC algorithms', async () => {
    const rfc4231Tc1 = await computeBytesHashes(['sha256'], utf8('Hi There'), {
      hmacEnabled: true,
      hmacKey: '0b'.repeat(20),
      hmacKeyEncoding: 'hex'
    })
    expect(rfc4231Tc1.sha256.hmacApplied).toBe(true)
    expect(rfc4231Tc1.sha256.hex).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
    )

    const rfc4231Tc2 = await computeBytesHashes(['sha256'], utf8('what do ya want for nothing?'), {
      hmacEnabled: true,
      hmacKey: 'Jefe',
      hmacKeyEncoding: 'utf8'
    })
    expect(rfc4231Tc2.sha256.hex).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
    )

    const rfc2104Tc1 = await computeBytesHashes(['md5', 'crc32', 'kmac128'], utf8('Hi There'), {
      hmacEnabled: true,
      hmacKey: '0b'.repeat(16),
      hmacKeyEncoding: 'hex'
    })
    expect(rfc2104Tc1.md5.hmacApplied).toBe(true)
    expect(rfc2104Tc1.md5.hex).toBe('9294727a3638bb1c13f48ef8158bfc9d')
    expect(rfc2104Tc1.crc32.hex).toBe('')
    expect(rfc2104Tc1.crc32.hmacApplied).toBe(false)
    expect(rfc2104Tc1.crc32.skippedReason).toBeTruthy()
    expect(rfc2104Tc1.kmac128.hmacApplied).toBe(true)
    expect(rfc2104Tc1.kmac128.hex).toHaveLength(64)
  })

  it('decodes valid and invalid hex strings, formats digests and byte sizes, and verifies digests', () => {
    const validHex = encodeInputBytes('0x48 65 6c\n6c 6f', 'hex')
    expect(validHex.ok).toBe(true)
    if (validHex.ok) {
      expect(Array.from(validHex.bytes)).toEqual([0x48, 0x65, 0x6c, 0x6c, 0x6f])
    }

    expect(encodeInputBytes('0x', 'hex').ok).toBe(false)
    expect(encodeInputBytes('abc', 'hex').ok).toBe(false)
    expect(encodeInputBytes('zzzz', 'hex').ok).toBe(false)

    const sampleHex = '7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069'
    expect(formatDigestHex('', 'hex-lower')).toBe('')
    expect(formatDigestHex(sampleHex, 'hex-lower')).toBe(sampleHex)
    expect(formatDigestHex(sampleHex, 'hex-upper')).toBe(sampleHex.toUpperCase())
    expect(formatDigestHex(sampleHex, 'base64')).toBe(
      'f4OxZX/x/FO5LcGBSKHWXfwtSx+j1ncoSt3SABJtkGk='
    )

    expect(formatByteSize(0)).toBe('0 B')
    expect(formatByteSize(512)).toBe('512 B')
    expect(formatByteSize(1536)).toBe('1.5 KB')
    expect(formatByteSize(2 * 1024 * 1024)).toBe('2.0 MB')
    expect(formatByteSize(1024 * 1024 * 1024)).toBe('1.0 GB')

    const entry = {
      algorithmId: 'sha256',
      hex: sampleHex,
      encoded: '$argon2id$example',
      hmacApplied: false
    }
    expect(verifyDigestMatch(entry, 'hex-lower', '')).toBe('idle')
    expect(verifyDigestMatch(undefined, 'hex-lower', sampleHex)).toBe('idle')
    expect(verifyDigestMatch(entry, 'hex-lower', sampleHex.toUpperCase())).toBe('match')
    expect(verifyDigestMatch(entry, 'base64', 'f4OxZX/x/FO5LcGBSKHWXfwtSx+j1ncoSt3SABJtkGk=')).toBe(
      'match'
    )
    expect(verifyDigestMatch(entry, 'hex-lower', '$argon2id$example')).toBe('match')
    expect(verifyDigestMatch(entry, 'hex-lower', 'deadbeef')).toBe('mismatch')
  })
})
