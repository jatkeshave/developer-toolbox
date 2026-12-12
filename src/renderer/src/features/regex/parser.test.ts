import { describe, expect, it } from 'vitest'
import {
  explainRegex,
  extractGroupDefs,
  findAstNodeById,
  parseRegexAst,
  tokenizeRegexPattern
} from './parser'

describe('parseRegexAst', () => {
  it('parses an empty pattern as an empty sequence', () => {
    const ast = parseRegexAst('')
    expect(ast).toMatchObject({
      type: 'sequence',
      raw: '',
      span: { start: 0, end: 0 },
      nodes: []
    })
  })

  it('merges consecutive literals and separates non-literal atoms', () => {
    const ast = parseRegexAst('^abc.\\d$')
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    expect(ast.nodes).toHaveLength(5)
    expect(ast.nodes[0]).toMatchObject({ type: 'anchor', kind: 'start', raw: '^' })
    expect(ast.nodes[1]).toMatchObject({
      type: 'literal',
      raw: 'abc',
      value: 'abc',
      span: { start: 1, end: 4 }
    })
    expect(ast.nodes[2]).toMatchObject({ type: 'dot', raw: '.' })
    expect(ast.nodes[3]).toMatchObject({ type: 'escape', raw: '\\d', code: 'd' })
    expect(ast.nodes[4]).toMatchObject({ type: 'anchor', kind: 'end', raw: '$' })
  })

  it('parses alternations including empty branches', () => {
    const ast = parseRegexAst('cat|dog|')
    expect(ast.type).toBe('alternation')
    if (ast.type !== 'alternation') return

    expect(ast.branches).toHaveLength(3)
    expect(ast.branches[0]).toMatchObject({ type: 'literal', value: 'cat' })
    expect(ast.branches[1]).toMatchObject({ type: 'literal', value: 'dog' })
    expect(ast.branches[2]).toMatchObject({ type: 'sequence', raw: '', nodes: [] })
  })

  it('parses character classes including negated, leading ], escapes, and unclosed', () => {
    const ast = parseRegexAst('[a-z][^]0\\]1][unclosed')
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    expect(ast.nodes[0]).toMatchObject({
      type: 'charClass',
      negated: false,
      body: 'a-z',
      raw: '[a-z]'
    })
    expect(ast.nodes[1]).toMatchObject({
      type: 'charClass',
      negated: true,
      body: ']0\\]1',
      raw: '[^]0\\]1]'
    })
    expect(ast.nodes[2]).toMatchObject({
      type: 'charClass',
      negated: false,
      body: 'unclosed',
      raw: '[unclosed'
    })
  })

  it('parses leading ] inside a non-negated character class', () => {
    const ast = parseRegexAst('[]a]')
    expect(ast).toMatchObject({
      type: 'charClass',
      negated: false,
      body: ']a',
      raw: '[]a]'
    })
  })

  it('parses all group kinds and tracks capture indices', () => {
    const pattern = '(a)(?:b)(?<named>c)(?P<py>d)(?=e)(?!f)(?<=g)(?<!h)(?>i)(?im:j)(?s)(?#x)'
    const ast = parseRegexAst(pattern)
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    expect(ast.nodes[0]).toMatchObject({ type: 'group', kind: 'capture', index: 1 })
    expect(ast.nodes[1]).toMatchObject({ type: 'group', kind: 'nonCapture', index: undefined })
    expect(ast.nodes[2]).toMatchObject({ type: 'group', kind: 'named', name: 'named', index: 2 })
    expect(ast.nodes[3]).toMatchObject({ type: 'group', kind: 'named', name: 'py', index: 3 })
    expect(ast.nodes[4]).toMatchObject({ type: 'group', kind: 'lookahead' })
    expect(ast.nodes[5]).toMatchObject({ type: 'group', kind: 'negativeLookahead' })
    expect(ast.nodes[6]).toMatchObject({ type: 'group', kind: 'lookbehind' })
    expect(ast.nodes[7]).toMatchObject({ type: 'group', kind: 'negativeLookbehind' })
    expect(ast.nodes[8]).toMatchObject({ type: 'group', kind: 'atomic' })
    expect(ast.nodes[9]).toMatchObject({
      type: 'group',
      kind: 'inlineFlags',
      flags: 'im',
      body: { type: 'literal', value: 'j' }
    })
    expect(ast.nodes[10]).toMatchObject({
      type: 'group',
      kind: 'inlineFlags',
      flags: 's',
      body: { type: 'sequence', nodes: [] }
    })
    expect(ast.nodes[11]).toMatchObject({ type: 'group', kind: 'nonCapture' })
  })

  it('handles unclosed groups and unclosed named-group angle brackets gracefully', () => {
    const unclosedGroup = parseRegexAst('(abc')
    expect(unclosedGroup).toMatchObject({
      type: 'group',
      kind: 'capture',
      index: 1,
      raw: '(abc'
    })

    const unclosedNamed = parseRegexAst('(?<foo')
    expect(unclosedNamed).toMatchObject({
      type: 'group',
      kind: 'capture',
      name: undefined,
      index: undefined
    })
  })

  it('parses escapes including classes, unicode, hex, backreferences, escaped literals, and trailing backslash', () => {
    const ast = parseRegexAst('\\d\\u{1F600}\\u0041\\x42\\p{L}\\P{Nd}\\k<id>\\1\\.\\*')
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    expect(ast.nodes[0]).toMatchObject({ type: 'escape', code: 'd' })
    expect(ast.nodes[1]).toMatchObject({ type: 'escape', code: 'u{1F600}' })
    expect(ast.nodes[2]).toMatchObject({ type: 'escape', code: 'u0041' })
    expect(ast.nodes[3]).toMatchObject({ type: 'escape', code: 'x42' })
    expect(ast.nodes[4]).toMatchObject({ type: 'escape', code: 'p{L}' })
    expect(ast.nodes[5]).toMatchObject({ type: 'escape', code: 'P{Nd}' })
    expect(ast.nodes[6]).toMatchObject({ type: 'escape', code: 'k<id>' })
    expect(ast.nodes[7]).toMatchObject({ type: 'escape', code: '1' })
    // Escaped punctuation merges into a literal node
    expect(ast.nodes[8]).toMatchObject({ type: 'literal', raw: '\\.\\*', value: '.*' })

    const trailing = parseRegexAst('abc\\')
    expect(trailing).toMatchObject({ type: 'literal', raw: 'abc\\', value: 'abc\\' })
  })

  it('parses greedy, lazy, and possessive quantifiers including range quantifiers', () => {
    const ast = parseRegexAst('a*b+?c??d{3}e{2,}f{2,5}?g{1,4}+h{bad}')
    expect(ast.type).toBe('sequence')
    if (ast.type !== 'sequence') return

    expect(ast.nodes[0]).toMatchObject({
      type: 'quantifier',
      kind: '*',
      min: 0,
      max: null,
      mode: 'greedy'
    })
    expect(ast.nodes[1]).toMatchObject({
      type: 'quantifier',
      kind: '+',
      min: 1,
      max: null,
      mode: 'lazy'
    })
    expect(ast.nodes[2]).toMatchObject({
      type: 'quantifier',
      kind: '?',
      min: 0,
      max: 1,
      mode: 'lazy'
    })
    expect(ast.nodes[3]).toMatchObject({
      type: 'quantifier',
      kind: 'range',
      min: 3,
      max: 3,
      mode: 'greedy'
    })
    expect(ast.nodes[4]).toMatchObject({
      type: 'quantifier',
      kind: 'range',
      min: 2,
      max: null,
      mode: 'greedy'
    })
    expect(ast.nodes[5]).toMatchObject({
      type: 'quantifier',
      kind: 'range',
      min: 2,
      max: 5,
      mode: 'lazy'
    })
    expect(ast.nodes[6]).toMatchObject({
      type: 'quantifier',
      kind: 'range',
      min: 1,
      max: 4,
      mode: 'possessive'
    })
    expect(ast.nodes[7]).toMatchObject({ type: 'literal', value: 'h{bad}' })
  })
})

describe('extractGroupDefs and findAstNodeById', () => {
  it('extracts capturing groups across sequences, alternations, quantifiers, and nested groups', () => {
    const groups = extractGroupDefs('(?:skip)|(a)+|(?<outer>(?<inner>\\d))(?=look)')
    expect(groups).toHaveLength(3)
    expect(groups.map((g) => ({ index: g.index, name: g.name }))).toEqual([
      { index: 1, name: undefined },
      { index: 2, name: 'outer' },
      { index: 3, name: 'inner' }
    ])
    for (const group of groups) {
      expect(group.span).toBeDefined()
      expect(group.nodeId).toBeTruthy()
    }
  })

  it('finds AST nodes inside sequences, alternations, groups, and quantifiers', () => {
    const ast = parseRegexAst('(a|b+)')
    expect(ast.type).toBe('group')
    if (ast.type !== 'group') return

    expect(findAstNodeById(ast, ast.id)).toBe(ast)
    expect(ast.body.type).toBe('alternation')
    if (ast.body.type !== 'alternation') return

    const quantNode = ast.body.branches[1]
    expect(quantNode.type).toBe('quantifier')
    if (quantNode.type !== 'quantifier') return

    expect(findAstNodeById(ast, quantNode.id)).toBe(quantNode)
    expect(findAstNodeById(ast, quantNode.child.id)).toBe(quantNode.child)
    expect(findAstNodeById(ast, 'missing-node')).toBeNull()

    const seqAst = parseRegexAst('a\\d')
    expect(seqAst.type).toBe('sequence')
    if (seqAst.type !== 'sequence') return
    expect(findAstNodeById(seqAst, seqAst.nodes[1].id)).toBe(seqAst.nodes[1])
    expect(findAstNodeById(seqAst, 'missing-in-seq')).toBeNull()
  })
})

describe('tokenizeRegexPattern', () => {
  it('tokenizes valid patterns with exact spans and group indices', () => {
    const pattern =
      '^foo(?:a)(?P<p>\\d)(?<=x)(?<!y)(?>z)(?i)(?m:q)(?@)[a\\]b][^]c].*+?{2,4}?|\\u{41}\\u0042\\x43\\k<p>$'
    const tokens = tokenizeRegexPattern(pattern)

    expect(tokens.map((t) => pattern.slice(t.start, t.end)).join('')).toBe(pattern)
    expect(tokens.some((t) => t.kind === 'error')).toBe(false)
    expect(tokens.filter((t) => t.kind === 'group' && t.groupIndex === 1)).toHaveLength(2)
    expect(tokens.filter((t) => t.kind === 'charClass')).toHaveLength(2)
    expect(tokens.filter((t) => t.kind === 'anchor')).toHaveLength(2)
    expect(tokens.some((t) => t.kind === 'dot')).toBe(true)
    expect(tokens.some((t) => t.kind === 'alternation')).toBe(true)
    expect(tokens.some((t) => t.kind === 'quantifier')).toBe(true)
    expect(tokens.some((t) => t.kind === 'escape')).toBe(true)
    expect(tokens.some((t) => t.kind === 'literal')).toBe(true)
  })

  it('marks unclosed classes, unclosed groups, unmatched ), unclosed named group, and trailing \\ as errors', () => {
    const trailingSlash = tokenizeRegexPattern('a\\')
    expect(trailingSlash[trailingSlash.length - 1]).toMatchObject({
      kind: 'error',
      start: 1,
      end: 2
    })

    const unclosedClass = tokenizeRegexPattern('[abc')
    expect(unclosedClass).toEqual([{ kind: 'error', start: 0, end: 4 }])

    const unclosedGroup = tokenizeRegexPattern('(?<name')
    expect(unclosedGroup[0].kind).toBe('error')

    const unmatchedClose = tokenizeRegexPattern('a)b')
    expect(unmatchedClose.find((t) => t.kind === 'error')).toMatchObject({ start: 1, end: 2 })
  })
})

describe('explainRegex', () => {
  it('returns empty array for empty pattern and explains all AST node types', () => {
    expect(explainRegex('')).toEqual([])

    const items = explainRegex(
      '^a.\\d\\D\\w\\W\\s\\S\\b\\B\\n\\r\\t\\f\\p{L}\\P{N}\\k<g>\\1[a][^b](c)(?:d)(?=e)(?!f)(?<=g)(?<!h)(?>i)(?i)(?m:j)(k)?(l)+?(m){1}(n){2,}?(o){2,4}+p++$'
    )

    const titles = items.map((i) => i.title)
    expect(titles).toContain('Start anchor (^)')
    expect(titles).toContain('End anchor ($)')
    expect(titles).toContain('Wildcard (.)')
    expect(titles).toContain('Digit')
    expect(titles).toContain('Non-digit')
    expect(titles).toContain('Word character')
    expect(titles).toContain('Non-word character')
    expect(titles).toContain('Whitespace')
    expect(titles).toContain('Non-whitespace')
    expect(titles).toContain('Word boundary')
    expect(titles).toContain('Non-word boundary')
    expect(titles).toContain('Newline')
    expect(titles).toContain('Carriage return')
    expect(titles).toContain('Tab')
    expect(titles).toContain('Unicode property (L)')
    expect(titles).toContain('Negated Unicode property (N)')
    expect(titles).toContain('Named backreference')
    expect(titles).toContain('Backreference #1')
    expect(titles).toContain('Character class')
    expect(titles).toContain('Negated character class')
    expect(titles).toContain('Capture group #1')
    expect(titles).toContain('Non-capturing group')
    expect(titles).toContain('Positive lookahead')
    expect(titles).toContain('Negative lookahead')
    expect(titles).toContain('Positive lookbehind')
    expect(titles).toContain('Negative lookbehind')
    expect(titles).toContain('Atomic group (PCRE2)')
    expect(titles).toContain('Inline flags (i)')
    expect(titles).toContain('Inline flags (m)')
    expect(titles).toContain('Optional capture group #2')
    expect(titles).toContain('Capture group #3 (one or more times (lazy))')
    expect(titles).toContain('Capture group #4 (exactly 1 time)')
    expect(titles).toContain('Capture group #5 (2 or more times (lazy))')
    expect(titles).toContain('Capture group #6 (between 2 and 4 times (possessive))')
    expect(titles).toContain('Literal text · Quantifier')
  })

  it('explains alternations with empty branches and optional non-capture/named groups', () => {
    const altItems = explainRegex('a||b')
    expect(altItems).toHaveLength(1)
    expect(altItems[0].title).toBe('Alternation (3 branches)')
    expect(altItems[0].children?.[1].title).toBe('Branch #2 (empty)')

    const optionalGroups = explainRegex('(?:ab)??(?<n>x)?+(y)*')
    expect(optionalGroups[0].title).toBe('Optional non-capturing group')
    expect(optionalGroups[0].description).toContain('lazy')
    expect(optionalGroups[1].title).toBe('Optional named capture group "n" (#1)')
    expect(optionalGroups[1].description).toContain('possessive')
    expect(optionalGroups[2].title).toBe('Capture group #2 (zero or more times)')
  })
})
