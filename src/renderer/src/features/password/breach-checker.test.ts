import { describe, expect, it, vi } from 'vitest'
import {
  BreachChecker,
  DEFAULT_PREFIX_CACHE_CAPACITY,
  PrefixLruCache,
  computeSha1HexUpper,
  splitSha1KAnonymity
} from './breach-checker'
import type { BreachRangeFetcher } from './types'

describe('SHA-1 hashing and k-anonymity split', () => {
  it('hashes "password" to the canonical HIBP vector', async () => {
    const digest = await computeSha1HexUpper('password')
    expect(digest).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8')
    const { prefix, suffix } = splitSha1KAnonymity(digest)
    expect(prefix).toBe('5BAA6')
    expect(suffix).toBe('1E4C9B93F3F0682250B6CF8331B7EE68FD8')
  })

  it('normalizes input to NFC before SHA-1 hashing', async () => {
    const composed = await computeSha1HexUpper('café')
    const decomposed = await computeSha1HexUpper('cafe\u0301')
    expect(composed).toBe(decomposed)
  })

  it('rejects malformed SHA-1 hex strings', () => {
    expect(() => splitSha1KAnonymity('5BAA6')).toThrow()
    expect(() => splitSha1KAnonymity('Z'.repeat(40))).toThrow()
  })
})

describe('PrefixLruCache', () => {
  it('enforces 5-char prefix keys and evicts LRU entries at capacity 128', () => {
    expect(DEFAULT_PREFIX_CACHE_CAPACITY).toBe(128)
    expect(() => new PrefixLruCache(0)).toThrow(RangeError)

    const cache = new PrefixLruCache(128)
    expect(() => cache.get('5BAA61')).toThrow()
    expect(() => cache.set('INVALID', { ABC: 1 })).toThrow()

    for (let i = 0; i < 128; i += 1) {
      const prefix = i.toString(16).toUpperCase().padStart(5, '0')
      cache.set(prefix, { '1E4C9B93F3F0682250B6CF8331B7EE68FD8': i + 1 })
    }
    expect(cache.size).toBe(128)

    // Touch 00000 so it becomes MRU; 00001 should be evicted next.
    expect(cache.get('00000')).toBeDefined()
    cache.set('ABCDE', { AAAA: 5 })
    expect(cache.size).toBe(128)
    expect(cache.get('00000')).toBeDefined()
    expect(cache.get('00001')).toBeUndefined()
    expect(cache.get('ABCDE')).toEqual({ AAAA: 5 })

    cache.clear()
    expect(cache.size).toBe(0)
  })

  it('strips zero-count Add-Padding entries and uppercases suffixes', () => {
    const cache = new PrefixLruCache(4)
    cache.set('5baa6', {
      '1e4c9b93f3f0682250b6cf8331b7ee68fd8': 9545824,
      aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: 0,
      '': 10,
      bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb: -3
    })
    expect(cache.get('5BAA6')).toEqual({
      '1E4C9B93F3F0682250B6CF8331B7EE68FD8': 9545824
    })
  })
})

describe('BreachChecker', () => {
  it('returns idle for empty input without calling fetcher', async () => {
    const fetcher = vi.fn<BreachRangeFetcher>()
    const checker = new BreachChecker(fetcher)
    expect(await checker.check('')).toEqual({ status: 'idle' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('detects compromised password, ignores 0-count padding, and hits LRU cache', async () => {
    const fetcher = vi.fn<BreachRangeFetcher>().mockResolvedValue({
      ok: true,
      prefix: '5BAA6',
      entries: {
        '1e4c9b93f3f0682250b6cf8331b7ee68fd8': 3303003,
        '00000000000000000000000000000000000': 0
      }
    })
    const checker = new BreachChecker(fetcher)

    const first = await checker.check('password')
    expect(first).toEqual({
      status: 'compromised',
      prefix: '5BAA6',
      breachCount: 3303003
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledWith('5BAA6', undefined)

    // Second call uses cache
    const second = await checker.check('password')
    expect(second).toEqual(first)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('returns clear when suffix is missing or only has 0-count padding', async () => {
    const fetcher = vi.fn<BreachRangeFetcher>().mockResolvedValue({
      ok: true,
      prefix: '5BAA6',
      entries: {
        '1E4C9B93F3F0682250B6CF8331B7EE68FD8': 0
      }
    })
    const checker = new BreachChecker(fetcher)
    const result = await checker.check('password')
    expect(result).toEqual({
      status: 'clear',
      prefix: '5BAA6',
      breachCount: 0
    })
  })

  it('handles AbortSignal cancellation before and after fetch', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetcher = vi.fn<BreachRangeFetcher>()
    const checker = new BreachChecker(fetcher)
    const abortedBefore = await checker.check('password', controller.signal)
    expect(abortedBefore.status).toBe('idle')
    expect(fetcher).not.toHaveBeenCalled()

    const inFlightController = new AbortController()
    const slowFetcher = vi.fn<BreachRangeFetcher>(async (prefix) => {
      inFlightController.abort()
      return { ok: true, prefix, entries: {} }
    })
    const slowChecker = new BreachChecker(slowFetcher)
    const abortedAfter = await slowChecker.check('password', inFlightController.signal)
    expect(abortedAfter.status).toBe('idle')
  })

  it('degrades gracefully on offline responses, HTTP errors, and thrown errors', async () => {
    const offlineFetcher = vi.fn<BreachRangeFetcher>().mockResolvedValue({
      ok: false,
      prefix: '5BAA6',
      offline: true,
      error: 'Network unreachable'
    })
    expect(await new BreachChecker(offlineFetcher).check('password')).toEqual({
      status: 'offline',
      prefix: '5BAA6',
      message: 'Network unreachable'
    })

    const errorFetcher = vi.fn<BreachRangeFetcher>().mockResolvedValue({
      ok: false,
      prefix: '5BAA6',
      offline: false,
      error: 'HTTP 500'
    })
    expect(await new BreachChecker(errorFetcher).check('password')).toEqual({
      status: 'error',
      prefix: '5BAA6',
      message: 'HTTP 500'
    })

    const throwingFetcher = vi.fn<BreachRangeFetcher>().mockRejectedValue(new Error('ETIMEDOUT'))
    expect(await new BreachChecker(throwingFetcher).check('password')).toEqual({
      status: 'offline',
      prefix: '5BAA6',
      message: 'ETIMEDOUT'
    })
  })
})
