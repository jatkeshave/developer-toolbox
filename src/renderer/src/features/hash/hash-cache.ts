import { DEFAULT_HASH_OPTIONS, getHashAlgorithmById } from './algorithms'
import type {
  HashAlgorithm,
  HashComputeOptions,
  HashDigestEntry,
  HashSessionSnapshot,
  HashSourceDescriptor
} from './types'

export const MAX_CACHE_ENTRIES = 2048

const HMAC_UNSUPPORTED_REASON = 'HMAC is not supported for this checksum or KDF'

const digestCache = new Map<string, HashDigestEntry>()
const fileCacheIds = new WeakMap<File, number>()
let nextFileId = 1

function createDefaultSessionSnapshot(): HashSessionSnapshot {
  return {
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
  }
}

let sessionSnapshot: HashSessionSnapshot = createDefaultSessionSnapshot()

export function getSourceCacheId(source: HashSourceDescriptor): string {
  if (source.kind === 'text') {
    return `text:${source.encoding}:${source.text}`
  }

  let fileId = fileCacheIds.get(source.file)
  if (fileId === undefined) {
    fileId = nextFileId
    nextFileId += 1
    fileCacheIds.set(source.file, fileId)
  }

  const lastModified = source.file.lastModified ?? 0
  return `file:${fileId}:${source.file.name}:${source.file.size}:${lastModified}`
}

export function getAlgorithmOptionsKey(
  algorithm: HashAlgorithm,
  options?: HashComputeOptions
): string {
  const parts: Array<string | number | boolean> = []

  if (algorithm.supportsHmac) {
    const hmacEnabled = Boolean(options?.hmacEnabled)
    parts.push('hmac', hmacEnabled)
    if (hmacEnabled) {
      parts.push(
        options?.hmacKeyEncoding ?? DEFAULT_HASH_OPTIONS.hmacKeyEncoding,
        options?.hmacKey ?? DEFAULT_HASH_OPTIONS.hmacKey
      )
    }
  }

  switch (algorithm.paramKind) {
    case 'xof-bytes':
      parts.push('xof', options?.xofOutputBytes ?? DEFAULT_HASH_OPTIONS.xofOutputBytes)
      break
    case 'xxhash-seed':
      parts.push('seed', options?.xxhashSeed ?? DEFAULT_HASH_OPTIONS.xxhashSeed)
      break
    case 'argon2':
      parts.push(
        'argon2',
        options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt,
        options?.argon2Iterations ?? DEFAULT_HASH_OPTIONS.argon2Iterations,
        options?.argon2MemoryKiB ?? DEFAULT_HASH_OPTIONS.argon2MemoryKiB,
        options?.argon2Parallelism ?? DEFAULT_HASH_OPTIONS.argon2Parallelism,
        options?.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength
      )
      break
    case 'bcrypt':
      parts.push(
        'bcrypt',
        options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt,
        options?.bcryptCost ?? DEFAULT_HASH_OPTIONS.bcryptCost
      )
      break
    case 'scrypt':
      parts.push(
        'scrypt',
        options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt,
        options?.scryptCostN ?? DEFAULT_HASH_OPTIONS.scryptCostN,
        options?.scryptBlockSizeR ?? DEFAULT_HASH_OPTIONS.scryptBlockSizeR,
        options?.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength
      )
      break
    case 'pbkdf2':
      parts.push(
        'pbkdf2',
        options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt,
        options?.pbkdf2Iterations ?? DEFAULT_HASH_OPTIONS.pbkdf2Iterations,
        options?.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength
      )
      break
    case 'hkdf':
      parts.push(
        'hkdf',
        options?.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt,
        options?.hkdfInfo ?? DEFAULT_HASH_OPTIONS.hkdfInfo,
        options?.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength
      )
      break
    default:
      break
  }

  return parts.length === 0 ? 'default' : JSON.stringify(parts)
}

function buildCacheKey(
  sourceId: string,
  algorithm: HashAlgorithm,
  options?: HashComputeOptions
): string {
  return `${sourceId}\0${algorithm.id}\0${getAlgorithmOptionsKey(algorithm, options)}`
}

function getLruEntry(cacheKey: string): HashDigestEntry | undefined {
  const existing = digestCache.get(cacheKey)
  if (!existing) {
    return undefined
  }
  digestCache.delete(cacheKey)
  digestCache.set(cacheKey, existing)
  return existing
}

function setLruEntry(cacheKey: string, entry: HashDigestEntry): void {
  if (digestCache.has(cacheKey)) {
    digestCache.delete(cacheKey)
  } else if (digestCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = digestCache.keys().next().value
    if (oldestKey !== undefined) {
      digestCache.delete(oldestKey)
    }
  }
  digestCache.set(cacheKey, entry)
}

export function getCachedDigests(
  algorithmIds: readonly string[],
  sourceId: string,
  options?: HashComputeOptions
): { cached: Record<string, HashDigestEntry>; missingIds: string[] } {
  const cached: Record<string, HashDigestEntry> = {}
  const missingIds: string[] = []
  const seenMissing = new Set<string>()

  for (const id of algorithmIds) {
    const algorithm = getHashAlgorithmById(id)
    if (options?.hmacEnabled && !algorithm.supportsHmac) {
      cached[algorithm.id] = {
        algorithmId: algorithm.id,
        hex: '',
        hmacApplied: false,
        skippedReason: HMAC_UNSUPPORTED_REASON
      }
      continue
    }

    const cacheKey = buildCacheKey(sourceId, algorithm, options)
    const entry = getLruEntry(cacheKey)
    if (entry) {
      cached[algorithm.id] = { ...entry }
    } else if (!seenMissing.has(algorithm.id)) {
      seenMissing.add(algorithm.id)
      missingIds.push(algorithm.id)
    }
  }

  return { cached, missingIds }
}

export function setCachedDigests(
  entries: Record<string, HashDigestEntry>,
  sourceId: string,
  options?: HashComputeOptions
): void {
  for (const [keyId, entry] of Object.entries(entries)) {
    const algorithm = getHashAlgorithmById(entry.algorithmId || keyId)
    if (options?.hmacEnabled && !algorithm.supportsHmac) {
      continue
    }
    const cacheKey = buildCacheKey(sourceId, algorithm, options)
    setLruEntry(cacheKey, { ...entry })
  }
}

export function clearHashCache(): void {
  digestCache.clear()
}

export function getHashSessionSnapshot(): HashSessionSnapshot {
  return {
    ...sessionSnapshot,
    options: { ...sessionSnapshot.options }
  }
}

export function setHashSessionSnapshot(patch: Partial<HashSessionSnapshot>): HashSessionSnapshot {
  sessionSnapshot = {
    ...sessionSnapshot,
    ...patch,
    options: patch.options
      ? { ...sessionSnapshot.options, ...patch.options }
      : { ...sessionSnapshot.options }
  }
  return getHashSessionSnapshot()
}
