import { ZxcvbnFactory, type MatchExtended } from '@zxcvbn-ts/core'
import { adjacencyGraphs, dictionary as commonDictionary } from '@zxcvbn-ts/language-common'
import { dictionary as enDictionary, translations as enTranslations } from '@zxcvbn-ts/language-en'
import type {
  CrackTimeThreatModels,
  PasswordAnalysisResult,
  PasswordStrengthTierLabel,
  PatternSegment,
  PatternSegmentTone,
  RemediationSeverity
} from './types'

export const MAX_ANALYZE_CODE_POINTS = 256

const CONTEXT_DELIMITER_REGEX = /[@._\-/:\s]+/

const TIER_LABELS: readonly PasswordStrengthTierLabel[] = [
  'Very Weak',
  'Weak',
  'Fair',
  'Strong',
  'Very Strong'
]

let zxcvbnInstance: ZxcvbnFactory | null = null

function getZxcvbn(): ZxcvbnFactory {
  if (!zxcvbnInstance) {
    zxcvbnInstance = new ZxcvbnFactory({
      dictionary: {
        ...commonDictionary,
        ...enDictionary
      },
      graphs: adjacencyGraphs,
      translations: enTranslations,
      maxLength: MAX_ANALYZE_CODE_POINTS
    })
  }
  return zxcvbnInstance
}

export function normalizeContextTokens(inputs: readonly string[]): string[] {
  const seen = new Set<string>()
  const tokens: string[] = []

  const addToken = (raw: string): void => {
    const cleaned = raw.trim()
    if (!cleaned) {
      return
    }
    const dedupKey = cleaned.toLowerCase()
    if (seen.has(dedupKey)) {
      return
    }
    seen.add(dedupKey)
    tokens.push(dedupKey)
  }

  for (const input of inputs) {
    const normalized = input.normalize('NFC').trim()
    if (!normalized) {
      continue
    }
    addToken(normalized)
    for (const part of normalized.split(CONTEXT_DELIMITER_REGEX)) {
      addToken(part)
    }
  }

  return tokens
}

function getToneForLog10(guessesLog10: number): PatternSegmentTone {
  if (guessesLog10 < 3) {
    return 'critical'
  }
  if (guessesLog10 < 6) {
    return 'warning'
  }
  if (guessesLog10 < 9) {
    return 'neutral'
  }
  return 'strong'
}

function getSeverityForScore(score: 0 | 1 | 2 | 3 | 4): RemediationSeverity {
  if (score <= 1) {
    return 'critical'
  }
  if (score === 2) {
    return 'warning'
  }
  if (score === 3) {
    return 'info'
  }
  return 'strong'
}

function describeMatchSegment(match: MatchExtended): { label: string; details: string } {
  switch (match.pattern) {
    case 'dictionary': {
      const dictName = String(match.dictionaryName ?? 'dictionary')
      const flags: string[] = []
      if (match.reversed) {
        flags.push('reversed')
      }
      if (match.l33t) {
        flags.push(match.subDisplay ? `l33t (${match.subDisplay})` : 'l33t')
      }
      const suffix = flags.length > 0 ? ` · ${flags.join(', ')}` : ''
      if (dictName === 'userInputs') {
        return { label: 'Personal Context', details: `Matches context token${suffix}` }
      }
      return { label: 'Dictionary Word', details: `List: ${dictName}${suffix}` }
    }
    case 'spatial':
      return {
        label: 'Keyboard Walk',
        details: `Layout: ${String(match.graph ?? 'keyboard')}, turns: ${String(match.turns ?? 0)}`
      }
    case 'repeat':
      return {
        label: 'Repetition',
        details: `Repeated ${String(match.repeatCount ?? 2)}x`
      }
    case 'sequence':
      return {
        label: 'Character Sequence',
        details: `${String(match.sequenceName ?? 'sequence')} (${match.ascending ? 'ascending' : 'descending'})`
      }
    case 'wordSequence':
      return {
        label: 'Word Sequence',
        details: `${String(match.wordCount ?? 0)} ordered words`
      }
    case 'regex':
      return {
        label: 'Pattern Match',
        details: `Matches ${String(match.regexName ?? 'regex')} rule`
      }
    case 'date':
      return {
        label: 'Date Pattern',
        details: `${String(match.year ?? '')}-${String(match.month ?? '')}-${String(match.day ?? '')}`
      }
    case 'separator':
      return {
        label: 'Separator',
        details: 'Structural delimiter'
      }
    default:
      return {
        label: 'Unmatched / Random',
        details: 'Brute-force character segment'
      }
  }
}

function mapMatchSegment(match: MatchExtended): PatternSegment {
  const guesses =
    typeof match.guesses === 'number' && Number.isFinite(match.guesses) ? match.guesses : 1
  const guessesLog10 =
    typeof match.guessesLog10 === 'number' && Number.isFinite(match.guessesLog10)
      ? match.guessesLog10
      : Math.log10(Math.max(1, guesses))
  const { label, details } = describeMatchSegment(match)
  return {
    token: match.token,
    startIndex: match.i,
    endIndex: match.j + 1,
    patternType: match.pattern,
    label,
    guesses,
    guessesLog10,
    details,
    tone: getToneForLog10(guessesLog10)
  }
}

export function analyzePasswordStrength(
  rawCandidate: string,
  contextTokens: readonly string[] = []
): PasswordAnalysisResult | null {
  const normalizedCandidate = rawCandidate.normalize('NFC')
  const codePoints = Array.from(normalizedCandidate)
  if (codePoints.length === 0) {
    return null
  }

  const totalCodePoints = codePoints.length
  const wasTruncated = totalCodePoints > MAX_ANALYZE_CODE_POINTS
  const evaluated = wasTruncated
    ? codePoints.slice(0, MAX_ANALYZE_CODE_POINTS).join('')
    : normalizedCandidate
  const evaluatedCodePoints = wasTruncated ? MAX_ANALYZE_CODE_POINTS : totalCodePoints
  const normalizedTokens = normalizeContextTokens(contextTokens)

  const result = getZxcvbn().check(evaluated, normalizedTokens)
  const effectiveBits = Math.log2(Math.max(1, result.guesses))
  const score = result.score

  const crackTimes: CrackTimeThreatModels = {
    onlineThrottled100PerHour: {
      id: 'online-throttled',
      label: 'Online Throttled',
      rateLabel: '100 guesses / hour',
      seconds: result.crackTimes.onlineThrottlingXPerHour.seconds,
      display: result.crackTimes.onlineThrottlingXPerHour.display,
      isFastCrackCritical: result.crackTimes.onlineThrottlingXPerHour.seconds < 3600
    },
    onlineNoThrottling10PerSecond: {
      id: 'online-unthrottled',
      label: 'Online Unthrottled',
      rateLabel: '10 guesses / sec',
      seconds: result.crackTimes.onlineNoThrottlingXPerSecond.seconds,
      display: result.crackTimes.onlineNoThrottlingXPerSecond.display,
      isFastCrackCritical: result.crackTimes.onlineNoThrottlingXPerSecond.seconds < 3600
    },
    offlineSlowHashing1e4PerSecond: {
      id: 'offline-slow',
      label: 'Offline Slow Hash',
      rateLabel: '10K guesses / sec',
      seconds: result.crackTimes.offlineSlowHashingXPerSecond.seconds,
      display: result.crackTimes.offlineSlowHashingXPerSecond.display,
      isFastCrackCritical: result.crackTimes.offlineSlowHashingXPerSecond.seconds < 86_400
    },
    offlineFastHashing1e10PerSecond: {
      id: 'offline-fast',
      label: 'Offline Fast Hash',
      rateLabel: '10B guesses / sec',
      seconds: result.crackTimes.offlineFastHashingXPerSecond.seconds,
      display: result.crackTimes.offlineFastHashingXPerSecond.display,
      isFastCrackCritical: result.crackTimes.offlineFastHashingXPerSecond.seconds < 86_400
    }
  }

  return {
    normalizedCandidate,
    totalCodePoints,
    evaluatedCodePoints,
    wasTruncated,
    score,
    tierLabel: TIER_LABELS[score],
    guesses: result.guesses,
    guessesLog10: result.guessesLog10,
    effectiveBits,
    crackTimes,
    sequence: result.sequence.map(mapMatchSegment),
    feedback: {
      warning: result.feedback.warning,
      suggestions: [...result.feedback.suggestions],
      severity: getSeverityForScore(score)
    }
  }
}
