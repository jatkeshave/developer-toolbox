import { EFF_LARGE_WORDLIST, EFF_WORDLIST_SIZE } from './eff-wordlist'
import type {
  ClassifiedSecretChar,
  GeneratedSecretResult,
  PassphraseGeneratorOptions,
  PronounceableGeneratorOptions,
  RandomCharClassKey,
  RandomGeneratorOptions,
  RandomSource,
  SecretCharKind
} from './types'

const UINT32_RANGE = 0x1_0000_0000
const DEFAULT_GUESSES_PER_SECOND = 1e11

export const MIN_RANDOM_LENGTH = 4
export const MAX_RANDOM_LENGTH = 256
export const MIN_PRONOUNCEABLE_LENGTH = 6
export const MAX_PRONOUNCEABLE_LENGTH = 32
export const MIN_PASSPHRASE_WORDS = 3
export const MAX_PASSPHRASE_WORDS = 20

export const LOWERCASE_CHARS = 'abcdefghijklmnopqrstuvwxyz'
export const UPPERCASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
export const DIGIT_CHARS = '0123456789'
export const ALL_SPECIAL_CHARS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'

const EXCLUDED_DEFAULT_SPECIAL_CHARS = new Set(['"', "'", '\\', '`', '|', '<', '>'])

export const DEFAULT_ENABLED_SPECIAL_CHARS: readonly string[] = Array.from(
  ALL_SPECIAL_CHARS
).filter((char) => !EXCLUDED_DEFAULT_SPECIAL_CHARS.has(char))

export const DEFAULT_AMBIGUOUS_CHARS = '0O1li8Bo'

const PRONOUNCEABLE_CONSONANTS = Array.from('bcdfghjklmnprstvwz')
const PRONOUNCEABLE_VOWELS = Array.from('aeiou')
const PRONOUNCEABLE_SYMBOLS = Array.from('!@#$%&*?')

export const DEFAULT_RANDOM_OPTIONS: RandomGeneratorOptions = {
  length: 14,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  minLowercase: 1,
  minUppercase: 1,
  minDigits: 1,
  minSymbols: 1,
  enabledSpecialChars: [...DEFAULT_ENABLED_SPECIAL_CHARS],
  excludeAmbiguous: true,
  enforceAllSelected: true
}

export const DEFAULT_PRONOUNCEABLE_OPTIONS: PronounceableGeneratorOptions = {
  length: 12,
  mixedCase: true,
  includeDigits: true,
  leadingSymbol: true
}

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseGeneratorOptions = {
  wordCount: 6,
  separator: '-',
  capitalize: true,
  includeNumber: true
}

const CLASS_ORDER: readonly RandomCharClassKey[] = ['lowercase', 'uppercase', 'digits', 'symbols']

const MIN_KEY_BY_CLASS: Record<
  RandomCharClassKey,
  'minLowercase' | 'minUppercase' | 'minDigits' | 'minSymbols'
> = {
  lowercase: 'minLowercase',
  uppercase: 'minUppercase',
  digits: 'minDigits',
  symbols: 'minSymbols'
}

export interface ActiveRandomClassPools {
  pools: Record<RandomCharClassKey, string[]>
  activeClasses: RandomCharClassKey[]
  combined: string[]
  poolSize: number
  usedFallback: boolean
}

function defaultNextUint32(): number {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Cryptographically secure random number generator is unavailable')
  }
  const buffer = new Uint32Array(1)
  cryptoApi.getRandomValues(buffer)
  return buffer[0]
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min
  }
  const truncated = Math.floor(value)
  if (truncated < min) {
    return min
  }
  if (truncated > max) {
    return max
  }
  return truncated
}

function uniqueCodePoints(chars: Iterable<string>, excluded?: ReadonlySet<string>): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of chars) {
    for (const codePoint of Array.from(item)) {
      if (excluded?.has(codePoint) || seen.has(codePoint)) {
        continue
      }
      seen.add(codePoint)
      result.push(codePoint)
    }
  }
  return result
}

export function randomIntUnbiased(
  max: number,
  nextUint32: RandomSource = defaultNextUint32
): number {
  if (!Number.isInteger(max) || max < 1 || max > UINT32_RANGE) {
    throw new RangeError(`max must be an integer between 1 and ${UINT32_RANGE}`)
  }
  if (max === 1) {
    return 0
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % max)
  for (;;) {
    const candidate = nextUint32() >>> 0
    if (candidate < limit) {
      return candidate % max
    }
  }
}

export function shuffleInPlace<T>(items: T[], nextUint32: RandomSource = defaultNextUint32): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = randomIntUnbiased(i + 1, nextUint32)
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
  return items
}

export function log2BigInt(value: bigint): number {
  if (value <= 0n) {
    return 0
  }
  const binary = value.toString(2)
  const bitLength = binary.length
  const take = Math.min(53, bitLength)
  const topBits = Number.parseInt(binary.slice(0, take), 2)
  const mantissa = topBits / 2 ** (take - 1)
  return bitLength - 1 + Math.log2(mantissa)
}

function bigIntPow(base: bigint, exponent: number): bigint {
  let result = 1n
  let b = base
  let e = exponent
  while (e > 0) {
    if ((e & 1) === 1) {
      result *= b
    }
    e >>= 1
    if (e > 0) {
      b *= b
    }
  }
  return result
}

function buildBinomialTable(n: number): bigint[][] {
  const table: bigint[][] = []
  for (let i = 0; i <= n; i += 1) {
    const row = new Array<bigint>(i + 1).fill(1n)
    for (let j = 1; j < i; j += 1) {
      row[j] = table[i - 1][j - 1] + table[i - 1][j]
    }
    table.push(row)
  }
  return table
}

export function countValidClassEnforcedPermutations(
  length: number,
  classSizes: readonly number[],
  minCounts: readonly number[]
): bigint {
  const k = classSizes.length
  if (k === 0 || length < 0) {
    return 0n
  }

  let requiredSum = 0
  for (let i = 0; i < k; i += 1) {
    if (minCounts[i] > 0 && classSizes[i] <= 0) {
      return 0n
    }
    requiredSum += Math.max(0, minCounts[i])
  }
  if (requiredSum > length) {
    return 0n
  }

  const allAtMostOne = minCounts.every((m) => m <= 1)
  if (allAtMostOne) {
    const totalSize = classSizes.reduce((sum, size) => sum + size, 0)
    const requiredIndices: number[] = []
    for (let i = 0; i < k; i += 1) {
      if (minCounts[i] === 1) {
        requiredIndices.push(i)
      }
    }
    const subsetCount = 1 << requiredIndices.length
    let validCount = 0n
    for (let mask = 0; mask < subsetCount; mask += 1) {
      let excludedSize = 0
      let bits = 0
      for (let bit = 0; bit < requiredIndices.length; bit += 1) {
        if ((mask & (1 << bit)) !== 0) {
          excludedSize += classSizes[requiredIndices[bit]]
          bits += 1
        }
      }
      const term = bigIntPow(BigInt(totalSize - excludedSize), length)
      validCount += (bits & 1) === 1 ? -term : term
    }
    return validCount
  }

  const binom = buildBinomialTable(length)
  let dp = new Array<bigint>(length + 1).fill(0n)
  dp[0] = 1n

  for (let i = 0; i < k; i += 1) {
    const size = BigInt(classSizes[i])
    const minNeed = Math.max(0, minCounts[i])
    const powers = new Array<bigint>(length + 1).fill(1n)
    for (let t = 1; t <= length; t += 1) {
      powers[t] = powers[t - 1] * size
    }

    const nextDp = new Array<bigint>(length + 1).fill(0n)
    for (let total = 0; total <= length; total += 1) {
      let sum = 0n
      for (let take = minNeed; take <= total; take += 1) {
        const prev = dp[total - take]
        if (prev !== 0n) {
          sum += prev * binom[total][take] * powers[take]
        }
      }
      nextDp[total] = sum
    }
    dp = nextDp
  }

  return dp[length]
}

export function getActiveRandomClassPools(
  options: RandomGeneratorOptions,
  ambiguousChars: string = DEFAULT_AMBIGUOUS_CHARS
): ActiveRandomClassPools {
  const excluded = options.excludeAmbiguous ? new Set(Array.from(ambiguousChars)) : undefined
  const pools: Record<RandomCharClassKey, string[]> = {
    lowercase: options.lowercase ? uniqueCodePoints(LOWERCASE_CHARS, excluded) : [],
    uppercase: options.uppercase ? uniqueCodePoints(UPPERCASE_CHARS, excluded) : [],
    digits: options.digits ? uniqueCodePoints(DIGIT_CHARS, excluded) : [],
    symbols: options.symbols ? uniqueCodePoints(options.enabledSpecialChars, excluded) : []
  }

  const activeClasses = CLASS_ORDER.filter((key) => pools[key].length > 0)
  let combined = uniqueCodePoints(activeClasses.flatMap((key) => pools[key]))
  let usedFallback = false

  if (combined.length < 2) {
    usedFallback = true
    const filteredLower = uniqueCodePoints(LOWERCASE_CHARS, excluded)
    const fallbackPool =
      filteredLower.length >= 2 ? filteredLower : uniqueCodePoints(LOWERCASE_CHARS)
    pools.lowercase = fallbackPool
    pools.uppercase = []
    pools.digits = []
    pools.symbols = []
    combined = [...fallbackPool]
    return {
      pools,
      activeClasses: ['lowercase'],
      combined,
      poolSize: combined.length,
      usedFallback
    }
  }

  return {
    pools,
    activeClasses,
    combined,
    poolSize: combined.length,
    usedFallback
  }
}

function buildDisjointClassSizes(
  activeClasses: readonly RandomCharClassKey[],
  pools: Record<RandomCharClassKey, string[]>
): number[] {
  const assigned = new Set<string>()
  return activeClasses.map((key) => {
    let count = 0
    for (const char of pools[key]) {
      if (!assigned.has(char)) {
        assigned.add(char)
        count += 1
      }
    }
    return count
  })
}

function resolveEffectiveMinimums(
  length: number,
  activeClasses: readonly RandomCharClassKey[],
  options: RandomGeneratorOptions,
  usedFallback: boolean
): number[] {
  if (!options.enforceAllSelected || usedFallback) {
    return activeClasses.map(() => 0)
  }

  const mins = activeClasses.map((key) =>
    Math.max(0, Math.floor(options[MIN_KEY_BY_CLASS[key]] || 0))
  )
  let sum = mins.reduce((acc, value) => acc + value, 0)
  if (sum <= length) {
    return mins
  }

  const adjusted = [...mins]
  while (sum > length) {
    let maxIndex = 0
    for (let i = 1; i < adjusted.length; i += 1) {
      if (adjusted[i] > adjusted[maxIndex]) {
        maxIndex = i
      }
    }
    if (adjusted[maxIndex] === 0) {
      break
    }
    adjusted[maxIndex] -= 1
    sum -= 1
  }
  return adjusted
}

function formatSignificant(value: number): string {
  if (value >= 100) {
    return Math.round(value).toString()
  }
  if (value >= 10) {
    return Number(value.toFixed(1)).toString()
  }
  return Number(value.toFixed(1)).toString()
}

export function formatTimeToGuess(
  entropyBits: number,
  guessesPerSecond: number = DEFAULT_GUESSES_PER_SECOND
): string {
  if (!Number.isFinite(entropyBits) || entropyBits <= 0) {
    return '< 1 ms'
  }
  const safeRate = guessesPerSecond > 0 ? guessesPerSecond : DEFAULT_GUESSES_PER_SECOND
  const log10Seconds = Math.max(0, entropyBits - 1) * Math.LOG10E * Math.LN2 - Math.log10(safeRate)

  if (log10Seconds < -3) {
    return '< 1 ms'
  }
  if (log10Seconds < 0) {
    const ms = Math.pow(10, log10Seconds + 3)
    return `${Math.max(1, Math.round(ms))} ms`
  }

  const yearSeconds = 365.25 * 24 * 3600
  const log10Years = log10Seconds - Math.log10(yearSeconds)

  if (log10Years >= 15) {
    return `10^${Math.floor(log10Years)} years`
  }

  const seconds = Math.pow(10, log10Seconds)
  if (seconds < 60) {
    return `${formatSignificant(seconds)} ${Math.round(seconds) === 1 ? 'sec' : 'secs'}`
  }
  const minutes = seconds / 60
  if (minutes < 60) {
    return `${formatSignificant(minutes)} ${Math.round(minutes) === 1 ? 'min' : 'mins'}`
  }
  const hours = minutes / 60
  if (hours < 24) {
    return `${formatSignificant(hours)} ${Math.round(hours) === 1 ? 'hour' : 'hours'}`
  }
  const days = hours / 24
  if (days < 30.44) {
    return `${formatSignificant(days)} ${Math.round(days) === 1 ? 'day' : 'days'}`
  }
  const months = days / 30.44
  if (months < 12) {
    return `${formatSignificant(months)} ${Math.round(months) === 1 ? 'month' : 'months'}`
  }

  const years = seconds / yearSeconds
  if (years < 1e3) {
    return `${formatSignificant(years)} ${Math.round(years) === 1 ? 'year' : 'years'}`
  }
  if (years < 1e6) {
    return `${formatSignificant(years / 1e3)} thousand years`
  }
  if (years < 1e9) {
    return `${formatSignificant(years / 1e6)} million years`
  }
  if (years < 1e12) {
    return `${formatSignificant(years / 1e9)} billion years`
  }
  return `${formatSignificant(years / 1e12)} trillion years`
}

export function generateRandomPassword(
  options: RandomGeneratorOptions,
  nextUint32: RandomSource = defaultNextUint32,
  ambiguousChars: string = DEFAULT_AMBIGUOUS_CHARS
): GeneratedSecretResult {
  const length = clampInteger(options.length, MIN_RANDOM_LENGTH, MAX_RANDOM_LENGTH)
  const { pools, activeClasses, combined, poolSize, usedFallback } = getActiveRandomClassPools(
    options,
    ambiguousChars
  )
  const effectiveMins = resolveEffectiveMinimums(length, activeClasses, options, usedFallback)
  const chars: string[] = []

  for (let i = 0; i < activeClasses.length; i += 1) {
    const pool = pools[activeClasses[i]]
    const minCount = effectiveMins[i]
    for (let j = 0; j < minCount; j += 1) {
      chars.push(pool[randomIntUnbiased(pool.length, nextUint32)])
    }
  }

  while (chars.length < length) {
    chars.push(combined[randomIntUnbiased(combined.length, nextUint32)])
  }

  shuffleInPlace(chars, nextUint32)
  const secret = chars.join('')

  const hasEnforcement = effectiveMins.some((value) => value > 0)
  let entropyBits: number
  if (hasEnforcement) {
    const disjointSizes = buildDisjointClassSizes(activeClasses, pools)
    const validCount = countValidClassEnforcedPermutations(length, disjointSizes, effectiveMins)
    entropyBits = log2BigInt(validCount)
  } else {
    entropyBits = length * Math.log2(poolSize)
  }

  const classLabel = activeClasses.length === 1 ? '1 set' : `${activeClasses.length} sets`
  const poolDescription = hasEnforcement
    ? `${poolSize} unique chars (${classLabel}, enforced mins)`
    : `${poolSize} unique chars (${classLabel})`

  return {
    secret,
    entropyBits,
    timeToGuessLabel: formatTimeToGuess(entropyBits),
    poolDescription,
    sourceLabel: usedFallback ? 'CSPRNG (fallback lowercase)' : 'CSPRNG (rejection-sampled)',
    effectivePoolSize: poolSize
  }
}

export function generatePronounceablePassword(
  options: PronounceableGeneratorOptions,
  nextUint32: RandomSource = defaultNextUint32
): GeneratedSecretResult {
  const length = clampInteger(options.length, MIN_PRONOUNCEABLE_LENGTH, MAX_PRONOUNCEABLE_LENGTH)
  const parts: string[] = []
  let entropyBits = 0

  if (options.leadingSymbol) {
    const symbol =
      PRONOUNCEABLE_SYMBOLS[randomIntUnbiased(PRONOUNCEABLE_SYMBOLS.length, nextUint32)]
    parts.push(symbol)
    entropyBits += Math.log2(PRONOUNCEABLE_SYMBOLS.length)
  }

  const reservedDigits = options.includeDigits ? 2 : 0
  const reservedLeading = options.leadingSymbol ? 1 : 0
  const bodyLength = Math.max(2, length - reservedLeading - reservedDigits)
  const syllableCount = Math.floor(bodyLength / 2)
  const hasTrailingConsonant = bodyLength % 2 === 1

  for (let i = 0; i < syllableCount; i += 1) {
    const consonant =
      PRONOUNCEABLE_CONSONANTS[randomIntUnbiased(PRONOUNCEABLE_CONSONANTS.length, nextUint32)]
    const vowel = PRONOUNCEABLE_VOWELS[randomIntUnbiased(PRONOUNCEABLE_VOWELS.length, nextUint32)]
    let syllable = consonant + vowel
    entropyBits += Math.log2(PRONOUNCEABLE_CONSONANTS.length * PRONOUNCEABLE_VOWELS.length)

    if (options.mixedCase) {
      const uppercaseFirst = randomIntUnbiased(2, nextUint32) === 1
      if (uppercaseFirst) {
        syllable = consonant.toUpperCase() + vowel
      }
      entropyBits += 1
    }
    parts.push(syllable)
  }

  if (hasTrailingConsonant) {
    let consonant =
      PRONOUNCEABLE_CONSONANTS[randomIntUnbiased(PRONOUNCEABLE_CONSONANTS.length, nextUint32)]
    entropyBits += Math.log2(PRONOUNCEABLE_CONSONANTS.length)
    if (options.mixedCase) {
      if (randomIntUnbiased(2, nextUint32) === 1) {
        consonant = consonant.toUpperCase()
      }
      entropyBits += 1
    }
    parts.push(consonant)
  }

  if (options.includeDigits) {
    const digitSuffix = String(randomIntUnbiased(100, nextUint32)).padStart(2, '0')
    parts.push(digitSuffix)
    entropyBits += Math.log2(100)
  }

  const secret = parts.join('')
  return {
    secret,
    entropyBits,
    timeToGuessLabel: formatTimeToGuess(entropyBits),
    poolDescription: `${PRONOUNCEABLE_CONSONANTS.length * PRONOUNCEABLE_VOWELS.length} syllables (${length} chars)`,
    sourceLabel: 'Pronounceable CSPRNG',
    effectivePoolSize: PRONOUNCEABLE_CONSONANTS.length * PRONOUNCEABLE_VOWELS.length
  }
}

export function generatePassphrase(
  options: PassphraseGeneratorOptions,
  nextUint32: RandomSource = defaultNextUint32
): GeneratedSecretResult {
  const wordCount = clampInteger(options.wordCount, MIN_PASSPHRASE_WORDS, MAX_PASSPHRASE_WORDS)
  const words: string[] = []
  for (let i = 0; i < wordCount; i += 1) {
    words.push(EFF_LARGE_WORDLIST[randomIntUnbiased(EFF_WORDLIST_SIZE, nextUint32)])
  }

  let entropyBits = wordCount * Math.log2(EFF_WORDLIST_SIZE)

  if (options.capitalize) {
    for (let i = 0; i < words.length; i += 1) {
      const word = words[i]
      words[i] = word.charAt(0).toUpperCase() + word.slice(1)
    }
  }

  if (options.includeNumber) {
    const targetIndex = randomIntUnbiased(wordCount, nextUint32)
    const digit = randomIntUnbiased(10, nextUint32)
    words[targetIndex] = `${words[targetIndex]}${digit}`
    entropyBits += Math.log2(10) + Math.log2(wordCount)
  }

  let separator = options.separator
  if (separator === 'digit') {
    separator = String(randomIntUnbiased(10, nextUint32))
    entropyBits += Math.log2(10)
  }

  const secret = words.join(separator)
  return {
    secret,
    entropyBits,
    timeToGuessLabel: formatTimeToGuess(entropyBits),
    poolDescription: `${wordCount} words from ${EFF_WORDLIST_SIZE.toLocaleString('en-US')}-word EFF list`,
    sourceLabel: 'EFF Large Wordlist (Diceware)',
    effectivePoolSize: EFF_WORDLIST_SIZE
  }
}

export function generateSixWordBackupCode(nextUint32: RandomSource = defaultNextUint32): string {
  const words: string[] = []
  for (let i = 0; i < 6; i += 1) {
    words.push(EFF_LARGE_WORDLIST[randomIntUnbiased(EFF_WORDLIST_SIZE, nextUint32)])
  }
  return words.join('-')
}

function classifyCodePoint(char: string): SecretCharKind {
  if (/^[0-9]$/.test(char)) {
    return 'digit'
  }
  if (/^\p{L}$/u.test(char)) {
    return 'letter'
  }
  if (/^\s$/u.test(char)) {
    return 'separator'
  }
  return 'symbol'
}

export function classifySecretCharacters(secret: string): ClassifiedSecretChar[] {
  return Array.from(secret).map((char) => ({
    char,
    kind: classifyCodePoint(char)
  }))
}

export function groupIntoBlocksOfFour(secret: string): string[] {
  const chars = Array.from(secret)
  const blocks: string[] = []
  for (let i = 0; i < chars.length; i += 4) {
    blocks.push(chars.slice(i, i + 4).join(''))
  }
  return blocks
}
