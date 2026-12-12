import { describe, expect, it } from 'vitest'
import {
  REGEX_FLAGS,
  REGEX_PRESETS,
  computeReplacePreview,
  evaluateTestCases,
  executeRegex,
  generateCodeSnippet,
  getCodeLanguageMeta
} from './engine'
import {
  REGEX_CHEAT_SHEET,
  REGEX_CHEAT_SHEET_CATEGORIES,
  REGEX_LIBRARY,
  REGEX_LIBRARY_CATEGORIES
} from './library'
import {
  explainRegex,
  extractGroupDefs,
  findAstNodeById,
  parseRegexAst,
  tokenizeRegexPattern
} from './parser'
import { executePcre2Async, replacePcre2Async, terminatePcre2Worker } from './pcre2-client'
import {
  insertAstSibling,
  removeAstNode,
  reorderSequenceNodes,
  serializeRegexAst,
  updateAstNode
} from './serializer'
import { traceRegexExecution } from './tracer'
import type { CodeLanguage, RegexAstNode } from './types'

describe('regex engine', () => {
  it('exposes all 6 standard JS flags including sticky (y)', () => {
    expect(REGEX_FLAGS.map((f) => f.flag)).toEqual(['g', 'i', 'm', 's', 'u', 'y'])
  })

  it('executes all 4 presets against their sample inputs with expected matches and groups', () => {
    for (const preset of REGEX_PRESETS) {
      const result = executeRegex({
        pattern: preset.pattern,
        flags: preset.flags.join(''),
        input: preset.sample,
        engine: 'js'
      })

      expect(result.ok).toBe(true)
      expect(result.error).toBeUndefined()
      expect(result.engineUsed).toBe('js')
      expect(result.matches.length).toBeGreaterThanOrEqual(2)
      expect(result.groupDefs.length).toBeGreaterThanOrEqual(2)
    }

    const urlPreset = REGEX_PRESETS.find((p) => p.id === 'url')!
    const urlResult = executeRegex({
      pattern: urlPreset.pattern,
      flags: urlPreset.flags.join(''),
      input: urlPreset.sample,
      engine: 'js'
    })

    expect(urlResult.matches).toHaveLength(3)
    expect(urlResult.matches[0].start).toBe(0)
    expect(urlResult.matches[0].end).toBe(40)
    expect(urlResult.matches[0].groups).toEqual([
      { index: 1, name: 'protocol', value: 'https', start: 0, end: 5 },
      { index: 2, name: 'domain', value: 'api.devtoolbox.io', start: 8, end: 25 },
      { index: 3, name: 'path', value: '/v2/regex/debug', start: 25, end: 40 }
    ])
  })

  it('returns ok=false with an error message and errorOffset on invalid regex', () => {
    const result = executeRegex({
      pattern: '(?<unclosed>[a-z+',
      flags: 'g',
      input: 'hello',
      engine: 'js'
    })

    expect(result.ok).toBe(false)
    expect(result.error).toBeTruthy()
    expect(typeof result.errorOffset).toBe('number')
    expect(result.matches).toEqual([])
  })

  it('handles zero-length match patterns safely without hanging', () => {
    const result = executeRegex({
      pattern: 'a*',
      flags: 'g',
      input: 'bbb',
      engine: 'js'
    })

    expect(result.ok).toBe(true)
    expect(result.matches).toHaveLength(4)
  })

  it('translates PCRE2 (?P<name>...) syntax and surfaces compatibility warnings', () => {
    const pcreResult = executeRegex({
      pattern: '(?P<word>\\w+)',
      flags: 'g',
      input: 'alpha beta',
      engine: 'pcre2'
    })

    expect(pcreResult.ok).toBe(true)
    expect(pcreResult.matches).toHaveLength(2)
    expect(pcreResult.matches[0].groups[0]).toMatchObject({
      index: 1,
      name: 'word',
      value: 'alpha'
    })

    const possessiveInJs = executeRegex({
      pattern: 'a++b',
      flags: 'g',
      input: 'aaab',
      engine: 'js'
    })
    expect(possessiveInJs.ok).toBe(false)
    expect(possessiveInJs.warnings.length).toBeGreaterThan(0)
  })
})

describe('regex parser, tokenizer, and explainer', () => {
  it('parses span-aware AST, extracts group defs, and finds nodes by id', () => {
    const pattern = '(?<protocol>https?):\\/\\/(?<domain>[a-zA-Z0-9.-]+)|localhost'
    const ast = parseRegexAst(pattern)
    expect(ast.type).toBe('alternation')
    expect(ast.span).toEqual({ start: 0, end: pattern.length })
    expect(ast.id).toBeTruthy()

    const found = findAstNodeById(ast, ast.id)
    expect(found).toBe(ast)
    expect(findAstNodeById(ast, 'non-existent-id')).toBeNull()

    const groups = extractGroupDefs(pattern)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({ index: 1, name: 'protocol', span: { start: 0, end: 19 } })
    expect(groups[1]).toMatchObject({ index: 2, name: 'domain', span: { start: 24, end: 49 } })
  })

  it('parses inline flags, unicode property escapes, and atomic groups', () => {
    const ast = parseRegexAst('(?i)\\p{L}+(?>ab)')
    expect(ast.type).toBe('sequence')
    if (ast.type === 'sequence') {
      expect(ast.nodes[0]).toMatchObject({ type: 'group', kind: 'inlineFlags', flags: 'i' })
      expect(ast.nodes[1]).toMatchObject({ type: 'quantifier', kind: '+' })
      expect(ast.nodes[2]).toMatchObject({ type: 'group', kind: 'atomic' })
    }
  })

  it('tokenizes patterns cleanly with group indices and syntax error markers', () => {
    const tokens = tokenizeRegexPattern('(?<id>\\d+)|[a-z]^$')
    const joined = tokens.map((t) => '(?<id>\\d+)|[a-z]^$'.slice(t.start, t.end)).join('')
    expect(joined).toBe('(?<id>\\d+)|[a-z]^$')
    expect(tokens.some((t) => t.kind === 'group' && t.groupIndex === 1)).toBe(true)
    expect(tokens.some((t) => t.kind === 'charClass')).toBe(true)
    expect(tokens.some((t) => t.kind === 'anchor')).toBe(true)

    const errTokens = tokenizeRegexPattern('(abc[def')
    expect(errTokens.filter((t) => t.kind === 'error').length).toBeGreaterThanOrEqual(2)

    const unmatchedClose = tokenizeRegexPattern('abc)')
    expect(unmatchedClose.some((t) => t.kind === 'error')).toBe(true)
  })

  it('produces hierarchical explanations with children and spans', () => {
    const items = explainRegex(
      '(?<protocol>https?):\\/\\/(?<domain>[a-zA-Z0-9.-]+)(?<path>\\/[^\\s]*)?'
    )
    expect(items).toHaveLength(4)
    expect(items[0].groupName).toBe('protocol')
    expect(items[0].children?.length).toBeGreaterThan(0)
    expect(items[1].title).toBe('Literal text')
    expect(items[2].groupName).toBe('domain')
    expect(items[3].title).toBe('Optional named capture group "path" (#3)')
    expect(items[3].groupIndex).toBe(3)
    expect(items[3].groupName).toBe('path')
    expect(items[3].children?.length).toBeGreaterThan(0)

    const repeated = explainRegex('(?<tag>\\w+)+')
    expect(repeated[0].title).toBe('Named capture group "tag" (#1) (one or more times)')
    expect(repeated[0].groupIndex).toBe(1)
    expect(repeated[0].groupName).toBe('tag')
  })
})

describe('regex serializer and AST mutations', () => {
  it('round-trips complex patterns accurately', () => {
    const patterns = [
      '^(?<year>\\d{4})-(?<month>\\d{2})$',
      '(?:foo|bar)+?',
      '(?<=prefix)\\w++(?!suffix)',
      '(?i:hello)\\p{L}\\k<name>',
      '(?>a|ab)c'
    ]
    for (const pattern of patterns) {
      const ast = parseRegexAst(pattern)
      expect(serializeRegexAst(ast)).toBe(pattern)
    }
  })

  it('supports updateAstNode, insertAstSibling, removeAstNode, and reorderSequenceNodes', () => {
    const ast = parseRegexAst('abc\\d+')
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    const firstId = ast.nodes[0].id
    const updated = updateAstNode(ast, firstId, (node) =>
      node.type === 'literal' ? { ...node, value: 'xyz' } : node
    )
    expect(serializeRegexAst(updated)).toBe('xyz\\d+')

    const insertedNode: RegexAstNode = {
      id: 'new-1',
      span: { start: 0, end: 1 },
      type: 'literal',
      raw: '-',
      value: '-'
    }
    const inserted = insertAstSibling(updated, firstId, insertedNode, 'after')
    expect(serializeRegexAst(inserted)).toBe('xyz-\\d+')

    const reordered = reorderSequenceNodes(inserted, inserted.id, 0, 2)
    expect(serializeRegexAst(reordered)).toBe('-\\d+xyz')

    const removed = removeAstNode(reordered, 'new-1')
    expect(serializeRegexAst(removed)).toBe('\\d+xyz')
  })
})

describe('regex tracer', () => {
  it('records step-by-step execution, capturesSnapshot, and backtracks', () => {
    const trace = traceRegexExecution('(?<first>a+)a', '', 'aaa', 100)
    expect(trace.steps.length).toBeGreaterThan(0)
    expect(trace.backtracks).toBeGreaterThanOrEqual(1)
    const lastStep = trace.steps[trace.steps.length - 1]
    expect(lastStep.state).toBe('Match')
    expect(lastStep.capturesSnapshot).toMatchObject({ $1: 'aa', first: 'aa' })
    expect(lastStep.attemptStart).toBe(0)

    const capped = traceRegexExecution('(a+)+b', '', 'aaaaaaaaaaaaaac', 30)
    expect(capped.steps).toHaveLength(30)
    expect(capped.truncated).toBe(true)
  })

  it('evaluates lookbehinds, backreferences, atomic groups, possessive quantifiers, and traceAllAttempts', () => {
    // Positive & negative lookbehind
    const lbMatch = traceRegexExecution('(?<=@)\\w+', '', 'user@domain')
    expect(lbMatch.steps[lbMatch.steps.length - 1].state).toBe('Match')
    expect(lbMatch.steps[lbMatch.steps.length - 1].start).toBe(5)

    // Numbered & named backreference
    const backref = traceRegexExecution('(?<tag>[a-z]+)=\\k<tag>', '', 'foo=foo')
    expect(backref.steps[backref.steps.length - 1].state).toBe('Match')

    // Possessive quantifier does not backtrack
    const possessive = traceRegexExecution('a++a', '', 'aaa')
    expect(possessive.steps[possessive.steps.length - 1].state).toBe('Fail')
    expect(possessive.backtracks).toBe(0)

    // Atomic group commits without backtracking inside
    const atomic = traceRegexExecution('(?>a+)a', '', 'aaa')
    expect(atomic.steps[atomic.steps.length - 1].state).toBe('Fail')

    // Trace all attempts records failed offsets before match
    const allAttempts = traceRegexExecution('bc', '', 'abc', {
      maxSteps: 100,
      traceAllAttempts: true
    })
    expect(allAttempts.steps.some((s) => s.state === 'Fail' && s.attemptStart === 0)).toBe(true)
    expect(allAttempts.steps[allAttempts.steps.length - 1]).toMatchObject({
      state: 'Match',
      attemptStart: 1
    })
  })
})

describe('replace preview, 11-language code generator, and test cases', () => {
  it('computes replacement output and per-line diff', () => {
    const preset = REGEX_PRESETS[0]
    const preview = computeReplacePreview({
      pattern: preset.pattern,
      flags: 'g',
      input: preset.sample,
      replacement: preset.replacement,
      engine: 'js'
    })

    expect(preview.ok).toBe(true)
    expect(preview.output).toContain('https://api.devtoolbox.io/v3/v2/regex/debug')
    expect(preview.diffLines.some((line) => line.changed)).toBe(true)
    expect(preview.diffLines.some((line) => !line.changed)).toBe(true)
  })

  it('generates snippets for all 11 languages and respects tabWidth and replacement', () => {
    const languages: CodeLanguage[] = [
      'javascript',
      'typescript',
      'python',
      'go',
      'rust',
      'java',
      'csharp',
      'php',
      'ruby',
      'swift',
      'kotlin'
    ]
    for (const language of languages) {
      const meta = getCodeLanguageMeta(language)
      expect(meta.title.length).toBeGreaterThan(0)
      const snippet = generateCodeSnippet({
        pattern: '(?<id>\\d+)',
        flags: 'gi',
        replacement: '#$1',
        language,
        tabWidth: 4
      })
      expect(snippet.length).toBeGreaterThan(20)
      expect(snippet).toContain('    ')
    }
  })

  it('evaluates all 5 test case expectation modes', () => {
    const results = evaluateTestCases({
      pattern: '(\\d+)',
      flags: 'g',
      replacement: '#$1',
      engine: 'js',
      cases: [
        { id: 'c1', label: 'matches', input: 'id 42', expectation: 'matches' },
        { id: 'c2', label: 'noMatch', input: 'abc', expectation: 'noMatch' },
        {
          id: 'c3',
          label: 'matchCount',
          input: '1 2 3',
          expectation: 'matchCount',
          expectedCount: 3
        },
        {
          id: 'c4',
          label: 'firstMatch',
          input: 'x99y',
          expectation: 'firstMatch',
          expectedText: '99'
        },
        {
          id: 'c5',
          label: 'replacement',
          input: 'a1 b2',
          expectation: 'replacement',
          expectedText: 'a#1 b#2'
        }
      ]
    })

    expect(results.every((r) => r.passed)).toBe(true)
  })
})

describe('regex library and pcre2 client', () => {
  it('validates all library entries and their starter test cases', () => {
    expect(REGEX_LIBRARY_CATEGORIES.length).toBe(5)
    expect(REGEX_LIBRARY.length).toBeGreaterThanOrEqual(14)
    expect(REGEX_CHEAT_SHEET_CATEGORIES.length).toBeGreaterThanOrEqual(7)
    expect(REGEX_CHEAT_SHEET.length).toBeGreaterThan(20)

    for (const entry of REGEX_LIBRARY) {
      const exec = executeRegex({
        pattern: entry.pattern,
        flags: entry.flags.join(''),
        input: entry.sample,
        engine: 'js'
      })
      expect(exec.ok).toBe(true)
      expect(exec.matches.length).toBeGreaterThan(0)

      if (entry.testCases && entry.testCases.length > 0) {
        const results = evaluateTestCases({
          pattern: entry.pattern,
          flags: entry.flags.join(''),
          replacement: entry.replacement,
          engine: 'js',
          cases: entry.testCases
        })
        for (const r of results) {
          expect(r.passed).toBe(true)
        }
      }
    }
  })

  it('falls back cleanly in pcre2-client when Web Worker is unavailable', async () => {
    const res = await executePcre2Async({
      pattern: '(?P<word>\\w+)',
      flags: 'g',
      input: 'hello pcre2'
    })
    expect(res.ok).toBe(true)
    expect(res.engineUsed).toBe('pcre2-fallback')
    expect(res.matches).toHaveLength(2)

    const rep = await replacePcre2Async({
      pattern: '(\\w+)',
      flags: 'g',
      input: 'hi',
      replacement: '[$1]'
    })
    expect(rep.ok).toBe(true)
    expect(rep.output).toBe('[hi]')
    terminatePcre2Worker()
  })
})
