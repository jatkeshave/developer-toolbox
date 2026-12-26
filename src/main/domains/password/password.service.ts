import type { PasswordBreachRangeResult } from '@shared/ipc/domains/password.ipc'

export const HIBP_RANGE_PREFIX_RE = /^[0-9A-F]{5}$/
export const DEFAULT_HIBP_TIMEOUT_MS = 8_000
const HIBP_SUFFIX_RE = /^[0-9A-F]+$/
const HIBP_COUNT_RE = /^\d+$/

export function parseHibpRangeBody(body: string): Record<string, number> {
  const entries: Record<string, number> = {}

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue

    const sepIndex = line.indexOf(':')
    if (sepIndex <= 0 || sepIndex !== line.lastIndexOf(':')) continue

    const suffix = line.slice(0, sepIndex).trim().toUpperCase()
    const rawCount = line.slice(sepIndex + 1).trim()
    if (!HIBP_SUFFIX_RE.test(suffix) || !HIBP_COUNT_RE.test(rawCount)) continue

    const count = Number.parseInt(rawCount, 10)
    if (!Number.isSafeInteger(count) || count <= 0) continue

    entries[suffix] = count
  }

  return entries
}

export interface PasswordBreachServiceOptions {
  fetchFn?: typeof fetch
  timeoutMs?: number
}

export class PasswordBreachService {
  private readonly fetchFn: typeof fetch
  private readonly timeoutMs: number

  constructor(options: PasswordBreachServiceOptions = {}) {
    this.fetchFn = options.fetchFn ?? globalThis.fetch
    this.timeoutMs = options.timeoutMs ?? DEFAULT_HIBP_TIMEOUT_MS
  }

  async checkRange(prefix: string): Promise<PasswordBreachRangeResult> {
    if (typeof prefix !== 'string' || !HIBP_RANGE_PREFIX_RE.test(prefix)) {
      return {
        ok: false,
        prefix: typeof prefix === 'string' ? prefix : '',
        offline: false,
        error: 'Invalid SHA-1 prefix: expected 5 uppercase hex characters.'
      }
    }

    try {
      const response = await this.fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
        method: 'GET',
        headers: {
          'Add-Padding': 'true',
          'User-Agent': 'Developer-Toolbox'
        },
        signal: AbortSignal.timeout(this.timeoutMs)
      })

      if (!response.ok) {
        return {
          ok: false,
          prefix,
          offline: false,
          error: `HIBP range request failed with HTTP ${response.status}.`
        }
      }

      const body = await response.text()
      return {
        ok: true,
        prefix,
        entries: parseHibpRangeBody(body)
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to reach Have I Been Pwned service.'
      return {
        ok: false,
        prefix,
        offline: true,
        error: message
      }
    }
  }
}
