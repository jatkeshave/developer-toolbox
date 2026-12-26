import { describe, expect, it } from 'vitest'
import { EFF_LARGE_WORDLIST, EFF_WORDLIST_SIZE } from './eff-wordlist'
import {
  ALL_SPECIAL_CHARS,
  DEFAULT_AMBIGUOUS_CHARS,
  DEFAULT_ENABLED_SPECIAL_CHARS,
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PRONOUNCEABLE_OPTIONS,
  DEFAULT_RANDOM_OPTIONS,
  classifySecretCharacters,
  countValidClassEnforcedPermutations,
  formatTimeToGuess,
  generatePassphrase,
  generatePronounceablePassword,
  generateRandomPassword,
  generateSixWordBackupCode,
  getActiveRandomClassPools,
  groupIntoBlocksOfFour,
  log2BigInt,
  randomIntUnbiased,
  shuffleInPlace
} from './generator'
import {
  BUILTIN_PROFILES,
  PROFILE_STORAGE_KEY,
  createCustomProfile,
  deleteCustomProfile,
  loadCustomProfiles,
  saveCustomProfiles
} from './profiles'
import { generateQrSvg } from './qr'
import type { ProfileStorageAdapter, RandomGeneratorOptions } from './types'

function createSequenceRng(values: number[]): () => number {
  let index = 0
  return () => {
    const value = values[index % values.length]
    index += 1
    return value
  }
}

function createMemoryStorage(): ProfileStorageAdapter & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    }
  }
}

describe('generator constants and EFF wordlist integrity', () => {
  it('defines Stitch v2 canonical character sets and defaults', () => {
    expect(ALL_SPECIAL_CHARS.length).toBe(32)
    expect(new Set(ALL_SPECIAL_CHARS).size).toBe(32)
    expect(DEFAULT_ENABLED_SPECIAL_CHARS.length).toBe(25)
    for (const omitted of ['"', "'", '\\', '`', '|', '<', '>']) {
      expect(DEFAULT_ENABLED_SPECIAL_CHARS).not.toContain(omitted)
    }
    expect(DEFAULT_AMBIGUOUS_CHARS).toBe('0O1li8Bo')
    expect(DEFAULT_RANDOM_OPTIONS.length).toBe(14)
    expect(DEFAULT_RANDOM_OPTIONS.excludeAmbiguous).toBe(true)
    expect(DEFAULT_RANDOM_OPTIONS.enforceAllSelected).toBe(true)
    expect(DEFAULT_PRONOUNCEABLE_OPTIONS.length).toBe(12)
    expect(DEFAULT_PASSPHRASE_OPTIONS.wordCount).toBe(6)
  })

  it('contains 7,776 unique lowercase EFF Diceware words', () => {
    expect(EFF_WORDLIST_SIZE).toBe(7776)
    expect(EFF_LARGE_WORDLIST.length).toBe(7776)
    expect(new Set(EFF_LARGE_WORDLIST).size).toBe(7776)
    expect(EFF_LARGE_WORDLIST[0]).toBe('abacus')
    expect(EFF_LARGE_WORDLIST[EFF_WORDLIST_SIZE - 1]).toBe('zoom')
    for (const word of EFF_LARGE_WORDLIST) {
      expect(word).toBe(word.toLowerCase())
      expect(/^[a-z-]+$/.test(word)).toBe(true)
    }
  })
})

describe('randomIntUnbiased and shuffleInPlace', () => {
  it('rejects invalid bounds strictly', () => {
    expect(() => randomIntUnbiased(0)).toThrow(RangeError)
    expect(() => randomIntUnbiased(-5)).toThrow(RangeError)
    expect(() => randomIntUnbiased(1.5)).toThrow(RangeError)
    expect(() => randomIntUnbiased(Number.NaN)).toThrow(RangeError)
    expect(() => randomIntUnbiased(0x1_0000_0001)).toThrow(RangeError)
  })

  it('returns 0 when max is 1 without consuming randomness', () => {
    let called = false
    expect(
      randomIntUnbiased(1, () => {
        called = true
        return 123
      })
    ).toBe(0)
    expect(called).toBe(false)
  })

  it('applies exact rejection threshold 2^32 - (2^32 % max)', () => {
    const max = 7
    const limit = 0x1_0000_0000 - (0x1_0000_0000 % max)
    // 2^32 % 7 === 4, so limit, limit + 1, limit + 2, 0xffffffff must all be rejected; limit - 1 accepted.
    let calls = 0
    const values = [limit, limit + 1, limit + 2, 0xffffffff, limit - 1]
    const rng = (): number => {
      const value = values[calls]
      calls += 1
      return value
    }
    const result = randomIntUnbiased(max, rng)
    expect(calls).toBe(5)
    expect(result).toBe((limit - 1) % max)
  })

  it('shuffles arrays in place deterministically with injected RNG', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    const shuffled = shuffleInPlace([...items], createSequenceRng([0, 1, 2, 0]))
    expect(shuffled).toHaveLength(5)
    expect([...shuffled].sort()).toEqual(items)
  })

  it('supports default global crypto RNG', () => {
    for (let i = 0; i < 20; i += 1) {
      const value = randomIntUnbiased(7)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(7)
    }
  })
})

describe('pool deduplication and exact entropy math', () => {
  it('deduplicates special chars and filters ambiguous characters', () => {
    const options: RandomGeneratorOptions = {
      ...DEFAULT_RANDOM_OPTIONS,
      enabledSpecialChars: ['!', '!', '@', '@', 'a', '0', 'O'],
      excludeAmbiguous: true
    }
    const pools = getActiveRandomClassPools(options)
    expect(pools.pools.symbols).toEqual(['!', '@', 'a'])
    expect(pools.pools.lowercase).not.toContain('l')
    expect(pools.pools.lowercase).not.toContain('i')
    expect(pools.pools.lowercase).not.toContain('o')
    expect(pools.pools.uppercase).not.toContain('O')
    expect(pools.pools.uppercase).not.toContain('B')
    expect(pools.pools.digits).not.toContain('0')
    expect(pools.pools.digits).not.toContain('1')
    expect(pools.pools.digits).not.toContain('8')
    expect(new Set(pools.combined).size).toBe(pools.poolSize)
    expect(pools.poolSize).toBe(pools.combined.length)
  })

  it('falls back safely when all classes are disabled or empty', () => {
    const options: RandomGeneratorOptions = {
      ...DEFAULT_RANDOM_OPTIONS,
      lowercase: false,
      uppercase: false,
      digits: false,
      symbols: false
    }
    const pools = getActiveRandomClassPools(options)
    expect(pools.usedFallback).toBe(true)
    expect(pools.poolSize).toBeGreaterThanOrEqual(2)

    const result = generateRandomPassword({ ...options, length: 10 })
    expect(Array.from(result.secret).length).toBe(10)
    expect(result.sourceLabel).toContain('fallback')
  })

  it('matches inclusion-exclusion and BigInt DP on small exact spaces', () => {
    // 2 classes of size 2 and 3, length 3, mins [1, 1]:
    // Total = 5^3 = 125; exclude class0 = 3^3 = 27; exclude class1 = 2^3 = 8 => 90
    expect(countValidClassEnforcedPermutations(3, [2, 3], [1, 1])).toBe(90n)
    // Length 3, mins [2, 1]: C(3,2) * 2^2 * 3^1 = 36
    expect(countValidClassEnforcedPermutations(3, [2, 3], [2, 1])).toBe(36n)
    // Invalid cases return 0n
    expect(countValidClassEnforcedPermutations(2, [2, 3], [2, 1])).toBe(0n)
    expect(countValidClassEnforcedPermutations(3, [], [])).toBe(0n)
    expect(countValidClassEnforcedPermutations(3, [0, 3], [1, 1])).toBe(0n)
  })

  it('computes log2BigInt accurately across tiny and huge values', () => {
    expect(log2BigInt(0n)).toBe(0)
    expect(log2BigInt(1n)).toBe(0)
    expect(log2BigInt(8n)).toBe(3)
    expect(log2BigInt(10n)).toBeCloseTo(Math.log2(10), 10)
    expect(log2BigInt(1n << 2000n)).toBeCloseTo(2000, 10)
  })

  it('reports strictly lower entropy for short class-enforced passwords than uniform L * log2(R)', () => {
    const base: RandomGeneratorOptions = {
      ...DEFAULT_RANDOM_OPTIONS,
      length: 4,
      enforceAllSelected: true
    }
    const enforced = generateRandomPassword(base)
    const uniform = generateRandomPassword({ ...base, enforceAllSelected: false })
    expect(enforced.entropyBits).toBeLessThan(uniform.entropyBits)
    expect(uniform.entropyBits).toBeCloseTo(4 * Math.log2(uniform.effectivePoolSize), 10)
  })
})

describe('generateRandomPassword', () => {
  it('enforces selected character classes and minimums across 160 iterations', () => {
    const options: RandomGeneratorOptions = {
      ...DEFAULT_RANDOM_OPTIONS,
      length: 14,
      minLowercase: 2,
      minUppercase: 2,
      minDigits: 2,
      minSymbols: 2,
      excludeAmbiguous: true,
      enforceAllSelected: true
    }
    const ambiguous = new Set(DEFAULT_AMBIGUOUS_CHARS)
    const symbols = new Set(DEFAULT_ENABLED_SPECIAL_CHARS)

    for (let i = 0; i < 160; i += 1) {
      const result = generateRandomPassword(options)
      const chars = Array.from(result.secret)
      expect(chars.length).toBe(14)

      let lower = 0
      let upper = 0
      let digit = 0
      let symbol = 0
      for (const ch of chars) {
        expect(ambiguous.has(ch)).toBe(false)
        if (/^[a-z]$/.test(ch)) lower += 1
        else if (/^[A-Z]$/.test(ch)) upper += 1
        else if (/^[0-9]$/.test(ch)) digit += 1
        else if (symbols.has(ch)) symbol += 1
      }
      expect(lower).toBeGreaterThanOrEqual(2)
      expect(upper).toBeGreaterThanOrEqual(2)
      expect(digit).toBeGreaterThanOrEqual(2)
      expect(symbol).toBeGreaterThanOrEqual(2)
    }
  })

  it('clamps out-of-range lengths and balances oversized minimums', () => {
    const tooShort = generateRandomPassword({
      ...DEFAULT_RANDOM_OPTIONS,
      length: 1,
      minLowercase: 3,
      minUppercase: 3,
      minDigits: 3,
      minSymbols: 3
    })
    expect(Array.from(tooShort.secret).length).toBe(4)

    const tooLong = generateRandomPassword({ ...DEFAULT_RANDOM_OPTIONS, length: 999 })
    expect(Array.from(tooLong.secret).length).toBe(256)
    expect(tooLong.entropyBits).toBeGreaterThan(1000)

    const nanLength = generateRandomPassword({ ...DEFAULT_RANDOM_OPTIONS, length: Number.NaN })
    expect(Array.from(nanLength.secret).length).toBe(4)
  })
})

describe('generatePronounceablePassword', () => {
  it('generates exact length with exact combinatorial entropy', () => {
    const even = generatePronounceablePassword({
      length: 12,
      mixedCase: true,
      includeDigits: true,
      leadingSymbol: true
    })
    expect(even.secret.length).toBe(12)
    expect(/^[!@#$%&*?]/.test(even.secret)).toBe(true)
    expect(/\d{2}$/.test(even.secret)).toBe(true)
    // 1 leading symbol (8) + 4 syllables (90 * 2) + 1 trailing consonant (18 * 2) + 2 digits (100)
    const expectedEvenBits =
      Math.log2(8) + 4 * (Math.log2(90) + 1) + (Math.log2(18) + 1) + Math.log2(100)
    expect(even.entropyBits).toBeCloseTo(expectedEvenBits, 10)

    const plain = generatePronounceablePassword({
      length: 8,
      mixedCase: false,
      includeDigits: false,
      leadingSymbol: false
    })
    expect(plain.secret.length).toBe(8)
    expect(/^[a-z]{8}$/.test(plain.secret)).toBe(true)
    expect(plain.entropyBits).toBeCloseTo(4 * Math.log2(90), 10)
  })

  it('clamps pronounceable length between 6 and 32', () => {
    expect(
      generatePronounceablePassword({ ...DEFAULT_PRONOUNCEABLE_OPTIONS, length: 2 }).secret.length
    ).toBe(6)
    expect(
      generatePronounceablePassword({ ...DEFAULT_PRONOUNCEABLE_OPTIONS, length: 80 }).secret.length
    ).toBe(32)
  })
})

describe('generatePassphrase and backup codes', () => {
  it('computes exact EFF Diceware entropy for every option combination', () => {
    const baseBits = 6 * Math.log2(7776)

    const plain = generatePassphrase({
      wordCount: 6,
      separator: '-',
      capitalize: false,
      includeNumber: false
    })
    expect(plain.secret.split('-')).toHaveLength(6)
    expect(plain.entropyBits).toBeCloseTo(baseBits, 10)

    // Deterministic title-casing adds 0 bits
    const capped = generatePassphrase({
      wordCount: 6,
      separator: '-',
      capitalize: true,
      includeNumber: false
    })
    expect(capped.entropyBits).toBeCloseTo(baseBits, 10)
    for (const part of capped.secret.split('-')) {
      expect(part[0]).toBe(part[0].toUpperCase())
    }

    // includeNumber adds log2(10) + log2(W)
    const withNum = generatePassphrase({
      wordCount: 6,
      separator: '-',
      capitalize: false,
      includeNumber: true
    })
    expect(withNum.entropyBits).toBeCloseTo(baseBits + Math.log2(10) + Math.log2(6), 10)
    expect(withNum.secret.split('-').some((part) => /\d$/.test(part))).toBe(true)

    // separator === 'digit' adds log2(10)
    const digitSep = generatePassphrase({
      wordCount: 6,
      separator: 'digit',
      capitalize: false,
      includeNumber: false
    })
    expect(digitSep.entropyBits).toBeCloseTo(baseBits + Math.log2(10), 10)
    expect(/\d/.test(digitSep.secret)).toBe(true)
  })

  it('clamps wordCount between 3 and 20 and generates 6-word backup codes', () => {
    const shortPhrase = generatePassphrase({
      ...DEFAULT_PASSPHRASE_OPTIONS,
      wordCount: 1,
      includeNumber: false
    })
    expect(shortPhrase.secret.split('-')).toHaveLength(3)
    const longPhrase = generatePassphrase({
      ...DEFAULT_PASSPHRASE_OPTIONS,
      wordCount: 99,
      includeNumber: false
    })
    expect(longPhrase.secret.split('-')).toHaveLength(20)

    const backup = generateSixWordBackupCode()
    expect(backup.split('-')).toHaveLength(6)
    for (const word of backup.split('-')) {
      expect(EFF_LARGE_WORDLIST).toContain(word)
    }
  })
})

describe('formatting and helper utilities', () => {
  it('formats time to guess across orders of magnitude', () => {
    expect(formatTimeToGuess(0)).toBe('< 1 ms')
    expect(formatTimeToGuess(25)).toBe('< 1 ms')
    expect(formatTimeToGuess(35)).toContain('ms')
    expect(formatTimeToGuess(40)).toContain('sec')
    expect(formatTimeToGuess(45)).toContain('min')
    expect(formatTimeToGuess(50)).toContain('hour')
    expect(formatTimeToGuess(55)).toContain('day')
    expect(formatTimeToGuess(60)).toContain('month')
    expect(formatTimeToGuess(64)).toContain('year')
    expect(formatTimeToGuess(74)).toContain('thousand years')
    expect(formatTimeToGuess(84)).toContain('million years')
    expect(formatTimeToGuess(94)).toContain('billion years')
    expect(formatTimeToGuess(104)).toContain('trillion years')
    expect(formatTimeToGuess(256)).toMatch(/^10\^\d+ years$/)
  })

  it('classifies secret characters and groups into blocks of four', () => {
    expect(classifySecretCharacters('a1! ')).toEqual([
      { char: 'a', kind: 'letter' },
      { char: '1', kind: 'digit' },
      { char: '!', kind: 'symbol' },
      { char: ' ', kind: 'separator' }
    ])
    expect(groupIntoBlocksOfFour('abcdefghij')).toEqual(['abcd', 'efgh', 'ij'])
    expect(groupIntoBlocksOfFour('')).toEqual([])
  })
})

describe('profiles persistence and validation', () => {
  it('provides Stitch v2 built-in profiles and validates custom profiles', () => {
    expect(BUILTIN_PROFILES.map((p) => p.name)).toEqual([
      'Default (14 chars)',
      'Online Banking',
      'Wi-Fi Key',
      'Work'
    ])

    const storage = createMemoryStorage()
    const randomProfile = createCustomProfile(
      'API Key',
      { subMode: 'random', random: { ...DEFAULT_RANDOM_OPTIONS, length: 24 } },
      'custom-api'
    )
    const pronProfile = createCustomProfile(
      'Friendly',
      { subMode: 'pronounceable', pronounceable: { ...DEFAULT_PRONOUNCEABLE_OPTIONS } },
      'custom-friendly'
    )
    const passProfile = createCustomProfile(
      'Phrase',
      { subMode: 'diceware', passphrase: { ...DEFAULT_PASSPHRASE_OPTIONS } },
      'custom-phrase'
    )

    saveCustomProfiles(storage, [...BUILTIN_PROFILES, randomProfile, pronProfile, passProfile])
    const loaded = loadCustomProfiles(storage)
    expect(loaded).toHaveLength(3)
    expect(loaded.map((p) => p.id)).toEqual(['custom-api', 'custom-friendly', 'custom-phrase'])

    const afterDelete = deleteCustomProfile(storage, 'custom-friendly')
    expect(afterDelete.map((p) => p.id)).toEqual(['custom-api', 'custom-phrase'])

    expect(() =>
      createCustomProfile('   ', { subMode: 'random', random: DEFAULT_RANDOM_OPTIONS })
    ).toThrow()
    expect(() => createCustomProfile('Bad', { subMode: 'random' })).toThrow()
  })

  it('handles corrupt or invalid storage payloads defensively', () => {
    const storage = createMemoryStorage()
    storage.data.set(PROFILE_STORAGE_KEY, '{not json')
    expect(loadCustomProfiles(storage)).toEqual([])

    storage.data.set(PROFILE_STORAGE_KEY, JSON.stringify({ not: 'array' }))
    expect(loadCustomProfiles(storage)).toEqual([])

    storage.data.set(
      PROFILE_STORAGE_KEY,
      JSON.stringify([
        null,
        { id: '', name: 'Bad', subMode: 'random', random: DEFAULT_RANDOM_OPTIONS },
        { id: 'x', name: 'BadMode', subMode: 'unknown' },
        { id: 'y', name: 'BadRandom', subMode: 'random', random: { length: 2 } },
        { id: 'z', name: 'BadPron', subMode: 'pronounceable', pronounceable: { length: 2 } },
        { id: 'w', name: 'BadPhrase', subMode: 'diceware', passphrase: { wordCount: 999 } }
      ])
    )
    expect(loadCustomProfiles(storage)).toEqual([])

    const throwingStorage: ProfileStorageAdapter = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {}
    }
    expect(loadCustomProfiles(throwingStorage)).toEqual([])
  })
})

describe('generateQrSvg', () => {
  it('generates a valid SVG string and rejects empty text', async () => {
    const svg = await generateQrSvg('correct-horse-battery-staple')
    expect(svg).toContain('<svg')
    expect(svg).toContain('</svg>')
    await expect(generateQrSvg('')).rejects.toThrow()
  })
})
