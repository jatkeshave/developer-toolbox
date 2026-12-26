import { createSHA1 } from 'hash-wasm'
import type { BreachCheckResult, BreachRangeFetcher } from './types'

export const DEFAULT_PREFIX_CACHE_CAPACITY = 128

const PREFIX_REGEX = /^[0-9A-F]{5}$/
const SHA1_HEX_REGEX = /^[0-9A-F]{40}$/
const textEncoder = new TextEncoder()

export async function computeSha1HexUpper(rawInput: string): Promise<string> {
  const normalized = rawInput.normalize('NFC')
  const bytes = textEncoder.encode(normalized)
  try {
    const hasher = await createSHA1()
    hasher.init()
    hasher.update(bytes)
    return hasher.digest('hex').toUpperCase()
  } finally {
    bytes.fill(0)
  }
}

export function splitSha1KAnonymity(sha1Hex: string): { prefix: string; suffix: string } {
  const normalized = sha1Hex.trim().toUpperCase()
  if (!SHA1_HEX_REGEX.test(normalized)) {
    throw new Error('Expected a 40-character hexadecimal SHA-1 digest')
  }
  return {
    prefix: normalized.slice(0, 5),
    suffix: normalized.slice(5)
  }
}

function normalizeRangeEntries(entries: Record<string, number>): Record<string, number> {
  const normalized: Record<string, number> = {}
  for (const [rawSuffix, count] of Object.entries(entries)) {
    if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) {
      continue
    }
    const suffix = rawSuffix.trim().toUpperCase()
    if (suffix.length === 0) {
      continue
    }
    normalized[suffix] = Math.floor(count)
  }
  return normalized
}

export class PrefixLruCache {
  private readonly maxEntries: number
  private readonly store = new Map<string, Record<string, number>>()

  constructor(maxEntries: number = DEFAULT_PREFIX_CACHE_CAPACITY) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError('Cache capacity must be a positive integer')
    }
    this.maxEntries = maxEntries
  }

  get size(): number {
    return this.store.size
  }

  get(prefix: string): Record<string, number> | undefined {
    const normalizedPrefix = prefix.trim().toUpperCase()
    if (!PREFIX_REGEX.test(normalizedPrefix)) {
      throw new Error('Cache key must be a 5-character uppercase hex SHA-1 prefix')
    }
    const hit = this.store.get(normalizedPrefix)
    if (!hit) {
      return undefined
    }
    this.store.delete(normalizedPrefix)
    this.store.set(normalizedPrefix, hit)
    return hit
  }

  set(prefix: string, entries: Record<string, number>): void {
    const normalizedPrefix = prefix.trim().toUpperCase()
    if (!PREFIX_REGEX.test(normalizedPrefix)) {
      throw new Error('Cache key must be a 5-character uppercase hex SHA-1 prefix')
    }
    const sanitized = normalizeRangeEntries(entries)
    if (this.store.has(normalizedPrefix)) {
      this.store.delete(normalizedPrefix)
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey)
      }
    }
    this.store.set(normalizedPrefix, sanitized)
  }

  clear(): void {
    this.store.clear()
  }
}

export interface BreachCheckerOptions {
  cacheCapacity?: number
  cache?: PrefixLruCache
}

export class BreachChecker {
  private readonly fetcher: BreachRangeFetcher
  readonly cache: PrefixLruCache

  constructor(fetcher: BreachRangeFetcher, options: BreachCheckerOptions = {}) {
    this.fetcher = fetcher
    this.cache =
      options.cache ?? new PrefixLruCache(options.cacheCapacity ?? DEFAULT_PREFIX_CACHE_CAPACITY)
  }

  async check(rawPassword: string, signal?: AbortSignal): Promise<BreachCheckResult> {
    if (signal?.aborted) {
      return { status: 'idle', message: 'Check cancelled' }
    }
    if (rawPassword.length === 0) {
      return { status: 'idle' }
    }

    const sha1Hex = await computeSha1HexUpper(rawPassword)
    if (signal?.aborted) {
      return { status: 'idle', message: 'Check cancelled' }
    }

    const { prefix, suffix } = splitSha1KAnonymity(sha1Hex)
    let entries = this.cache.get(prefix)

    if (!entries) {
      let response
      try {
        response = await this.fetcher(prefix, signal)
      } catch (error) {
        if (signal?.aborted) {
          return { status: 'idle', prefix, message: 'Check cancelled' }
        }
        return {
          status: 'offline',
          prefix,
          message: error instanceof Error ? error.message : 'Unable to reach breach service'
        }
      }

      if (signal?.aborted) {
        return { status: 'idle', prefix, message: 'Check cancelled' }
      }

      if (!response.ok) {
        return {
          status: response.offline ? 'offline' : 'error',
          prefix,
          message: response.error
        }
      }

      entries = normalizeRangeEntries(response.entries)
      this.cache.set(prefix, entries)
    }

    const breachCount = entries[suffix] ?? 0
    if (breachCount > 0) {
      return {
        status: 'compromised',
        prefix,
        breachCount
      }
    }

    return {
      status: 'clear',
      prefix,
      breachCount: 0
    }
  }
}
