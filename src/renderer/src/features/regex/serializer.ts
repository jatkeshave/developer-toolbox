import type { RegexAstNode, RegexQuantifierMode } from './types'

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function quantModeSuffix(mode: RegexQuantifierMode): string {
  if (mode === 'lazy') return '?'
  if (mode === 'possessive') return '+'
  return ''
}

export function serializeRegexAst(node: RegexAstNode): string {
  switch (node.type) {
    case 'sequence':
      return node.nodes.map(serializeRegexAst).join('')

    case 'alternation':
      return node.branches.map(serializeRegexAst).join('|')

    case 'group': {
      const bodyStr = serializeRegexAst(node.body)
      switch (node.kind) {
        case 'capture':
          return `(${bodyStr})`
        case 'named':
          return `(?<${node.name ?? 'group'}>${bodyStr})`
        case 'nonCapture':
          return `(?:${bodyStr})`
        case 'lookahead':
          return `(?=${bodyStr})`
        case 'negativeLookahead':
          return `(?!${bodyStr})`
        case 'lookbehind':
          return `(?<=${bodyStr})`
        case 'negativeLookbehind':
          return `(?<!${bodyStr})`
        case 'atomic':
          return `(?>${bodyStr})`
        case 'inlineFlags': {
          const flags = node.flags ?? ''
          if (node.body.type === 'sequence' && node.body.nodes.length === 0) {
            return `(?${flags})`
          }
          return `(?${flags}:${bodyStr})`
        }
      }
      break
    }

    case 'quantifier': {
      const needsWrap =
        (node.child.type === 'sequence' && node.child.nodes.length > 1) ||
        node.child.type === 'alternation' ||
        (node.child.type === 'literal' && node.child.value.length > 1)
      const childStr = serializeRegexAst(node.child)
      const base = needsWrap ? `(?:${childStr})` : childStr

      let quant: string
      if (node.kind === '*' || node.kind === '+' || node.kind === '?') {
        quant = node.kind
      } else if (node.max === node.min) {
        quant = `{${node.min}}`
      } else if (node.max === null) {
        quant = `{${node.min},}`
      } else {
        quant = `{${node.min},${node.max}}`
      }

      return `${base}${quant}${quantModeSuffix(node.mode)}`
    }

    case 'charClass':
      return `[${node.negated ? '^' : ''}${node.body}]`

    case 'escape':
      return `\\${node.code}`

    case 'anchor':
      return node.kind === 'start' ? '^' : '$'

    case 'dot':
      return '.'

    case 'literal':
      return escapeRegexLiteral(node.value)
  }
}

export function updateAstNode(
  root: RegexAstNode,
  targetId: string,
  updater: (node: RegexAstNode) => RegexAstNode
): RegexAstNode {
  if (root.id === targetId) {
    return updater(root)
  }

  switch (root.type) {
    case 'sequence':
      return {
        ...root,
        nodes: root.nodes.map((child) => updateAstNode(child, targetId, updater))
      }
    case 'alternation':
      return {
        ...root,
        branches: root.branches.map((branch) => updateAstNode(branch, targetId, updater))
      }
    case 'group':
      return {
        ...root,
        body: updateAstNode(root.body, targetId, updater)
      }
    case 'quantifier':
      return {
        ...root,
        child: updateAstNode(root.child, targetId, updater)
      }
    default:
      return root
  }
}

function makeSequencePair(
  first: RegexAstNode,
  second: RegexAstNode,
  idPrefix: string
): RegexAstNode {
  return {
    id: idPrefix,
    span: {
      start: Math.min(first.span.start, second.span.start),
      end: Math.max(first.span.end, second.span.end)
    },
    type: 'sequence',
    raw: '',
    nodes: [first, second]
  }
}

export function insertAstSibling(
  root: RegexAstNode,
  targetId: string,
  newNode: RegexAstNode,
  position: 'before' | 'after' = 'after'
): RegexAstNode {
  if (root.id === targetId) {
    return position === 'before'
      ? makeSequencePair(newNode, root, `${root.id}-seq`)
      : makeSequencePair(root, newNode, `${root.id}-seq`)
  }

  switch (root.type) {
    case 'sequence': {
      const idx = root.nodes.findIndex((n) => n.id === targetId)
      if (idx !== -1) {
        const nextNodes = [...root.nodes]
        nextNodes.splice(position === 'before' ? idx : idx + 1, 0, newNode)
        return { ...root, nodes: nextNodes }
      }
      return {
        ...root,
        nodes: root.nodes.map((n) => insertAstSibling(n, targetId, newNode, position))
      }
    }
    case 'alternation':
      return {
        ...root,
        branches: root.branches.map((b) => insertAstSibling(b, targetId, newNode, position))
      }
    case 'group':
      return {
        ...root,
        body: insertAstSibling(root.body, targetId, newNode, position)
      }
    case 'quantifier':
      return {
        ...root,
        child: insertAstSibling(root.child, targetId, newNode, position)
      }
    default:
      return root
  }
}

function emptySeqFrom(node: RegexAstNode): RegexAstNode {
  return {
    id: `${node.id}-empty`,
    span: { start: node.span.start, end: node.span.start },
    type: 'sequence',
    raw: '',
    nodes: []
  }
}

export function removeAstNode(root: RegexAstNode, targetId: string): RegexAstNode {
  if (root.id === targetId) {
    return emptySeqFrom(root)
  }

  switch (root.type) {
    case 'sequence': {
      const filtered = root.nodes
        .filter((n) => n.id !== targetId)
        .map((n) => removeAstNode(n, targetId))
      if (filtered.length === 1) return filtered[0]
      return { ...root, nodes: filtered }
    }
    case 'alternation': {
      const filtered = root.branches
        .filter((b) => b.id !== targetId)
        .map((b) => removeAstNode(b, targetId))
      if (filtered.length === 0) return emptySeqFrom(root)
      if (filtered.length === 1) return filtered[0]
      return { ...root, branches: filtered }
    }
    case 'group':
      return {
        ...root,
        body:
          root.body.id === targetId ? emptySeqFrom(root.body) : removeAstNode(root.body, targetId)
      }
    case 'quantifier':
      if (root.child.id === targetId) {
        return emptySeqFrom(root)
      }
      return {
        ...root,
        child: removeAstNode(root.child, targetId)
      }
    default:
      return root
  }
}

export function reorderSequenceNodes(
  root: RegexAstNode,
  sequenceId: string,
  fromIndex: number,
  toIndex: number
): RegexAstNode {
  if (root.type === 'sequence' && root.id === sequenceId) {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= root.nodes.length ||
      toIndex >= root.nodes.length ||
      fromIndex === toIndex
    ) {
      return root
    }
    const nextNodes = [...root.nodes]
    const [moved] = nextNodes.splice(fromIndex, 1)
    nextNodes.splice(toIndex, 0, moved)
    return { ...root, nodes: nextNodes }
  }

  switch (root.type) {
    case 'sequence':
      return {
        ...root,
        nodes: root.nodes.map((n) => reorderSequenceNodes(n, sequenceId, fromIndex, toIndex))
      }
    case 'alternation':
      return {
        ...root,
        branches: root.branches.map((b) => reorderSequenceNodes(b, sequenceId, fromIndex, toIndex))
      }
    case 'group':
      return {
        ...root,
        body: reorderSequenceNodes(root.body, sequenceId, fromIndex, toIndex)
      }
    case 'quantifier':
      return {
        ...root,
        child: reorderSequenceNodes(root.child, sequenceId, fromIndex, toIndex)
      }
    default:
      return root
  }
}
