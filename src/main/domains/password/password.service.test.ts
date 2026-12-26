import { describe, expect, it, vi } from 'vitest'
import { PasswordBreachService, parseHibpRangeBody } from './password.service'

describe('parseHibpRangeBody', () => {
  it('normalizes suffixes to uppercase and skips malformed lines and zero-count padding rows', () => {
    const body = [
      '0018a45c4d1def81644b54ab7f969b88d65:1',
      '003D68EB55068C33ACE09247EE4C639306B:0',
      'BADLINE',
      'ZZZZ:5',
      'ABC123:notanumber',
      'ABC123:1:2',
      ':10',
      '   ',
      '1e4c9b93f3f0682250b6cf8331b7ee68fd8:3861493',
      'DEAD:00'
    ].join('\r\n')

    expect(parseHibpRangeBody(body)).toEqual({
      '0018A45C4D1DEF81644B54AB7F969B88D65': 1,
      '1E4C9B93F3F0682250B6CF8331B7EE68FD8': 3861493
    })
  })
})

describe('PasswordBreachService', () => {
  it('rejects invalid SHA-1 prefixes without calling fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    const service = new PasswordBreachService({ fetchFn })

    const invalidInputs = [
      '5baa6',
      '5BAA',
      '5BAA61',
      '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8',
      'password',
      '5BAAZ'
    ]

    for (const input of invalidInputs) {
      const result = await service.checkRange(input)
      expect(result).toEqual({
        ok: false,
        prefix: input,
        offline: false,
        error: 'Invalid SHA-1 prefix: expected 5 uppercase hex characters.'
      })
    }

    const nonStringResult = await service.checkRange(12345 as unknown as string)
    expect(nonStringResult.ok).toBe(false)
    if (!nonStringResult.ok) {
      expect(nonStringResult.prefix).toBe('')
      expect(nonStringResult.offline).toBe(false)
    }

    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('fetches range with Add-Padding header and parses response', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        '1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0\n',
        {
          status: 200
        }
      )
    )
    const service = new PasswordBreachService({ fetchFn, timeoutMs: 2500 })

    const result = await service.checkRange('5BAA6')

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6')
    expect(init?.method).toBe('GET')
    expect(init?.headers).toEqual({
      'Add-Padding': 'true',
      'User-Agent': 'Developer-Toolbox'
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(result).toEqual({
      ok: true,
      prefix: '5BAA6',
      entries: {
        '1E4C9B93F3F0682250B6CF8331B7EE68FD8': 42
      }
    })
  })

  it('returns non-offline error for HTTP error statuses (429/500)', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }))
      .mockResolvedValueOnce(new Response('Internal Error', { status: 500 }))
    const service = new PasswordBreachService({ fetchFn })

    expect(await service.checkRange('5BAA6')).toEqual({
      ok: false,
      prefix: '5BAA6',
      offline: false,
      error: 'HIBP range request failed with HTTP 429.'
    })
    expect(await service.checkRange('5BAA6')).toEqual({
      ok: false,
      prefix: '5BAA6',
      offline: false,
      error: 'HIBP range request failed with HTTP 500.'
    })
  })

  it('returns offline: true on network failure or timeout', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockRejectedValueOnce('unknown error')
    const service = new PasswordBreachService({ fetchFn })

    expect(await service.checkRange('5BAA6')).toEqual({
      ok: false,
      prefix: '5BAA6',
      offline: true,
      error: 'fetch failed'
    })
    expect(await service.checkRange('5BAA6')).toEqual({
      ok: false,
      prefix: '5BAA6',
      offline: true,
      error: 'Unable to reach Have I Been Pwned service.'
    })
  })
})
