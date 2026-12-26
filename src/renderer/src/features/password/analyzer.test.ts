import { describe, expect, it } from 'vitest'
import {
  MAX_ANALYZE_CODE_POINTS,
  analyzePasswordStrength,
  normalizeContextTokens
} from './analyzer'
import { generatePassphrase } from './generator'

describe('normalizeContextTokens', () => {
  it('normalizes NFC, splits on delimiters, preserves full tokens, and deduplicates', () => {
    const tokens = normalizeContextTokens([
      '  alex.dev@acme-corp.io  ',
      'ALEX',
      'cafe\u0301/service:prod_01'
    ])
    expect(tokens).toContain('alex.dev@acme-corp.io')
    expect(tokens).toContain('alex')
    expect(tokens).toContain('dev')
    expect(tokens).toContain('acme')
    expect(tokens).toContain('corp')
    expect(tokens).toContain('io')
    expect(tokens).toContain('café')
    expect(tokens).toContain('service')
    expect(tokens).toContain('prod')
    expect(tokens).toContain('01')
    expect(new Set(tokens).size).toBe(tokens.length)
  })

  it('ignores blank entries', () => {
    expect(normalizeContextTokens(['', '   ', '\t'])).toEqual([])
  })
})

describe('analyzePasswordStrength', () => {
  it('returns null for empty candidate', () => {
    expect(analyzePasswordStrength('')).toBeNull()
  })

  it('produces identical results for NFC-composed and NFD-decomposed strings', () => {
    const composed = analyzePasswordStrength('café-S3cur3!')
    const decomposed = analyzePasswordStrength('cafe\u0301-S3cur3!')
    expect(composed).not.toBeNull()
    expect(decomposed).not.toBeNull()
    expect(composed!.normalizedCandidate).toBe(decomposed!.normalizedCandidate)
    expect(composed!.totalCodePoints).toBe(decomposed!.totalCodePoints)
    expect(composed!.guesses).toBe(decomposed!.guesses)
    expect(composed!.score).toBe(decomposed!.score)
    expect(composed!.sequence).toEqual(decomposed!.sequence)
  })

  it('truncates evaluation at 256 Unicode code points safely', () => {
    const huge = 'aB9!'.repeat(2500) // 10,000 chars
    const result = analyzePasswordStrength(huge)
    expect(result).not.toBeNull()
    expect(result!.wasTruncated).toBe(true)
    expect(result!.totalCodePoints).toBe(10_000)
    expect(result!.evaluatedCodePoints).toBe(MAX_ANALYZE_CODE_POINTS)
  })

  it('penalizes passwords matching delimiter-split personal context tokens', () => {
    const withoutContext = analyzePasswordStrength('acmecorp2026!')
    const withContext = analyzePasswordStrength('acmecorp2026!', ['alex.dev@acmecorp.io'])
    expect(withoutContext).not.toBeNull()
    expect(withContext).not.toBeNull()
    expect(withContext!.guesses).toBeLessThanOrEqual(withoutContext!.guesses)
    expect(withContext!.sequence.some((segment) => segment.label === 'Personal Context')).toBe(true)
  })

  it('scores weak substitutions much lower than a 6-word EFF Diceware passphrase', () => {
    const weak = analyzePasswordStrength('P@ssw0rd2026')
    const phrase = generatePassphrase({
      wordCount: 6,
      separator: '-',
      capitalize: false,
      includeNumber: false
    })
    const strong = analyzePasswordStrength(phrase.secret)

    expect(weak).not.toBeNull()
    expect(strong).not.toBeNull()
    expect(weak!.score).toBeLessThanOrEqual(2)
    expect(weak!.crackTimes.offlineFastHashing1e10PerSecond.isFastCrackCritical).toBe(true)
    expect(strong!.score).toBe(4)
    expect(strong!.tierLabel).toBe('Very Strong')
    expect(strong!.effectiveBits).toBeGreaterThan(weak!.effectiveBits)
    expect(strong!.guessesLog10).toBeGreaterThan(weak!.guessesLog10)
  })

  it('classifies keyboard walks, repeats, sequences, dates, and patterns cleanly', () => {
    const samples = [
      'dfghjkl;',
      'aaaa',
      'cdefghij',
      '1999-05-12',
      '2024',
      'drowssap',
      'p@ssw0rd',
      'monday-tuesday-wednesday',
      'x#9K'
    ]
    const seenLabels = new Set<string>()
    for (const sample of samples) {
      const result = analyzePasswordStrength(sample)
      expect(result).not.toBeNull()
      for (const seg of result!.sequence) {
        expect(seg.endIndex).toBeGreaterThan(seg.startIndex)
        expect(seg.label.length).toBeGreaterThan(0)
        expect(seg.details.length).toBeGreaterThan(0)
        seenLabels.add(seg.label)
      }
    }
    expect(seenLabels.has('Keyboard Walk')).toBe(true)
    expect(seenLabels.has('Repetition')).toBe(true)
    expect(seenLabels.has('Character Sequence')).toBe(true)
    expect(seenLabels.has('Date Pattern')).toBe(true)

    const weak = analyzePasswordStrength('qwerty1234')
    expect(weak).not.toBeNull()
    expect(weak!.feedback.severity).toBe('critical')

    const fair = analyzePasswordStrength('correcthorse1')
    expect(fair).not.toBeNull()
    expect(['warning', 'info', 'strong']).toContain(fair!.feedback.severity)
  })
})
