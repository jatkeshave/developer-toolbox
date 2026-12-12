import { describe, expect, it } from 'vitest'
import { parseRegexAst } from './parser'
import {
  insertAstSibling,
  removeAstNode,
  reorderSequenceNodes,
  serializeRegexAst,
  updateAstNode
} from './serializer'
import type { RegexAstNode } from './types'

const makeLiteral = (id: string, value: string): RegexAstNode => ({
  id,
  span: { start: 0, end: value.length },
  type: 'literal',
  raw: value,
  value
})

describe('serializeRegexAst', () => {
  it('round-trips every group kind, quantifier mode/range, charClass, escape, anchor, dot, and literal', () => {
    const patterns = [
      '^abc\\d+$',
      '(a)(?:b)(?<name>c)(?=d)(?!e)(?<=f)(?<!g)(?>h)',
      '(?i)(?im:abc)',
      'a*b+?c??d{3}e{2,}f{2,5}+',
      '[a-z][^0-9]',
      'cat|dog'
    ]

    for (const pattern of patterns) {
      expect(serializeRegexAst(parseRegexAst(pattern))).toBe(pattern)
    }
  })

  it('escapes regex metacharacters in literal nodes and wraps complex quantifier children', () => {
    const literalMetachars = makeLiteral('lit-1', 'a.b+c?^$()[]{}|\\')
    expect(serializeRegexAst(literalMetachars)).toBe('a\\.b\\+c\\?\\^\\$\\(\\)\\[\\]\\{\\}\\|\\\\')

    const quantifiedMultiLit: RegexAstNode = {
      id: 'q-1',
      span: { start: 0, end: 3 },
      type: 'quantifier',
      raw: '(?:ab)+',
      kind: '+',
      min: 1,
      max: null,
      mode: 'greedy',
      child: makeLiteral('lit-2', 'ab')
    }
    expect(serializeRegexAst(quantifiedMultiLit)).toBe('(?:ab)+')

    const quantifiedAlt: RegexAstNode = {
      id: 'q-2',
      span: { start: 0, end: 5 },
      type: 'quantifier',
      raw: '(?:a|b)*',
      kind: '*',
      min: 0,
      max: null,
      mode: 'lazy',
      child: parseRegexAst('a|b')
    }
    expect(serializeRegexAst(quantifiedAlt)).toBe('(?:a|b)*?')

    const quantifiedSeq: RegexAstNode = {
      id: 'q-3',
      span: { start: 0, end: 4 },
      type: 'quantifier',
      raw: '(?:\\da){2}',
      kind: 'range',
      min: 2,
      max: 2,
      mode: 'possessive',
      child: parseRegexAst('\\da')
    }
    expect(serializeRegexAst(quantifiedSeq)).toBe('(?:\\da){2}+')

    const unnamedNamedGroup: RegexAstNode = {
      id: 'g-1',
      span: { start: 0, end: 4 },
      type: 'group',
      raw: '(?<>x)',
      kind: 'named',
      body: makeLiteral('lit-3', 'x')
    }
    expect(serializeRegexAst(unnamedNamedGroup)).toBe('(?<group>x)')
  })
})

describe('updateAstNode', () => {
  it('updates nodes across root, sequence, alternation, group, and quantifier, leaving leaves intact', () => {
    const ast = parseRegexAst('(a|b+)')
    const updatedRoot = updateAstNode(ast, ast.id, (n) =>
      n.type === 'group' ? { ...n, kind: 'nonCapture' } : n
    )
    expect(serializeRegexAst(updatedRoot)).toBe('(?:a|b+)')

    const seqAst = parseRegexAst('x\\d')
    expect(seqAst.type).toBe('sequence')
    if (seqAst.type !== 'sequence') return
    const updatedSeq = updateAstNode(seqAst, seqAst.nodes[1].id, () => makeLiteral('u1', 'y'))
    expect(serializeRegexAst(updatedSeq)).toBe('xy')

    if (ast.type !== 'group' || ast.body.type !== 'alternation') return
    const quantNode = ast.body.branches[1]
    expect(quantNode.type).toBe('quantifier')
    if (quantNode.type !== 'quantifier') return

    const updatedDeep = updateAstNode(ast, quantNode.child.id, () => makeLiteral('u2', 'z'))
    expect(serializeRegexAst(updatedDeep)).toBe('(a|z+)')

    const unchanged = updateAstNode(ast, 'non-existent', () => makeLiteral('u3', 'noop'))
    expect(serializeRegexAst(unchanged)).toBe('(a|b+)')
  })
})

describe('insertAstSibling', () => {
  it('inserts siblings before and after root, sequence items, alternations, groups, and quantifiers', () => {
    const single = makeLiteral('root', 'a')
    expect(
      serializeRegexAst(insertAstSibling(single, 'root', makeLiteral('b', 'b'), 'before'))
    ).toBe('ba')
    expect(
      serializeRegexAst(insertAstSibling(single, 'root', makeLiteral('b', 'b'), 'after'))
    ).toBe('ab')
    expect(serializeRegexAst(insertAstSibling(single, 'missing', makeLiteral('b', 'b')))).toBe('a')

    const complex = parseRegexAst('x(y|z+)\\d')
    expect(complex.type).toBe('sequence')
    if (complex.type !== 'sequence') return

    const groupNode = complex.nodes[1]
    expect(groupNode.type).toBe('group')
    if (groupNode.type !== 'group' || groupNode.body.type !== 'alternation') return

    const quantNode = groupNode.body.branches[1]
    expect(quantNode.type).toBe('quantifier')
    if (quantNode.type !== 'quantifier') return

    const insertedDeep = insertAstSibling(
      complex,
      quantNode.child.id,
      makeLiteral('ins', 'w'),
      'before'
    )
    expect(serializeRegexAst(insertedDeep)).toBe('x(y|(?:wz)+)\\d')

    const nestedSeq = parseRegexAst('(ab\\d)')
    if (nestedSeq.type !== 'group' || nestedSeq.body.type !== 'sequence') return
    const insertedInsideGroupSeq = insertAstSibling(
      nestedSeq,
      nestedSeq.body.nodes[1].id,
      makeLiteral('ins2', '_'),
      'before'
    )
    expect(serializeRegexAst(insertedInsideGroupSeq)).toBe('(ab_\\d)')
  })
})

describe('removeAstNode', () => {
  it('removes nodes at root, sequence, alternation, group, and quantifier levels', () => {
    const rootLit = makeLiteral('r', 'a')
    expect(serializeRegexAst(removeAstNode(rootLit, 'r'))).toBe('')
    expect(serializeRegexAst(removeAstNode(rootLit, 'missing'))).toBe('a')

    const seq = parseRegexAst('a\\d.')
    expect(seq.type).toBe('sequence')
    if (seq.type !== 'sequence') return
    const seqAfterOne = removeAstNode(seq, seq.nodes[0].id)
    expect(serializeRegexAst(seqAfterOne)).toBe('\\d.')
    expect(seqAfterOne.type).toBe('sequence')
    if (seqAfterOne.type !== 'sequence') return
    const seqUnwrapped = removeAstNode(seqAfterOne, seqAfterOne.nodes[0].id)
    expect(seqUnwrapped.type).toBe('dot')
    expect(serializeRegexAst(seqUnwrapped)).toBe('.')

    const alt = parseRegexAst('a|b|c')
    expect(alt.type).toBe('alternation')
    if (alt.type !== 'alternation') return
    const altTwo = removeAstNode(alt, alt.branches[1].id)
    expect(serializeRegexAst(altTwo)).toBe('a|c')
    if (altTwo.type !== 'alternation') return
    const altOne = removeAstNode(altTwo, altTwo.branches[0].id)
    expect(serializeRegexAst(altOne)).toBe('c')
    expect(altOne.type).toBe('literal')

    // Removing the only branch inside a two-branch alternation after filtering both
    const sameIdAlt: RegexAstNode = {
      id: 'alt',
      span: { start: 0, end: 3 },
      type: 'alternation',
      raw: 'a|b',
      branches: [makeLiteral('dup', 'a'), makeLiteral('dup', 'b')]
    }
    expect(serializeRegexAst(removeAstNode(sameIdAlt, 'dup'))).toBe('')

    const grouped = parseRegexAst('(x+)')
    expect(grouped.type).toBe('group')
    if (grouped.type !== 'group') return
    expect(serializeRegexAst(removeAstNode(grouped, grouped.body.id))).toBe('()')

    const quant = grouped.body
    expect(quant.type).toBe('quantifier')
    if (quant.type !== 'quantifier') return
    expect(serializeRegexAst(removeAstNode(grouped, quant.child.id))).toBe('()')

    const nestedQuant = parseRegexAst('(?:ab)+')
    if (nestedQuant.type !== 'quantifier' || nestedQuant.child.type !== 'group') return
    const nestedChild = nestedQuant.child
    if (nestedChild.body.type !== 'literal') return
    const afterNestedQuantRemove = removeAstNode(nestedQuant, nestedChild.body.id)
    expect(serializeRegexAst(afterNestedQuantRemove)).toBe('(?:)+')
  })
})

describe('reorderSequenceNodes', () => {
  it('reorders nodes in target and nested sequences and ignores out-of-bounds or no-op indices', () => {
    const seq = parseRegexAst('a\\d.')
    expect(seq.type).toBe('sequence')
    if (seq.type !== 'sequence') return

    expect(serializeRegexAst(reorderSequenceNodes(seq, seq.id, 0, 2))).toBe('\\d.a')
    expect(serializeRegexAst(reorderSequenceNodes(seq, seq.id, 2, 0))).toBe('.a\\d')
    expect(reorderSequenceNodes(seq, seq.id, -1, 1)).toBe(seq)
    expect(reorderSequenceNodes(seq, seq.id, 0, 99)).toBe(seq)
    expect(reorderSequenceNodes(seq, seq.id, 1, 1)).toBe(seq)

    const nested = parseRegexAst('^(a\\d.|b\\w)+$')
    expect(nested.type).toBe('sequence')
    if (nested.type !== 'sequence') return
    const quant = nested.nodes[1]
    expect(quant.type).toBe('quantifier')
    if (quant.type !== 'quantifier' || quant.child.type !== 'group') return
    const alt = quant.child.body
    expect(alt.type).toBe('alternation')
    if (alt.type !== 'alternation') return
    const branchSeq = alt.branches[0]
    expect(branchSeq.type).toBe('sequence')
    if (branchSeq.type !== 'sequence') return

    const reordered = reorderSequenceNodes(nested, branchSeq.id, 0, 2)
    expect(serializeRegexAst(reordered)).toBe('^(\\d.a|b\\w)+$')

    const untouched = reorderSequenceNodes(nested, 'missing-seq', 0, 1)
    expect(serializeRegexAst(untouched)).toBe('^(a\\d.|b\\w)+$')
  })
})
