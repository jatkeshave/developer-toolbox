import {
  argon2d as nobleArgon2d,
  argon2i as nobleArgon2i,
  argon2id as nobleArgon2id
} from '@noble/hashes/argon2.js'
import { blake224, blake256, blake384, blake512 } from '@noble/hashes/blake1.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256, sha512_224, sha512_256 } from '@noble/hashes/sha2.js'
import { shake128, shake256 } from '@noble/hashes/sha3.js'
import {
  cshake128,
  cshake256,
  kmac128,
  kmac256,
  kt128,
  kt256,
  turboshake128,
  turboshake256
} from '@noble/hashes/sha3-addons.js'
import { bytesToHex, hexToBytes, type CHash, type Hash } from '@noble/hashes/utils.js'
import {
  argon2d,
  argon2i,
  argon2id,
  bcrypt,
  createAdler32,
  createBLAKE2b,
  createBLAKE2s,
  createBLAKE3,
  createCRC32,
  createCRC64,
  createHMAC,
  createKeccak,
  createMD4,
  createMD5,
  createRIPEMD160,
  createSHA1,
  createSHA224,
  createSHA256,
  createSHA3,
  createSHA384,
  createSHA512,
  createSM3,
  createWhirlpool,
  createXXHash128,
  createXXHash3,
  createXXHash32,
  createXXHash64,
  pbkdf2,
  scrypt,
  type IHasher
} from 'hash-wasm'
import type {
  DigestOutputFormat,
  HashAlgorithm,
  HashCategory,
  HashComputeOptions,
  HashDigestEntry,
  HashParamKind,
  KdfComputeResult,
  StreamingHasher,
  TextInputEncoding
} from './types'

export const HASH_CATEGORIES: ReadonlyArray<{ id: HashCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sha2', label: 'SHA-2' },
  { id: 'sha3', label: 'SHA-3 & XOF' },
  { id: 'blake', label: 'BLAKE' },
  { id: 'legacy', label: 'MD & Legacy' },
  { id: 'checksums', label: 'Checksums' },
  { id: 'kdf', label: 'Password & KDFs' }
]

export const DEFAULT_HASH_OPTIONS: Required<HashComputeOptions> = {
  hmacEnabled: false,
  hmacKey: '',
  hmacKeyEncoding: 'utf8',
  xofOutputBytes: 32,
  xxhashSeed: 0,
  kdfSalt: 'developer-toolbox',
  argon2Iterations: 2,
  argon2MemoryKiB: 4096,
  argon2Parallelism: 1,
  bcryptCost: 8,
  scryptCostN: 1024,
  scryptBlockSizeR: 8,
  pbkdf2Iterations: 10000,
  hkdfInfo: '',
  kdfKeyLength: 32
}

const textEncoder = new TextEncoder()

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }
  return Math.max(min, Math.min(max, Math.trunc(value)))
}

function normalizePowerOfTwo(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const clamped = clampInt(value, fallback, min, max)
  if ((clamped & (clamped - 1)) === 0) {
    return clamped
  }
  let power = min
  while (power * 2 <= max && power < clamped) {
    power *= 2
  }
  return power
}

function resolveXofBytes(options?: HashComputeOptions): number {
  return clampInt(options?.xofOutputBytes, DEFAULT_HASH_OPTIONS.xofOutputBytes, 1, 4096)
}

function resolveXxhashSeed(options?: HashComputeOptions): number {
  if (options?.xxhashSeed === undefined || !Number.isFinite(options.xxhashSeed)) {
    return DEFAULT_HASH_OPTIONS.xxhashSeed
  }
  return Math.max(0, Math.min(0xffffffff, Math.trunc(options.xxhashSeed))) >>> 0
}

function resolveHmacKey(options?: HashComputeOptions): Uint8Array | null {
  if (!options?.hmacEnabled) {
    return null
  }
  const decoded = encodeInputBytes(options.hmacKey ?? '', options.hmacKeyEncoding ?? 'utf8')
  if (!decoded.ok) {
    throw new Error(decoded.error)
  }
  return decoded.bytes
}

function padBytesRight(bytes: Uint8Array, minLength: number): Uint8Array {
  if (bytes.length >= minLength) {
    return bytes
  }
  const padded = new Uint8Array(minLength)
  padded.set(bytes)
  return padded
}

function stripNullBytes(bytes: Uint8Array): Uint8Array {
  let hasZero = false
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0) {
      hasZero = true
      break
    }
  }
  if (!hasZero) {
    return bytes
  }
  const out = new Uint8Array(bytes.length)
  let writeIdx = 0
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] !== 0) {
      out[writeIdx] = bytes[i]
      writeIdx += 1
    }
  }
  return out.subarray(0, writeIdx)
}

function bytesToBase64(bytes: Uint8Array, pad: boolean): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  const encoded = btoa(binary)
  return pad ? encoded : encoded.replace(/=+$/, '')
}

function base64ToBytes(base64: string): Uint8Array {
  const remainder = base64.length % 4
  const padded = remainder === 0 ? base64 : `${base64}${'='.repeat(4 - remainder)}`
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function wrapWasmHasher(
  factory: (options?: HashComputeOptions) => Promise<IHasher>,
  supportsHmac: boolean,
  options?: HashComputeOptions
): Promise<StreamingHasher> {
  const hmacKey = supportsHmac ? resolveHmacKey(options) : null
  const hasher =
    hmacKey !== null ? await createHMAC(factory(options), hmacKey) : await factory(options)
  hasher.init()
  return {
    update: (chunk: Uint8Array): void => {
      hasher.update(chunk)
    },
    digestHex: (): string => hasher.digest('hex'),
    hmacApplied: hmacKey !== null
  }
}

async function wrapNobleHash<T extends Hash<T>>(
  hashFn: CHash<T>,
  supportsHmac: boolean,
  options?: HashComputeOptions
): Promise<StreamingHasher> {
  const hmacKey = supportsHmac ? resolveHmacKey(options) : null
  const instance = hmacKey !== null ? hmac.create(hashFn, hmacKey) : hashFn.create()
  return {
    update: (chunk: Uint8Array): void => {
      instance.update(chunk)
    },
    digestHex: (): string => bytesToHex(instance.digest()),
    hmacApplied: hmacKey !== null
  }
}

interface NobleDigestInstance {
  update: (data: Uint8Array) => unknown
  digest: () => Uint8Array
}

async function wrapNobleXof(
  createInstance: (dkLen: number) => NobleDigestInstance,
  options?: HashComputeOptions
): Promise<StreamingHasher> {
  const dkLen = resolveXofBytes(options)
  const instance = createInstance(dkLen)
  return {
    update: (chunk: Uint8Array): void => {
      instance.update(chunk)
    },
    digestHex: (): string => bytesToHex(instance.digest()),
    hmacApplied: false
  }
}

async function wrapKmac(
  kmacFn: typeof kmac128,
  options?: HashComputeOptions
): Promise<StreamingHasher> {
  const dkLen = resolveXofBytes(options)
  const hmacKey = resolveHmacKey(options)
  const instance = kmacFn.create(hmacKey ?? new Uint8Array(0), { dkLen })
  return {
    update: (chunk: Uint8Array): void => {
      instance.update(chunk)
    },
    digestHex: (): string => bytesToHex(instance.digest()),
    hmacApplied: hmacKey !== null
  }
}

async function runArgon2(
  variant: 'id' | 'i' | 'd',
  data: Uint8Array,
  options?: HashComputeOptions
): Promise<KdfComputeResult> {
  const rawSalt = textEncoder.encode(options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt)
  const salt = rawSalt.length >= 8 ? rawSalt : padBytesRight(rawSalt, 8)
  const iterations = clampInt(
    options?.argon2Iterations,
    DEFAULT_HASH_OPTIONS.argon2Iterations,
    1,
    64
  )
  const parallelism = clampInt(
    options?.argon2Parallelism,
    DEFAULT_HASH_OPTIONS.argon2Parallelism,
    1,
    16
  )
  const memorySize = clampInt(
    options?.argon2MemoryKiB,
    DEFAULT_HASH_OPTIONS.argon2MemoryKiB,
    8 * parallelism,
    262144
  )
  const hashLength = clampInt(options?.kdfKeyLength, DEFAULT_HASH_OPTIONS.kdfKeyLength, 4, 512)
  const note = rawSalt.length < 8 ? 'Salt zero-padded to 8 bytes (Argon2 minimum)' : undefined

  if (data.length === 0) {
    const nobleFn = variant === 'id' ? nobleArgon2id : variant === 'i' ? nobleArgon2i : nobleArgon2d
    const digest = nobleFn(data, salt, {
      t: iterations,
      m: memorySize,
      p: parallelism,
      dkLen: hashLength
    })
    const encoded = `$argon2${variant}$v=19$m=${memorySize},t=${iterations},p=${parallelism}$${bytesToBase64(salt, false)}$${bytesToBase64(digest, false)}`
    return { hex: bytesToHex(digest), encoded, note }
  }

  const wasmFn = variant === 'id' ? argon2id : variant === 'i' ? argon2i : argon2d
  const encoded = await wasmFn({
    password: data,
    salt,
    iterations,
    parallelism,
    memorySize,
    hashLength,
    outputType: 'encoded'
  })
  const lastSegment = encoded.split('$').pop() ?? ''
  const hex = lastSegment ? bytesToHex(base64ToBytes(lastSegment)) : ''
  return { hex, encoded, note }
}

async function runBcrypt(
  data: Uint8Array,
  options?: HashComputeOptions
): Promise<KdfComputeResult> {
  const rawSalt = textEncoder.encode(options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt)
  const salt = rawSalt.length === 16 ? rawSalt : sha256(rawSalt).slice(0, 16)
  const costFactor = clampInt(options?.bcryptCost, DEFAULT_HASH_OPTIONS.bcryptCost, 4, 31)
  const withoutNull = stripNullBytes(data)
  const wasTruncated = withoutNull.length > 72
  const strippedNulls = withoutNull.length < data.length
  const effectiveInput =
    withoutNull.length === 0
      ? new Uint8Array([0])
      : wasTruncated
        ? withoutNull.subarray(0, 72)
        : withoutNull

  let note: string | undefined
  if (wasTruncated) {
    note = 'Input truncated to 72 bytes (bcrypt limit)'
  } else if (withoutNull.length === 0) {
    note =
      data.length === 0
        ? 'Empty input hashed as 0x00 (bcrypt minimum 1 byte)'
        : 'Null-only input hashed as 0x00 (bcrypt minimum 1 byte)'
  } else if (strippedNulls) {
    note = 'Null bytes (0x00) stripped for bcrypt compatibility'
  }

  const [hex, encoded] = await Promise.all([
    bcrypt({ password: effectiveInput, salt, costFactor, outputType: 'hex' }),
    bcrypt({ password: effectiveInput, salt, costFactor, outputType: 'encoded' })
  ])
  return { hex, encoded, note }
}

async function runScrypt(
  data: Uint8Array,
  options?: HashComputeOptions
): Promise<KdfComputeResult> {
  const salt = textEncoder.encode(options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt)
  const costFactor = normalizePowerOfTwo(
    options?.scryptCostN,
    DEFAULT_HASH_OPTIONS.scryptCostN,
    2,
    1048576
  )
  const blockSize = clampInt(
    options?.scryptBlockSizeR,
    DEFAULT_HASH_OPTIONS.scryptBlockSizeR,
    1,
    64
  )
  const hashLength = clampInt(options?.kdfKeyLength, DEFAULT_HASH_OPTIONS.kdfKeyLength, 1, 512)
  const hex = await scrypt({
    password: data,
    salt,
    costFactor,
    blockSize,
    parallelism: 1,
    hashLength,
    outputType: 'hex'
  })
  return { hex }
}

async function runPbkdf2(
  hashFactory: () => Promise<IHasher>,
  data: Uint8Array,
  options?: HashComputeOptions
): Promise<KdfComputeResult> {
  const salt = textEncoder.encode(options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt)
  const iterations = clampInt(
    options?.pbkdf2Iterations,
    DEFAULT_HASH_OPTIONS.pbkdf2Iterations,
    1,
    10000000
  )
  const hashLength = clampInt(options?.kdfKeyLength, DEFAULT_HASH_OPTIONS.kdfKeyLength, 1, 512)
  const hex = await pbkdf2({
    password: data,
    salt,
    iterations,
    hashLength,
    hashFunction: hashFactory(),
    outputType: 'hex'
  })
  return { hex }
}

async function runHkdfSha256(
  data: Uint8Array,
  options?: HashComputeOptions
): Promise<KdfComputeResult> {
  const salt = textEncoder.encode(options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt)
  const info = textEncoder.encode(options?.hkdfInfo ?? DEFAULT_HASH_OPTIONS.hkdfInfo)
  const length = clampInt(options?.kdfKeyLength, DEFAULT_HASH_OPTIONS.kdfKeyLength, 1, 255 * 32)
  return { hex: bytesToHex(hkdf(sha256, data, salt, info, length)) }
}

interface WasmStreamingSpec {
  id: string
  order: number
  name: string
  description: string
  example: string
  category: HashCategory
  digestBits: number
  supportsHmac: boolean
  paramKind?: HashParamKind
  factory: (options?: HashComputeOptions) => Promise<IHasher>
}

function makeWasmStreaming(spec: WasmStreamingSpec): HashAlgorithm {
  return {
    id: spec.id,
    order: spec.order,
    name: spec.name,
    description: spec.description,
    example: spec.example,
    category: spec.category,
    engine: 'hash-wasm',
    executionKind: 'streaming',
    digestBits: spec.digestBits,
    supportsHmac: spec.supportsHmac,
    paramKind: spec.paramKind,
    createHasher: (options?: HashComputeOptions): Promise<StreamingHasher> =>
      wrapWasmHasher(spec.factory, spec.supportsHmac, options)
  }
}

interface NobleFixedSpec<T extends Hash<T>> {
  id: string
  order: number
  name: string
  description: string
  example: string
  category: HashCategory
  digestBits: number
  supportsHmac: boolean
  hashFn: CHash<T>
}

function makeNobleFixed<T extends Hash<T>>(spec: NobleFixedSpec<T>): HashAlgorithm {
  return {
    id: spec.id,
    order: spec.order,
    name: spec.name,
    description: spec.description,
    example: spec.example,
    category: spec.category,
    engine: 'noble',
    executionKind: 'streaming',
    digestBits: spec.digestBits,
    supportsHmac: spec.supportsHmac,
    createHasher: (options?: HashComputeOptions): Promise<StreamingHasher> =>
      wrapNobleHash(spec.hashFn, spec.supportsHmac, options)
  }
}

interface NobleXofSpec {
  id: string
  order: number
  name: string
  description: string
  example: string
  digestBits: number
  createInstance: (dkLen: number) => NobleDigestInstance
}

function makeNobleXof(spec: NobleXofSpec): HashAlgorithm {
  return {
    id: spec.id,
    order: spec.order,
    name: spec.name,
    description: spec.description,
    example: spec.example,
    category: 'sha3',
    engine: 'noble',
    executionKind: 'streaming',
    digestBits: spec.digestBits,
    supportsHmac: false,
    paramKind: 'xof-bytes',
    createHasher: (options?: HashComputeOptions): Promise<StreamingHasher> =>
      wrapNobleXof(spec.createInstance, options)
  }
}

export const HASH_ALGORITHMS: readonly HashAlgorithm[] = [
  // SHA-2 (6)
  makeWasmStreaming({
    id: 'sha224',
    order: 1,
    name: 'SHA-224',
    description: 'Truncated 224-bit SHA-2 digest standardized in FIPS 180-4.',
    example: '4575bb4ec129…0a7a1b',
    category: 'sha2',
    digestBits: 224,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA224()
  }),
  makeWasmStreaming({
    id: 'sha256',
    order: 2,
    name: 'SHA-256',
    description: 'Industry-standard 256-bit SHA-2 cryptographic hash function.',
    example: '7f83b1657ff1…6d9069',
    category: 'sha2',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA256()
  }),
  makeWasmStreaming({
    id: 'sha384',
    order: 3,
    name: 'SHA-384',
    description: 'Truncated 384-bit SHA-2 digest computed with 64-bit words.',
    example: 'bfd76c0ebbd0…adba4a',
    category: 'sha2',
    digestBits: 384,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA384()
  }),
  makeWasmStreaming({
    id: 'sha512',
    order: 4,
    name: 'SHA-512',
    description: 'Full 512-bit SHA-2 hash offering high collision resistance.',
    example: '861844d6704e…f4ecc8',
    category: 'sha2',
    digestBits: 512,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA512()
  }),
  makeNobleFixed({
    id: 'sha512-224',
    order: 5,
    name: 'SHA-512/224',
    description: 'SHA-512 truncated to 224 bits with distinct IV against length extension.',
    example: 'ba0702dd8dd2…356eae',
    category: 'sha2',
    digestBits: 224,
    supportsHmac: true,
    hashFn: sha512_224
  }),
  makeNobleFixed({
    id: 'sha512-256',
    order: 6,
    name: 'SHA-512/256',
    description: 'SHA-512 truncated to 256 bits, resistant to length-extension attacks.',
    example: 'f371319eee6b…67581a',
    category: 'sha2',
    digestBits: 256,
    supportsHmac: true,
    hashFn: sha512_256
  }),

  // SHA-3 & XOF (18)
  makeWasmStreaming({
    id: 'sha3-224',
    order: 7,
    name: 'SHA3-224',
    description: 'NIST FIPS 202 sponge-based 224-bit SHA-3 cryptographic hash.',
    example: '716596afadfa…a2161d',
    category: 'sha3',
    digestBits: 224,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA3(224)
  }),
  makeWasmStreaming({
    id: 'sha3-256',
    order: 8,
    name: 'SHA3-256',
    description: 'NIST FIPS 202 sponge-based 256-bit SHA-3 cryptographic hash.',
    example: 'd0e47486bbf4…4536af',
    category: 'sha3',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA3(256)
  }),
  makeWasmStreaming({
    id: 'sha3-384',
    order: 9,
    name: 'SHA3-384',
    description: 'NIST FIPS 202 sponge-based 384-bit SHA-3 cryptographic hash.',
    example: 'f324cbd42132…34fd1c',
    category: 'sha3',
    digestBits: 384,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA3(384)
  }),
  makeWasmStreaming({
    id: 'sha3-512',
    order: 10,
    name: 'SHA3-512',
    description: 'NIST FIPS 202 sponge-based 512-bit SHA-3 cryptographic hash.',
    example: '32400b5e8982…a5bf48',
    category: 'sha3',
    digestBits: 512,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA3(512)
  }),
  makeWasmStreaming({
    id: 'keccak-224',
    order: 11,
    name: 'Keccak-224',
    description: 'Original Keccak submission 224-bit hash with 0x01 padding.',
    example: '71519a3ec955…9c9d5b',
    category: 'sha3',
    digestBits: 224,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createKeccak(224)
  }),
  makeWasmStreaming({
    id: 'keccak-256',
    order: 12,
    name: 'Keccak-256',
    description: 'Original Keccak-256 hash used in Ethereum and Web3 protocols.',
    example: '3ea2f1d0abf3…0afec0',
    category: 'sha3',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createKeccak(256)
  }),
  makeWasmStreaming({
    id: 'keccak-384',
    order: 13,
    name: 'Keccak-384',
    description: 'Original Keccak submission 384-bit sponge hash function.',
    example: '1f93aefa2bf7…154b7e',
    category: 'sha3',
    digestBits: 384,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createKeccak(384)
  }),
  makeWasmStreaming({
    id: 'keccak-512',
    order: 14,
    name: 'Keccak-512',
    description: 'Original Keccak submission 512-bit sponge hash function.',
    example: '75b70545b095…b2fe00',
    category: 'sha3',
    digestBits: 512,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createKeccak(512)
  }),
  makeNobleXof({
    id: 'shake128',
    order: 15,
    name: 'SHAKE128',
    description: 'FIPS 202 extendable-output function with 128-bit security strength.',
    example: 'aacfe6ebd373…264046',
    digestBits: 128,
    createInstance: (dkLen: number): NobleDigestInstance => shake128.create({ dkLen })
  }),
  makeNobleXof({
    id: 'shake256',
    order: 16,
    name: 'SHAKE256',
    description: 'FIPS 202 extendable-output function with 256-bit security strength.',
    example: '35259d2903a1…786de3',
    digestBits: 256,
    createInstance: (dkLen: number): NobleDigestInstance => shake256.create({ dkLen })
  }),
  makeNobleXof({
    id: 'cshake128',
    order: 17,
    name: 'cSHAKE128',
    description: 'NIST SP 800-185 customizable SHAKE128 extendable-output function.',
    example: 'aacfe6ebd373…264046',
    digestBits: 128,
    createInstance: (dkLen: number): NobleDigestInstance => cshake128.create({ dkLen })
  }),
  makeNobleXof({
    id: 'cshake256',
    order: 18,
    name: 'cSHAKE256',
    description: 'NIST SP 800-185 customizable SHAKE256 extendable-output function.',
    example: '35259d2903a1…786de3',
    digestBits: 256,
    createInstance: (dkLen: number): NobleDigestInstance => cshake256.create({ dkLen })
  }),
  makeNobleXof({
    id: 'turboshake128',
    order: 19,
    name: 'TurboSHAKE128',
    description: 'RFC 9861 reduced 12-round Keccak XOF with 128-bit security.',
    example: 'fc6f136d2a28…dfbc25',
    digestBits: 128,
    createInstance: (dkLen: number): NobleDigestInstance => turboshake128.create({ dkLen })
  }),
  makeNobleXof({
    id: 'turboshake256',
    order: 20,
    name: 'TurboSHAKE256',
    description: 'RFC 9861 reduced 12-round Keccak XOF with 256-bit security.',
    example: 'c6da9cba3178…a7082a',
    digestBits: 256,
    createInstance: (dkLen: number): NobleDigestInstance => turboshake256.create({ dkLen })
  }),
  {
    id: 'kmac128',
    order: 21,
    name: 'KMAC128',
    description: 'NIST SP 800-185 Keccak MAC with 128-bit security and variable output.',
    example: 'afa2527be603…861975',
    category: 'sha3',
    engine: 'noble',
    executionKind: 'streaming',
    digestBits: 128,
    supportsHmac: true,
    paramKind: 'xof-bytes',
    createHasher: (options?: HashComputeOptions): Promise<StreamingHasher> =>
      wrapKmac(kmac128, options)
  },
  {
    id: 'kmac256',
    order: 22,
    name: 'KMAC256',
    description: 'NIST SP 800-185 Keccak MAC with 256-bit security and variable output.',
    example: '7d0e42a55dc2…3342e9',
    category: 'sha3',
    engine: 'noble',
    executionKind: 'streaming',
    digestBits: 256,
    supportsHmac: true,
    paramKind: 'xof-bytes',
    createHasher: (options?: HashComputeOptions): Promise<StreamingHasher> =>
      wrapKmac(kmac256, options)
  },
  makeNobleXof({
    id: 'kt128',
    order: 23,
    name: 'KangarooTwelve-128',
    description: 'RFC 9861 tree-hashed TurboSHAKE128 XOF for high-speed hashing.',
    example: '818199f8f29d…afeafa',
    digestBits: 128,
    createInstance: (dkLen: number): NobleDigestInstance => kt128.create({ dkLen })
  }),
  makeNobleXof({
    id: 'kt256',
    order: 24,
    name: 'KangarooTwelve-256',
    description: 'RFC 9861 tree-hashed TurboSHAKE256 XOF with 256-bit security.',
    example: 'a340b790a58b…23a7ba',
    digestBits: 256,
    createInstance: (dkLen: number): NobleDigestInstance => kt256.create({ dkLen })
  }),

  // BLAKE (8)
  makeWasmStreaming({
    id: 'blake2b-512',
    order: 25,
    name: 'BLAKE2b-512',
    description: 'RFC 7693 64-bit optimized BLAKE2b hash producing a 512-bit digest.',
    example: '54b113f49979…ac468e',
    category: 'blake',
    digestBits: 512,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createBLAKE2b(512)
  }),
  makeWasmStreaming({
    id: 'blake2b-256',
    order: 26,
    name: 'BLAKE2b-256',
    description: 'RFC 7693 BLAKE2b configured for a 256-bit cryptographic digest.',
    example: 'bf56c0728fd4…e98b00',
    category: 'blake',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createBLAKE2b(256)
  }),
  makeWasmStreaming({
    id: 'blake2s-256',
    order: 27,
    name: 'BLAKE2s-256',
    description: 'RFC 7693 32-bit optimized BLAKE2s producing a 256-bit digest.',
    example: 'be8c6777e88d…33666a',
    category: 'blake',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createBLAKE2s(256)
  }),
  makeWasmStreaming({
    id: 'blake3',
    order: 28,
    name: 'BLAKE3',
    description: 'Modern parallel Merkle-tree cryptographic hash function (256-bit).',
    example: '5ca7815adcb4…b3470c',
    category: 'blake',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createBLAKE3()
  }),
  makeNobleFixed({
    id: 'blake224',
    order: 29,
    name: 'BLAKE-224',
    description: 'Original SHA-3 finalist BLAKE1 32-bit variant with 224-bit digest.',
    example: 'c881c49b24b5…8d388f',
    category: 'blake',
    digestBits: 224,
    supportsHmac: true,
    hashFn: blake224
  }),
  makeNobleFixed({
    id: 'blake256',
    order: 30,
    name: 'BLAKE-256',
    description: 'Original SHA-3 finalist BLAKE1 32-bit variant with 256-bit digest.',
    example: 'c3c7bc887e6b…e31811',
    category: 'blake',
    digestBits: 256,
    supportsHmac: true,
    hashFn: blake256
  }),
  makeNobleFixed({
    id: 'blake384',
    order: 31,
    name: 'BLAKE-384',
    description: 'Original SHA-3 finalist BLAKE1 64-bit variant with 384-bit digest.',
    example: 'dfca4e6ac552…ac31da',
    category: 'blake',
    digestBits: 384,
    supportsHmac: true,
    hashFn: blake384
  }),
  makeNobleFixed({
    id: 'blake512',
    order: 32,
    name: 'BLAKE-512',
    description: 'Original SHA-3 finalist BLAKE1 64-bit variant with 512-bit digest.',
    example: '74e824cfe78f…f9dfdd',
    category: 'blake',
    digestBits: 512,
    supportsHmac: true,
    hashFn: blake512
  }),

  // MD & Legacy (6)
  makeWasmStreaming({
    id: 'md4',
    order: 33,
    name: 'MD4',
    description: 'Legacy 128-bit Rivest digest (historically used in NTLM).',
    example: 'b2a5cc34fc21…6fadf6',
    category: 'legacy',
    digestBits: 128,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createMD4()
  }),
  makeWasmStreaming({
    id: 'md5',
    order: 34,
    name: 'MD5',
    description: 'Legacy 128-bit digest still common for non-security checksums.',
    example: 'ed076287532e…c50d8c',
    category: 'legacy',
    digestBits: 128,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createMD5()
  }),
  makeWasmStreaming({
    id: 'sha1',
    order: 35,
    name: 'SHA-1',
    description: 'Legacy 160-bit FIPS 180 hash used by Git and legacy certificates.',
    example: '2ef7bde608ce…232871',
    category: 'legacy',
    digestBits: 160,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSHA1()
  }),
  makeWasmStreaming({
    id: 'ripemd160',
    order: 36,
    name: 'RIPEMD-160',
    description: '160-bit European RACE integrity digest used in Bitcoin addresses.',
    example: '8476ee4631b9…3f724c',
    category: 'legacy',
    digestBits: 160,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createRIPEMD160()
  }),
  makeWasmStreaming({
    id: 'whirlpool',
    order: 37,
    name: 'Whirlpool',
    description: 'ISO/IEC 10118-3 512-bit hash built on a modified AES cipher.',
    example: 'd4b3ad3619bc…4680a8',
    category: 'legacy',
    digestBits: 512,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createWhirlpool()
  }),
  makeWasmStreaming({
    id: 'sm3',
    order: 38,
    name: 'SM3',
    description: 'Chinese commercial cryptographic 256-bit hash standard (GM/T 0004).',
    example: '0ac0a9fef0d2…f26582',
    category: 'legacy',
    digestBits: 256,
    supportsHmac: true,
    factory: (): Promise<IHasher> => createSM3()
  }),

  // Checksums (8)
  makeWasmStreaming({
    id: 'crc32',
    order: 39,
    name: 'CRC-32',
    description: 'Standard IEEE 802.3 32-bit cyclic redundancy check (0xEDB88320).',
    example: '1c291ca3',
    category: 'checksums',
    digestBits: 32,
    supportsHmac: false,
    factory: (): Promise<IHasher> => createCRC32()
  }),
  makeWasmStreaming({
    id: 'crc32c',
    order: 40,
    name: 'CRC-32C (Castagnoli)',
    description: 'Castagnoli 32-bit CRC used by SCTP, ext4, and storage engines.',
    example: 'fe6cf1dc',
    category: 'checksums',
    digestBits: 32,
    supportsHmac: false,
    factory: (): Promise<IHasher> => createCRC32(0x82f63b78)
  }),
  makeWasmStreaming({
    id: 'crc64',
    order: 41,
    name: 'CRC-64',
    description: 'ECMA-182 64-bit cyclic redundancy check for large data integrity.',
    example: '75045245c9ea6fe2',
    category: 'checksums',
    digestBits: 64,
    supportsHmac: false,
    factory: (): Promise<IHasher> => createCRC64()
  }),
  makeWasmStreaming({
    id: 'adler32',
    order: 42,
    name: 'Adler-32',
    description: 'Fast 32-bit rolling checksum specified by zlib (RFC 1950).',
    example: '1c49043e',
    category: 'checksums',
    digestBits: 32,
    supportsHmac: false,
    factory: (): Promise<IHasher> => createAdler32()
  }),
  makeWasmStreaming({
    id: 'xxhash32',
    order: 43,
    name: 'xxHash32',
    description: 'Ultra-fast 32-bit non-cryptographic hash with configurable seed.',
    example: '0bd69788',
    category: 'checksums',
    digestBits: 32,
    supportsHmac: false,
    paramKind: 'xxhash-seed',
    factory: (options?: HashComputeOptions): Promise<IHasher> =>
      createXXHash32(resolveXxhashSeed(options))
  }),
  makeWasmStreaming({
    id: 'xxhash64',
    order: 44,
    name: 'xxHash64',
    description: 'High-speed 64-bit non-cryptographic hash with 64-bit state.',
    example: 'a52b286a3e7f4d91',
    category: 'checksums',
    digestBits: 64,
    supportsHmac: false,
    paramKind: 'xxhash-seed',
    factory: (options?: HashComputeOptions): Promise<IHasher> =>
      createXXHash64(resolveXxhashSeed(options), 0)
  }),
  makeWasmStreaming({
    id: 'xxhash3',
    order: 45,
    name: 'xxHash3 (64-bit)',
    description: 'Modern SIMD-friendly 64-bit xxHash algorithm for small and large inputs.',
    example: '673e3c493921a2d5',
    category: 'checksums',
    digestBits: 64,
    supportsHmac: false,
    paramKind: 'xxhash-seed',
    factory: (options?: HashComputeOptions): Promise<IHasher> =>
      createXXHash3(resolveXxhashSeed(options), 0)
  }),
  makeWasmStreaming({
    id: 'xxhash128',
    order: 46,
    name: 'xxHash128',
    description: '128-bit XXH3 variant offering ultra-low collision probability.',
    example: 'bbce2257f0ce…ed5898',
    category: 'checksums',
    digestBits: 128,
    supportsHmac: false,
    paramKind: 'xxhash-seed',
    factory: (options?: HashComputeOptions): Promise<IHasher> =>
      createXXHash128(resolveXxhashSeed(options), 0)
  }),

  // Password & KDFs (8)
  {
    id: 'argon2id',
    order: 47,
    name: 'Argon2id',
    description: 'Hybrid memory-hard password KDF recommended by OWASP and PHC.',
    example: '2d9349a582d3…82679f',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'argon2',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runArgon2('id', data, options)
  },
  {
    id: 'argon2i',
    order: 48,
    name: 'Argon2i',
    description: 'Data-independent Argon2 variant hardened against side-channel attacks.',
    example: '9d294491b295…ee06f2',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'argon2',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runArgon2('i', data, options)
  },
  {
    id: 'argon2d',
    order: 49,
    name: 'Argon2d',
    description: 'Data-dependent Argon2 variant maximizing GPU resistance.',
    example: 'd4cd5883f603…c80f88',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'argon2',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runArgon2('d', data, options)
  },
  {
    id: 'bcrypt',
    order: 50,
    name: 'bcrypt',
    description: 'Blowfish-based adaptive password hashing producing 24-byte + MCF output.',
    example: '8c4d45489633…6ce488',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 192,
    supportsHmac: false,
    paramKind: 'bcrypt',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runBcrypt(data, options)
  },
  {
    id: 'scrypt',
    order: 51,
    name: 'scrypt',
    description: 'RFC 7914 memory-hard key derivation function with configurable cost N/r.',
    example: '01be650d9edc…db01cb',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'scrypt',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runScrypt(data, options)
  },
  {
    id: 'pbkdf2-sha256',
    order: 52,
    name: 'PBKDF2-HMAC-SHA256',
    description: 'RFC 8018 password-based key derivation backed by HMAC-SHA256.',
    example: 'bab2fb522a77…8b0d40',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'pbkdf2',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runPbkdf2((): Promise<IHasher> => createSHA256(), data, options)
  },
  {
    id: 'pbkdf2-sha512',
    order: 53,
    name: 'PBKDF2-HMAC-SHA512',
    description: 'RFC 8018 password-based key derivation backed by HMAC-SHA512.',
    example: '9e90dbaf980b…a724a9',
    category: 'kdf',
    engine: 'hash-wasm',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'pbkdf2',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runPbkdf2((): Promise<IHasher> => createSHA512(), data, options)
  },
  {
    id: 'hkdf-sha256',
    order: 54,
    name: 'HKDF-SHA256',
    description: 'RFC 5869 extract-and-expand HMAC key derivation over SHA-256.',
    example: 'f0eb4c85a096…6af52c',
    category: 'kdf',
    engine: 'noble',
    executionKind: 'kdf',
    digestBits: 256,
    supportsHmac: false,
    paramKind: 'hkdf',
    computeKdf: (data: Uint8Array, options?: HashComputeOptions): Promise<KdfComputeResult> =>
      runHkdfSha256(data, options)
  }
]

export const ALL_HASH_ALGORITHM_IDS: readonly string[] = HASH_ALGORITHMS.map(
  (algo): string => algo.id
)

export function getHashAlgorithmById(id: string): HashAlgorithm {
  return (
    HASH_ALGORITHMS.find((algo): boolean => algo.id === id) ??
    HASH_ALGORITHMS.find((algo): boolean => algo.id === 'sha256') ??
    HASH_ALGORITHMS[0]
  )
}

export function getHashCategoryLabel(category: HashCategory): string {
  return HASH_CATEGORIES.find((entry): boolean => entry.id === category)?.label ?? category
}

export function encodeInputBytes(
  text: string,
  encoding: TextInputEncoding
): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  if (encoding === 'utf8') {
    return { ok: true, bytes: textEncoder.encode(text) }
  }
  const compact = text.replace(/\s+/g, '')
  if (compact.length === 0) {
    return { ok: true, bytes: new Uint8Array(0) }
  }
  const hasPrefix = /^0x/i.test(compact)
  const normalized = hasPrefix ? compact.slice(2) : compact
  if (normalized.length === 0) {
    return { ok: false, error: 'Hex input requires hexadecimal digits after 0x prefix.' }
  }
  if (/[^0-9a-fA-F]/.test(normalized)) {
    return { ok: false, error: 'Hex input contains non-hexadecimal characters (0-9, a-f only).' }
  }
  if (normalized.length % 2 !== 0) {
    return { ok: false, error: 'Hex input must contain an even number of hexadecimal digits.' }
  }
  return { ok: true, bytes: hexToBytes(normalized.toLowerCase()) }
}

export function formatDigestHex(hex: string, format: DigestOutputFormat): string {
  if (!hex) {
    return ''
  }
  if (format === 'hex-lower') {
    return hex.toLowerCase()
  }
  if (format === 'hex-upper') {
    return hex.toUpperCase()
  }
  return bytesToBase64(hexToBytes(hex.toLowerCase()), true)
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }
  if (bytes < 1024) {
    return `${Math.trunc(bytes)} B`
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`
}

export function verifyDigestMatch(
  entry: HashDigestEntry | undefined,
  format: DigestOutputFormat,
  candidate: string
): 'idle' | 'match' | 'mismatch' {
  const trimmed = candidate.trim()
  if (!trimmed || !entry?.hex) {
    return 'idle'
  }
  const normalizedHex = entry.hex.toLowerCase()
  const formattedCurrent = formatDigestHex(normalizedHex, format)
  if (
    trimmed === formattedCurrent ||
    trimmed.toLowerCase() === normalizedHex ||
    trimmed === formatDigestHex(normalizedHex, 'base64') ||
    (entry.encoded !== undefined && trimmed === entry.encoded)
  ) {
    return 'match'
  }
  return 'mismatch'
}
