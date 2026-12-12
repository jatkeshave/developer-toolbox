import type {
  ExplanationItem,
  RegexAstNode,
  RegexGroupDef,
  RegexGroupKind,
  RegexQuantifierKind,
  RegexQuantifierMode,
  RegexToken
} from './types'

interface ParserState {
  pattern: string
  pos: number
  groupCount: number
  nextId: number
}

function allocId(state: ParserState): string {
  const id = `n-${state.nextId}`
  state.nextId += 1
  return id
}

function emptySequence(state: ParserState, pos: number): RegexAstNode {
  return {
    id: allocId(state),
    span: { start: pos, end: pos },
    type: 'sequence',
    raw: '',
    nodes: []
  }
}

function parseAlternation(state: ParserState, stopAtParen: boolean): RegexAstNode {
  const start = state.pos
  const branches: RegexAstNode[] = [parseSequence(state, stopAtParen)]

  while (state.pos < state.pattern.length && state.pattern[state.pos] === '|') {
    state.pos += 1
    branches.push(parseSequence(state, stopAtParen))
  }

  if (branches.length === 1) {
    return branches[0]
  }

  return {
    id: allocId(state),
    span: { start, end: state.pos },
    type: 'alternation',
    raw: state.pattern.slice(start, state.pos),
    branches
  }
}

function parseSequence(state: ParserState, stopAtParen: boolean): RegexAstNode {
  const start = state.pos
  const nodes: RegexAstNode[] = []

  while (state.pos < state.pattern.length) {
    const ch = state.pattern[state.pos]
    if (ch === '|') break
    if (stopAtParen && ch === ')') break

    const atom = parseAtom(state)
    if (!atom) break

    const quantified = parseQuantifier(state, atom)
    const prev = nodes[nodes.length - 1]
    if (prev && prev.type === 'literal' && quantified.type === 'literal') {
      prev.raw += quantified.raw
      prev.value += quantified.value
      prev.span = { start: prev.span.start, end: quantified.span.end }
    } else {
      nodes.push(quantified)
    }
  }

  if (nodes.length === 0) {
    return emptySequence(state, start)
  }
  if (nodes.length === 1) {
    return nodes[0]
  }

  return {
    id: allocId(state),
    span: { start, end: state.pos },
    type: 'sequence',
    raw: state.pattern.slice(start, state.pos),
    nodes
  }
}

function parseAtom(state: ParserState): RegexAstNode | null {
  const { pattern, pos } = state
  if (pos >= pattern.length) return null

  const ch = pattern[pos]

  if (ch === '(') {
    return parseGroup(state)
  }

  if (ch === '[') {
    return parseCharClass(state)
  }

  if (ch === '\\') {
    return parseEscape(state)
  }

  if (ch === '^') {
    state.pos += 1
    return {
      id: allocId(state),
      span: { start: pos, end: pos + 1 },
      type: 'anchor',
      raw: '^',
      kind: 'start'
    }
  }

  if (ch === '$') {
    state.pos += 1
    return {
      id: allocId(state),
      span: { start: pos, end: pos + 1 },
      type: 'anchor',
      raw: '$',
      kind: 'end'
    }
  }

  if (ch === '.') {
    state.pos += 1
    return {
      id: allocId(state),
      span: { start: pos, end: pos + 1 },
      type: 'dot',
      raw: '.'
    }
  }

  state.pos += 1
  return {
    id: allocId(state),
    span: { start: pos, end: pos + 1 },
    type: 'literal',
    raw: ch,
    value: ch
  }
}

function parseGroup(state: ParserState): RegexAstNode {
  const start = state.pos
  const id = allocId(state)
  state.pos += 1 // consume '('

  let kind: RegexGroupKind = 'capture'
  let name: string | undefined
  let index: number | undefined
  let inlineFlags: string | undefined
  let isStandaloneFlagModifier = false

  if (state.pattern[state.pos] === '?') {
    const rest = state.pattern.slice(state.pos)
    const flagMatch = /^\?([imsux-]+)([:)])/.exec(rest)
    if (rest.startsWith('?:')) {
      kind = 'nonCapture'
      state.pos += 2
    } else if (rest.startsWith('?>')) {
      kind = 'atomic'
      state.pos += 2
    } else if (rest.startsWith('?=')) {
      kind = 'lookahead'
      state.pos += 2
    } else if (rest.startsWith('?!')) {
      kind = 'negativeLookahead'
      state.pos += 2
    } else if (rest.startsWith('?<=')) {
      kind = 'lookbehind'
      state.pos += 3
    } else if (rest.startsWith('?<!')) {
      kind = 'negativeLookbehind'
      state.pos += 3
    } else if (rest.startsWith('?<') || rest.startsWith('?P<')) {
      const prefixLen = rest.startsWith('?P<') ? 3 : 2
      const closeAngle = state.pattern.indexOf('>', state.pos + prefixLen)
      if (closeAngle !== -1) {
        kind = 'named'
        name = state.pattern.slice(state.pos + prefixLen, closeAngle)
        state.groupCount += 1
        index = state.groupCount
        state.pos = closeAngle + 1
      } else {
        state.pos += prefixLen
      }
    } else if (flagMatch) {
      kind = 'inlineFlags'
      inlineFlags = flagMatch[1]
      state.pos += 1 + inlineFlags.length
      if (flagMatch[2] === ':') {
        state.pos += 1 // consume ':'
      } else {
        isStandaloneFlagModifier = true
      }
    } else {
      kind = 'nonCapture'
      state.pos += 1
    }
  } else {
    state.groupCount += 1
    index = state.groupCount
  }

  const body = isStandaloneFlagModifier
    ? emptySequence(state, state.pos)
    : parseAlternation(state, true)

  if (state.pattern[state.pos] === ')') {
    state.pos += 1
  }

  return {
    id,
    span: { start, end: state.pos },
    type: 'group',
    raw: state.pattern.slice(start, state.pos),
    kind,
    index,
    name,
    ...(inlineFlags !== undefined ? { flags: inlineFlags } : {}),
    body
  }
}

function parseCharClass(state: ParserState): RegexAstNode {
  const start = state.pos
  const id = allocId(state)
  state.pos += 1 // consume '['

  let negated = false
  if (state.pattern[state.pos] === '^') {
    negated = true
    state.pos += 1
  }

  const bodyStart = state.pos
  if (state.pattern[state.pos] === ']') {
    state.pos += 1
  }

  while (state.pos < state.pattern.length) {
    const ch = state.pattern[state.pos]
    if (ch === '\\' && state.pos + 1 < state.pattern.length) {
      state.pos += 2
      continue
    }
    if (ch === ']') {
      const body = state.pattern.slice(bodyStart, state.pos)
      state.pos += 1
      return {
        id,
        span: { start, end: state.pos },
        type: 'charClass',
        raw: state.pattern.slice(start, state.pos),
        negated,
        body
      }
    }
    state.pos += 1
  }

  return {
    id,
    span: { start, end: state.pos },
    type: 'charClass',
    raw: state.pattern.slice(start, state.pos),
    negated,
    body: state.pattern.slice(bodyStart, state.pos)
  }
}

function parseEscape(state: ParserState): RegexAstNode {
  const start = state.pos
  const id = allocId(state)
  state.pos += 1 // consume '\'
  if (state.pos >= state.pattern.length) {
    return {
      id,
      span: { start, end: state.pos },
      type: 'literal',
      raw: '\\',
      value: '\\'
    }
  }

  const ch = state.pattern[state.pos]
  state.pos += 1

  if ((ch === 'u' || ch === 'p' || ch === 'P') && state.pattern[state.pos] === '{') {
    const closeBrace = state.pattern.indexOf('}', state.pos + 1)
    if (closeBrace !== -1) {
      state.pos = closeBrace + 1
    }
  } else if (ch === 'u' && /^[0-9a-fA-F]{4}/.test(state.pattern.slice(state.pos))) {
    state.pos += 4
  } else if (ch === 'x' && /^[0-9a-fA-F]{2}/.test(state.pattern.slice(state.pos))) {
    state.pos += 2
  } else if (ch === 'k' && state.pattern[state.pos] === '<') {
    const closeAngle = state.pattern.indexOf('>', state.pos + 1)
    if (closeAngle !== -1) {
      state.pos = closeAngle + 1
    }
  }

  const raw = state.pattern.slice(start, state.pos)
  const code = raw.slice(1)

  if (
    /^[dDwWsSbBnrftv0]$/.test(code) ||
    code.startsWith('u') ||
    code.startsWith('x') ||
    code.startsWith('p{') ||
    code.startsWith('P{') ||
    code.startsWith('k') ||
    /^[1-9]\d*$/.test(code)
  ) {
    return {
      id,
      span: { start, end: state.pos },
      type: 'escape',
      raw,
      code
    }
  }

  return {
    id,
    span: { start, end: state.pos },
    type: 'literal',
    raw,
    value: ch
  }
}

function parseQuantifier(state: ParserState, child: RegexAstNode): RegexAstNode {
  if (state.pos >= state.pattern.length) return child

  const ch = state.pattern[state.pos]
  let kind: RegexQuantifierKind | null = null
  let min = 0
  let max: number | null = null
  const quantStart = state.pos

  if (ch === '*') {
    kind = '*'
    min = 0
    max = null
    state.pos += 1
  } else if (ch === '+') {
    kind = '+'
    min = 1
    max = null
    state.pos += 1
  } else if (ch === '?') {
    kind = '?'
    min = 0
    max = 1
    state.pos += 1
  } else if (ch === '{') {
    const rangeMatch = /^\{(\d+)(?:,(\d*))?\}/.exec(state.pattern.slice(state.pos))
    if (rangeMatch) {
      kind = 'range'
      min = Number.parseInt(rangeMatch[1], 10)
      if (rangeMatch[2] === undefined) {
        max = min
      } else if (rangeMatch[2] === '') {
        max = null
      } else {
        max = Number.parseInt(rangeMatch[2], 10)
      }
      state.pos += rangeMatch[0].length
    }
  }

  if (!kind) return child

  let mode: RegexQuantifierMode = 'greedy'
  if (state.pattern[state.pos] === '?') {
    mode = 'lazy'
    state.pos += 1
  } else if (state.pattern[state.pos] === '+') {
    mode = 'possessive'
    state.pos += 1
  }

  return {
    id: allocId(state),
    span: { start: child.span.start, end: state.pos },
    type: 'quantifier',
    raw: child.raw + state.pattern.slice(quantStart, state.pos),
    kind,
    min,
    max,
    mode,
    child
  }
}

export function parseRegexAst(pattern: string): RegexAstNode {
  const state: ParserState = {
    pattern,
    pos: 0,
    groupCount: 0,
    nextId: 1
  }
  return parseAlternation(state, false)
}

export function extractGroupDefs(pattern: string): RegexGroupDef[] {
  const ast = parseRegexAst(pattern)
  const groups: RegexGroupDef[] = []

  const walk = (node: RegexAstNode): void => {
    switch (node.type) {
      case 'sequence':
        node.nodes.forEach(walk)
        break
      case 'alternation':
        node.branches.forEach(walk)
        break
      case 'quantifier':
        walk(node.child)
        break
      case 'group':
        if (node.index !== undefined) {
          groups.push({
            index: node.index,
            name: node.name,
            span: node.span,
            nodeId: node.id
          })
        }
        walk(node.body)
        break
      default:
        break
    }
  }

  walk(ast)
  return groups
}

export function findAstNodeById(root: RegexAstNode, id: string): RegexAstNode | null {
  if (root.id === id) return root
  switch (root.type) {
    case 'sequence':
      for (const child of root.nodes) {
        const found = findAstNodeById(child, id)
        if (found) return found
      }
      return null
    case 'alternation':
      for (const branch of root.branches) {
        const found = findAstNodeById(branch, id)
        if (found) return found
      }
      return null
    case 'group':
      return findAstNodeById(root.body, id)
    case 'quantifier':
      return findAstNodeById(root.child, id)
    default:
      return null
  }
}

export function tokenizeRegexPattern(pattern: string): RegexToken[] {
  const tokens: RegexToken[] = []
  const groupStack: Array<{ tokenIdx: number; groupIndex?: number }> = []
  let groupCount = 0
  let pos = 0

  while (pos < pattern.length) {
    const ch = pattern[pos]

    if (ch === '[') {
      const start = pos
      pos += 1
      if (pattern[pos] === '^') pos += 1
      if (pattern[pos] === ']') pos += 1
      let closed = false
      while (pos < pattern.length) {
        if (pattern[pos] === '\\' && pos + 1 < pattern.length) {
          pos += 2
          continue
        }
        if (pattern[pos] === ']') {
          pos += 1
          closed = true
          break
        }
        pos += 1
      }
      tokens.push({
        kind: closed ? 'charClass' : 'error',
        start,
        end: pos
      })
      continue
    }

    if (ch === '\\') {
      const start = pos
      pos += 1
      if (pos >= pattern.length) {
        tokens.push({ kind: 'error', start, end: pos })
        break
      }
      const esc = pattern[pos]
      pos += 1
      if ((esc === 'u' || esc === 'p' || esc === 'P') && pattern[pos] === '{') {
        const closeBrace = pattern.indexOf('}', pos + 1)
        if (closeBrace !== -1) pos = closeBrace + 1
      } else if (esc === 'u' && /^[0-9a-fA-F]{4}/.test(pattern.slice(pos))) {
        pos += 4
      } else if (esc === 'x' && /^[0-9a-fA-F]{2}/.test(pattern.slice(pos))) {
        pos += 2
      } else if (esc === 'k' && pattern[pos] === '<') {
        const closeAngle = pattern.indexOf('>', pos + 1)
        if (closeAngle !== -1) pos = closeAngle + 1
      }
      tokens.push({ kind: 'escape', start, end: pos })
      continue
    }

    if (ch === '(') {
      const start = pos
      pos += 1
      let groupIndex: number | undefined

      if (pattern[pos] === '?') {
        const rest = pattern.slice(pos)
        const flagMatch = /^\?([imsux-]+)([:)])/.exec(rest)
        if (
          rest.startsWith('?:') ||
          rest.startsWith('?>') ||
          rest.startsWith('?=') ||
          rest.startsWith('?!')
        ) {
          pos += 2
        } else if (rest.startsWith('?<=') || rest.startsWith('?<!')) {
          pos += 3
        } else if (rest.startsWith('?<') || rest.startsWith('?P<')) {
          const prefixLen = rest.startsWith('?P<') ? 3 : 2
          const closeAngle = pattern.indexOf('>', pos + prefixLen)
          if (closeAngle !== -1) {
            groupCount += 1
            groupIndex = groupCount
            pos = closeAngle + 1
          } else {
            pos += prefixLen
          }
        } else if (flagMatch) {
          pos += 1 + flagMatch[1].length + (flagMatch[2] === ':' ? 1 : 0)
        } else {
          pos += 1
        }
      } else {
        groupCount += 1
        groupIndex = groupCount
      }

      const tokenIdx = tokens.length
      tokens.push({
        kind: 'group',
        start,
        end: pos,
        ...(groupIndex !== undefined ? { groupIndex } : {})
      })
      groupStack.push({ tokenIdx, groupIndex })
      continue
    }

    if (ch === ')') {
      const start = pos
      pos += 1
      const open = groupStack.pop()
      if (!open) {
        tokens.push({ kind: 'error', start, end: pos })
      } else {
        tokens.push({
          kind: 'group',
          start,
          end: pos,
          ...(open.groupIndex !== undefined ? { groupIndex: open.groupIndex } : {})
        })
      }
      continue
    }

    if (ch === '*' || ch === '+' || ch === '?') {
      const start = pos
      pos += 1
      if (pattern[pos] === '?' || pattern[pos] === '+') {
        pos += 1
      }
      tokens.push({ kind: 'quantifier', start, end: pos })
      continue
    }

    if (ch === '{') {
      const rangeMatch = /^\{(\d+)(?:,(\d*))?\}[?+]?/.exec(pattern.slice(pos))
      if (rangeMatch) {
        const start = pos
        pos += rangeMatch[0].length
        tokens.push({ kind: 'quantifier', start, end: pos })
        continue
      }
    }

    if (ch === '^' || ch === '$') {
      tokens.push({ kind: 'anchor', start: pos, end: pos + 1 })
      pos += 1
      continue
    }

    if (ch === '|') {
      tokens.push({ kind: 'alternation', start: pos, end: pos + 1 })
      pos += 1
      continue
    }

    if (ch === '.') {
      tokens.push({ kind: 'dot', start: pos, end: pos + 1 })
      pos += 1
      continue
    }

    const litStart = pos
    pos += 1
    while (pos < pattern.length) {
      const nextCh = pattern[pos]
      if (
        nextCh === '[' ||
        nextCh === '\\' ||
        nextCh === '(' ||
        nextCh === ')' ||
        nextCh === '*' ||
        nextCh === '+' ||
        nextCh === '?' ||
        nextCh === '{' ||
        nextCh === '^' ||
        nextCh === '$' ||
        nextCh === '|' ||
        nextCh === '.'
      ) {
        break
      }
      pos += 1
    }
    tokens.push({ kind: 'literal', start: litStart, end: pos })
  }

  for (const unclosed of groupStack) {
    tokens[unclosed.tokenIdx].kind = 'error'
  }

  return tokens
}

function describeQuantifier(node: Extract<RegexAstNode, { type: 'quantifier' }>): string {
  const modeLabel =
    node.mode === 'lazy' ? ' (lazy)' : node.mode === 'possessive' ? ' (possessive)' : ''
  if (node.kind === '*') return `zero or more times${modeLabel}`
  if (node.kind === '+') return `one or more times${modeLabel}`
  if (node.kind === '?') return `optionally (0 or 1 time)${modeLabel}`
  if (node.max === node.min)
    return `exactly ${node.min} time${node.min === 1 ? '' : 's'}${modeLabel}`
  if (node.max === null) return `${node.min} or more times${modeLabel}`
  return `between ${node.min} and ${node.max} times${modeLabel}`
}

function describeEscape(code: string): { title: string; description: string } {
  switch (code) {
    case 'd':
      return { title: 'Digit', description: 'Matches any ASCII digit (0-9).' }
    case 'D':
      return { title: 'Non-digit', description: 'Matches any character that is not a digit.' }
    case 'w':
      return {
        title: 'Word character',
        description: 'Matches any letter, digit, or underscore ([a-zA-Z0-9_]).'
      }
    case 'W':
      return {
        title: 'Non-word character',
        description: 'Matches any character except letters, digits, or underscores.'
      }
    case 's':
      return { title: 'Whitespace', description: 'Matches spaces, tabs, or line breaks.' }
    case 'S':
      return {
        title: 'Non-whitespace',
        description: 'Matches any character other than whitespace.'
      }
    case 'b':
      return {
        title: 'Word boundary',
        description: 'Asserts a position between word and non-word chars.'
      }
    case 'B':
      return {
        title: 'Non-word boundary',
        description: 'Asserts a position not at a word boundary.'
      }
    case 'n':
      return { title: 'Newline', description: 'Matches a line feed character (\\n).' }
    case 'r':
      return { title: 'Carriage return', description: 'Matches a carriage return character (\\r).' }
    case 't':
      return { title: 'Tab', description: 'Matches a horizontal tab character (\\t).' }
    default:
      if (code.startsWith('p{') || code.startsWith('P{')) {
        const negated = code.startsWith('P{')
        const prop = code.slice(2, -1)
        return {
          title: negated ? `Negated Unicode property (${prop})` : `Unicode property (${prop})`,
          description: negated
            ? `Matches any character NOT having Unicode property ${prop}.`
            : `Matches any character with Unicode property ${prop}.`
        }
      }
      if (code.startsWith('k<')) {
        return {
          title: 'Named backreference',
          description: `Matches the same text captured by group ${code.slice(2, -1)}.`
        }
      }
      if (/^[1-9]\d*$/.test(code)) {
        return {
          title: `Backreference #${code}`,
          description: `Matches the same text captured by group #${code}.`
        }
      }
      return { title: 'Escape sequence', description: `Matches escape sequence \\${code}.` }
  }
}

function explainChildren(node: RegexAstNode): ExplanationItem[] | undefined {
  if (node.type === 'sequence') {
    if (node.nodes.length === 0) return undefined
    return node.nodes.map(explainNode)
  }
  return [explainNode(node)]
}

function explainNode(node: RegexAstNode): ExplanationItem {
  switch (node.type) {
    case 'literal':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: 'Literal text',
        description: `Matches the literal characters "${node.value}".`
      }
    case 'dot':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: 'Wildcard (.)',
        description: 'Matches any character except line terminators (unless s flag is enabled).'
      }
    case 'anchor':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: node.kind === 'start' ? 'Start anchor (^)' : 'End anchor ($)',
        description:
          node.kind === 'start'
            ? 'Asserts the start of the input (or line when m flag is active).'
            : 'Asserts the end of the input (or line when m flag is active).'
      }
    case 'escape': {
      const info = describeEscape(node.code)
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: info.title,
        description: info.description
      }
    }
    case 'charClass':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: node.negated ? 'Negated character class' : 'Character class',
        description: node.negated
          ? `Matches any single character NOT in [${node.body}].`
          : `Matches any single character from [${node.body}].`
      }
    case 'quantifier': {
      const inner = explainNode(node.child)
      const groupIndex = node.child.type === 'group' ? node.child.index : undefined
      const groupName = node.child.type === 'group' ? node.child.name : undefined
      if (node.child.type === 'group') {
        const title =
          node.kind === '?'
            ? node.child.kind === 'named'
              ? `Optional named capture group "${node.child.name}" (#${node.child.index})`
              : node.child.kind === 'capture'
                ? `Optional capture group #${node.child.index}`
                : `Optional ${inner.title.charAt(0).toLowerCase()}${inner.title.slice(1)}`
            : `${inner.title} (${describeQuantifier(node)})`
        const description =
          node.kind === '?'
            ? `${inner.description} Matched optionally (0 or 1 time${node.mode === 'lazy' ? ', lazy' : node.mode === 'possessive' ? ', possessive' : ''}).`
            : `${inner.description} Repeated ${describeQuantifier(node)}.`
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title,
          description,
          groupIndex,
          groupName,
          ...(inner.children ? { children: inner.children } : {})
        }
      }
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: `${inner.title} · Quantifier`,
        description: `${inner.description} Repeated ${describeQuantifier(node)}.`,
        groupIndex,
        groupName,
        ...(inner.children ? { children: inner.children } : {})
      }
    }
    case 'group': {
      const children = explainChildren(node.body)
      if (node.kind === 'named') {
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title: `Named capture group "${node.name}" (#${node.index})`,
          description: `Captures subpattern "${node.body.raw}" into group "${node.name}".`,
          groupIndex: node.index,
          groupName: node.name,
          ...(children ? { children } : {})
        }
      }
      if (node.kind === 'capture') {
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title: `Capture group #${node.index}`,
          description: `Captures subpattern "${node.body.raw}" as group $${node.index}.`,
          groupIndex: node.index,
          ...(children ? { children } : {})
        }
      }
      if (node.kind === 'nonCapture') {
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title: 'Non-capturing group',
          description: `Groups "${node.body.raw}" without creating a capture group.`,
          ...(children ? { children } : {})
        }
      }
      if (node.kind === 'atomic') {
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title: 'Atomic group (PCRE2)',
          description: `Matches "${node.body.raw}" without backtracking once exited.`,
          ...(children ? { children } : {})
        }
      }
      if (node.kind === 'inlineFlags') {
        return {
          id: node.id,
          span: node.span,
          raw: node.raw,
          title: `Inline flags (${node.flags ?? ''})`,
          description: node.body.raw
            ? `Applies flags "${node.flags ?? ''}" to subpattern "${node.body.raw}".`
            : `Modifies inline flags (${node.flags ?? ''}) for subsequent tokens.`,
          ...(children ? { children } : {})
        }
      }
      const assertionMap: Record<string, string> = {
        lookahead: 'Positive lookahead',
        negativeLookahead: 'Negative lookahead',
        lookbehind: 'Positive lookbehind',
        negativeLookbehind: 'Negative lookbehind'
      }
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: assertionMap[node.kind] ?? 'Assertion group',
        description: `Asserts subpattern "${node.body.raw}" without consuming characters.`,
        ...(children ? { children } : {})
      }
    }
    case 'alternation':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: `Alternation (${node.branches.length} branches)`,
        description: `Matches any one of: ${node.branches.map((b) => `"${b.raw || '(empty)'}"`).join(' or ')}.`,
        children: node.branches.map((branch, idx) =>
          branch.type === 'sequence' && branch.nodes.length === 0
            ? {
                id: branch.id,
                span: branch.span,
                raw: '',
                title: `Branch #${idx + 1} (empty)`,
                description: 'Matches an empty string.'
              }
            : explainNode(branch)
        )
      }
    case 'sequence':
      return {
        id: node.id,
        span: node.span,
        raw: node.raw,
        title: 'Sequence',
        description: `Matches ${node.nodes.length} subpatterns in order.`,
        ...(node.nodes.length > 0 ? { children: node.nodes.map(explainNode) } : {})
      }
  }
}

export function explainRegex(pattern: string): ExplanationItem[] {
  if (!pattern) return []
  const ast = parseRegexAst(pattern)
  if (ast.type === 'sequence') {
    return ast.nodes.map(explainNode)
  }
  return [explainNode(ast)]
}
