export type PasswordPrimaryMode = 'generate' | 'passphrase' | 'analyze' | 'vault'

export type GeneratorSubMode = 'random' | 'pronounceable' | 'diceware'

export type RandomCharClassKey = 'lowercase' | 'uppercase' | 'digits' | 'symbols'

export interface RandomGeneratorOptions {
  length: number
  lowercase: boolean
  uppercase: boolean
  digits: boolean
  symbols: boolean
  minLowercase: number
  minUppercase: number
  minDigits: number
  minSymbols: number
  enabledSpecialChars: string[]
  excludeAmbiguous: boolean
  enforceAllSelected: boolean
}

export interface PronounceableGeneratorOptions {
  length: number
  mixedCase: boolean
  includeDigits: boolean
  leadingSymbol: boolean
}

export type PassphraseSeparator = '-' | ' ' | '.' | '_' | 'digit' | (string & {})

export interface PassphraseGeneratorOptions {
  wordCount: number
  separator: PassphraseSeparator
  capitalize: boolean
  includeNumber: boolean
}

export interface GeneratedSecretResult {
  secret: string
  entropyBits: number
  timeToGuessLabel: string
  poolDescription: string
  sourceLabel: string
  effectivePoolSize: number
}

export interface GeneratorProfile {
  id: string
  name: string
  builtin: boolean
  subMode: GeneratorSubMode
  random?: RandomGeneratorOptions
  pronounceable?: PronounceableGeneratorOptions
  passphrase?: PassphraseGeneratorOptions
}

export type SecretCharKind = 'letter' | 'digit' | 'symbol' | 'separator'

export interface ClassifiedSecretChar {
  char: string
  kind: SecretCharKind
}

export type CrackTimeThreatModelId =
  'online-throttled' | 'online-unthrottled' | 'offline-slow' | 'offline-fast'

export interface CrackTimeThreatModel {
  id: CrackTimeThreatModelId
  label: string
  rateLabel: string
  seconds: number
  display: string
  isFastCrackCritical: boolean
}

export interface CrackTimeThreatModels {
  onlineThrottled100PerHour: CrackTimeThreatModel
  onlineNoThrottling10PerSecond: CrackTimeThreatModel
  offlineSlowHashing1e4PerSecond: CrackTimeThreatModel
  offlineFastHashing1e10PerSecond: CrackTimeThreatModel
}

export type PatternSegmentTone = 'critical' | 'warning' | 'neutral' | 'strong'

export interface PatternSegment {
  token: string
  startIndex: number
  endIndex: number
  patternType: string
  label: string
  guesses: number
  guessesLog10: number
  details: string
  tone: PatternSegmentTone
}

export type RemediationSeverity = 'critical' | 'warning' | 'info' | 'strong'

export interface RemediationGuidance {
  warning: string | null
  suggestions: string[]
  severity: RemediationSeverity
}

export type PasswordStrengthTierLabel = 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong'

export interface PasswordAnalysisResult {
  normalizedCandidate: string
  totalCodePoints: number
  evaluatedCodePoints: number
  wasTruncated: boolean
  score: 0 | 1 | 2 | 3 | 4
  tierLabel: PasswordStrengthTierLabel
  guesses: number
  guessesLog10: number
  effectiveBits: number
  crackTimes: CrackTimeThreatModels
  sequence: PatternSegment[]
  feedback: RemediationGuidance
}

export type BreachCheckStatus =
  'idle' | 'loading' | 'clear' | 'compromised' | 'offline' | 'paused' | 'error'

export interface BreachCheckResult {
  status: BreachCheckStatus
  prefix?: string
  breachCount?: number
  message?: string
}

export type BreachRangeResponse =
  | { ok: true; prefix: string; entries: Record<string, number> }
  | { ok: false; prefix: string; offline: boolean; error: string }

export type RandomSource = () => number

export type BreachRangeFetcher = (
  prefix: string,
  signal?: AbortSignal
) => Promise<BreachRangeResponse>

export interface ClipboardAdapter {
  writeText: (text: string) => Promise<void>
  readText: () => Promise<string>
}

export interface TimerAdapter {
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
  setInterval: (callback: () => void, ms: number) => unknown
  clearInterval: (handle: unknown) => void
}

export interface ProfileStorageAdapter {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}
