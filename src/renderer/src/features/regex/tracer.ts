import { extractGroupDefs, parseRegexAst } from './parser'
import type {
  DebugStep,
  DebugStepState,
  DebugTraceOptions,
  DebugTraceResult,
  RegexAstNode,
  SourceSpan
} from './types'

interface TraceContext {
  input: string
  ignoreCase: boolean
  multiline: boolean
  dotAll: boolean
  steps: DebugStep[]
  backtracks: number
  maxSteps: number
  truncated: boolean
  attemptStart: number
  captures: Map<number, string>
  groupNames: Map<number, string>
}

function snapshotCaptures(ctx: TraceContext): Record<string, string | undefined> {
  const snap: Record<string, string | undefined> = {}
  for (const [idx, val] of ctx.captures.entries()) {
    snap[`$${idx}`] = val
    const name = ctx.groupNames.get(idx)
    if (name) {
      snap[name] = val
    }
  }
  return snap
}

function recordStep(
  ctx: TraceContext,
  token: string,
  start: number,
  end: number,
  state: DebugStepState,
  detail: string,
  groupIndex?: number,
  nodeId?: string,
  patternSpan?: SourceSpan
): boolean {
  if (ctx.steps.length >= ctx.maxSteps) {
    ctx.truncated = true
    return false
  }
  ctx.steps.push({
    step: ctx.steps.length + 1,
    token,
    start,
    end,
    matchedText: ctx.input.slice(start, end),
    state,
    detail,
    groupIndex,
    nodeId,
    patternSpan,
    attemptStart: ctx.attemptStart,
    capturesSnapshot: snapshotCaptures(ctx)
  })
  return true
}

function matchEscapeChar(code: string, ch: string, ignoreCase: boolean): boolean {
  switch (code) {
    case 'd':
      return /[0-9]/.test(ch)
    case 'D':
      return /[^0-9]/.test(ch)
    case 'w':
      return /[a-zA-Z0-9_]/.test(ch)
    case 'W':
      return /[^a-zA-Z0-9_]/.test(ch)
    case 's':
      return /\s/.test(ch)
    case 'S':
      return /\S/.test(ch)
    case 'n':
      return ch === '\n'
    case 'r':
      return ch === '\r'
    case 't':
      return ch === '\t'
    case '0':
      return ch === '\0'
    default:
      if (code.startsWith('p{') || code.startsWith('P{')) {
        try {
          const re = new RegExp(`^\\${code}$`, `u${ignoreCase ? 'i' : ''}`)
          return re.test(ch)
        } catch {
          return false
        }
      }
      if (code.startsWith('x')) {
        const hex = Number.parseInt(code.slice(1), 16)
        return !Number.isNaN(hex) && ch.charCodeAt(0) === hex
      }
      if (code.startsWith('u')) {
        const raw = code.slice(1).replace(/^\{|\}$/g, '')
        const hex = Number.parseInt(raw, 16)
        return !Number.isNaN(hex) && ch.codePointAt(0) === hex
      }
      return ch === code
  }
}

function matchCharClassChar(raw: string, ch: string, ignoreCase: boolean): boolean {
  try {
    const re = new RegExp(`^${raw}$`, ignoreCase ? 'i' : '')
    return re.test(ch)
  } catch {
    return false
  }
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[a-zA-Z0-9_]/.test(ch)
}

function applyInlineFlagsToCtx(
  ctx: TraceContext,
  flagsStr: string
): { ignoreCase: boolean; multiline: boolean; dotAll: boolean } {
  const prev = {
    ignoreCase: ctx.ignoreCase,
    multiline: ctx.multiline,
    dotAll: ctx.dotAll
  }
  let enabling = true
  for (const ch of flagsStr) {
    if (ch === '-') {
      enabling = false
      continue
    }
    if (ch === 'i') ctx.ignoreCase = enabling
    if (ch === 'm') ctx.multiline = enabling
    if (ch === 's') ctx.dotAll = enabling
  }
  return prev
}

function matchBackreference(
  node: Extract<RegexAstNode, { type: 'escape' }>,
  pos: number,
  ctx: TraceContext,
  next: (endPos: number) => boolean
): boolean | null {
  let captured: string | undefined
  let label: string

  if (/^[1-9]\d*$/.test(node.code)) {
    const idx = Number.parseInt(node.code, 10)
    captured = ctx.captures.get(idx)
    label = `\\${idx}`
  } else if (node.code.startsWith('k<') && node.code.endsWith('>')) {
    const groupName = node.code.slice(2, -1)
    for (const [idx, name] of ctx.groupNames.entries()) {
      if (name === groupName) {
        captured = ctx.captures.get(idx)
        break
      }
    }
    label = `\\k<${groupName}>`
  } else {
    return null
  }

  if (captured === undefined) {
    return false
  }

  const slice = ctx.input.slice(pos, pos + captured.length)
  const matches = ctx.ignoreCase
    ? slice.toLowerCase() === captured.toLowerCase()
    : slice === captured
  if (!matches) return false

  const endPos = pos + captured.length
  recordStep(
    ctx,
    label,
    pos,
    endPos,
    'Literal',
    `Backreference ${label} matched "${slice}"`,
    undefined,
    node.id,
    node.span
  )
  if (next(endPos)) return true

  if (!ctx.truncated) {
    ctx.backtracks += 1
    recordStep(
      ctx,
      label,
      pos,
      endPos,
      'Backtrack',
      `Rewind backreference ${label} "${slice}"`,
      undefined,
      node.id,
      node.span
    )
  }
  return false
}

function matchNode(
  node: RegexAstNode,
  pos: number,
  ctx: TraceContext,
  next: (endPos: number) => boolean
): boolean {
  if (ctx.truncated) return false

  switch (node.type) {
    case 'sequence': {
      const runIndex = (idx: number, curPos: number): boolean => {
        if (ctx.truncated) return false
        if (idx >= node.nodes.length) return next(curPos)
        return matchNode(node.nodes[idx], curPos, ctx, (afterPos) => runIndex(idx + 1, afterPos))
      }
      return runIndex(0, pos)
    }

    case 'alternation': {
      for (let i = 0; i < node.branches.length; i += 1) {
        const branch = node.branches[i]
        recordStep(
          ctx,
          branch.raw || '(empty)',
          pos,
          pos,
          'Branch',
          `Try branch ${i + 1} of ${node.branches.length}`,
          undefined,
          branch.id,
          branch.span
        )
        if (matchNode(branch, pos, ctx, next)) {
          return true
        }
        if (i < node.branches.length - 1 && !ctx.truncated) {
          ctx.backtracks += 1
          recordStep(
            ctx,
            branch.raw || '(empty)',
            pos,
            pos,
            'Backtrack',
            `Branch ${i + 1} failed, trying next alternative`,
            undefined,
            branch.id,
            branch.span
          )
        }
      }
      return false
    }

    case 'literal': {
      const target = node.value
      const slice = ctx.input.slice(pos, pos + target.length)
      const matches = ctx.ignoreCase
        ? slice.toLowerCase() === target.toLowerCase()
        : slice === target
      if (!matches) return false

      const endPos = pos + target.length
      recordStep(
        ctx,
        node.raw,
        pos,
        endPos,
        'Literal',
        `Matched "${slice}"`,
        undefined,
        node.id,
        node.span
      )
      if (next(endPos)) return true

      if (!ctx.truncated) {
        ctx.backtracks += 1
        recordStep(
          ctx,
          node.raw,
          pos,
          endPos,
          'Backtrack',
          `Rewind literal "${slice}"`,
          undefined,
          node.id,
          node.span
        )
      }
      return false
    }

    case 'dot': {
      if (pos >= ctx.input.length) return false
      const ch = ctx.input[pos]
      if (!ctx.dotAll && (ch === '\n' || ch === '\r')) return false
      recordStep(
        ctx,
        '.',
        pos,
        pos + 1,
        'Advance',
        `Matched "${ch}"`,
        undefined,
        node.id,
        node.span
      )
      if (next(pos + 1)) return true

      if (!ctx.truncated) {
        ctx.backtracks += 1
        recordStep(
          ctx,
          '.',
          pos,
          pos + 1,
          'Backtrack',
          `Rewind wildcard "${ch}"`,
          undefined,
          node.id,
          node.span
        )
      }
      return false
    }

    case 'charClass': {
      if (pos >= ctx.input.length) return false
      const ch = ctx.input[pos]
      if (!matchCharClassChar(node.raw, ch, ctx.ignoreCase)) return false
      recordStep(
        ctx,
        node.raw,
        pos,
        pos + 1,
        'Advance',
        `Matched "${ch}"`,
        undefined,
        node.id,
        node.span
      )
      if (next(pos + 1)) return true

      if (!ctx.truncated) {
        ctx.backtracks += 1
        recordStep(
          ctx,
          node.raw,
          pos,
          pos + 1,
          'Backtrack',
          `Rewind class "${ch}"`,
          undefined,
          node.id,
          node.span
        )
      }
      return false
    }

    case 'escape': {
      if (node.code === 'b' || node.code === 'B') {
        const prevWord = isWordChar(ctx.input[pos - 1])
        const nextWord = isWordChar(ctx.input[pos])
        const atBoundary = prevWord !== nextWord
        const ok = node.code === 'b' ? atBoundary : !atBoundary
        if (!ok) return false
        recordStep(
          ctx,
          node.raw,
          pos,
          pos,
          'Assert',
          `Word boundary ${node.raw} satisfied`,
          undefined,
          node.id,
          node.span
        )
        return next(pos)
      }

      const backrefResult = matchBackreference(node, pos, ctx, next)
      if (backrefResult !== null) {
        return backrefResult
      }

      if (pos >= ctx.input.length) return false
      const cp = ctx.input.codePointAt(pos)
      const ch = cp !== undefined ? String.fromCodePoint(cp) : ctx.input[pos]
      const charLen = node.code.startsWith('p{') || node.code.startsWith('P{') ? ch.length : 1
      const testChar = charLen === 1 ? ctx.input[pos] : ch

      if (!matchEscapeChar(node.code, testChar, ctx.ignoreCase)) return false
      recordStep(
        ctx,
        node.raw,
        pos,
        pos + charLen,
        'Advance',
        `Matched "${testChar}"`,
        undefined,
        node.id,
        node.span
      )
      if (next(pos + charLen)) return true

      if (!ctx.truncated) {
        ctx.backtracks += 1
        recordStep(
          ctx,
          node.raw,
          pos,
          pos + charLen,
          'Backtrack',
          `Rewind escape "${testChar}"`,
          undefined,
          node.id,
          node.span
        )
      }
      return false
    }

    case 'anchor': {
      const ok =
        node.kind === 'start'
          ? pos === 0 ||
            (ctx.multiline && (ctx.input[pos - 1] === '\n' || ctx.input[pos - 1] === '\r'))
          : pos === ctx.input.length ||
            (ctx.multiline && (ctx.input[pos] === '\n' || ctx.input[pos] === '\r'))
      if (!ok) return false
      recordStep(
        ctx,
        node.raw,
        pos,
        pos,
        'Assert',
        `Anchor ${node.raw} matched at pos ${pos}`,
        undefined,
        node.id,
        node.span
      )
      return next(pos)
    }

    case 'group': {
      if (node.kind === 'lookahead' || node.kind === 'negativeLookahead') {
        const savedCaptures = new Map(ctx.captures)
        const subMatched = matchNode(node.body, pos, ctx, () => true)
        const ok = node.kind === 'lookahead' ? subMatched : !subMatched
        if (!ok) {
          ctx.captures = savedCaptures
          return false
        }
        if (node.kind === 'negativeLookahead') {
          ctx.captures = savedCaptures
        }
        recordStep(
          ctx,
          node.raw,
          pos,
          pos,
          'Assert',
          `Lookahead ${node.raw} satisfied`,
          undefined,
          node.id,
          node.span
        )
        return next(pos)
      }

      if (node.kind === 'lookbehind' || node.kind === 'negativeLookbehind') {
        const savedCaptures = new Map(ctx.captures)
        let subMatched = false
        for (let k = pos; k >= 0; k -= 1) {
          if (ctx.truncated) break
          if (matchNode(node.body, k, ctx, (endPos) => endPos === pos)) {
            subMatched = true
            break
          }
          ctx.captures = new Map(savedCaptures)
        }
        const ok = node.kind === 'lookbehind' ? subMatched : !subMatched
        if (!ok) {
          ctx.captures = savedCaptures
          return false
        }
        if (node.kind === 'negativeLookbehind') {
          ctx.captures = savedCaptures
        }
        recordStep(
          ctx,
          node.raw,
          pos,
          pos,
          'Assert',
          `Lookbehind ${node.raw} satisfied`,
          undefined,
          node.id,
          node.span
        )
        return next(pos)
      }

      if (node.kind === 'atomic') {
        let committedEndPos: number | null = null
        const found = matchNode(node.body, pos, ctx, (endPos) => {
          committedEndPos = endPos
          return true
        })
        if (!found || committedEndPos === null) return false
        recordStep(
          ctx,
          node.raw,
          pos,
          committedEndPos,
          'Assert',
          `Atomic group committed [${pos}, ${committedEndPos})`,
          undefined,
          node.id,
          node.span
        )
        return next(committedEndPos)
      }

      if (node.kind === 'inlineFlags') {
        const flagsStr = node.flags ?? ''
        const isStandalone = node.body.type === 'sequence' && node.body.nodes.length === 0
        if (isStandalone) {
          const prevFlags = applyInlineFlagsToCtx(ctx, flagsStr)
          recordStep(
            ctx,
            node.raw,
            pos,
            pos,
            'Assert',
            `Set inline flags (${flagsStr})`,
            undefined,
            node.id,
            node.span
          )
          if (next(pos)) return true
          ctx.ignoreCase = prevFlags.ignoreCase
          ctx.multiline = prevFlags.multiline
          ctx.dotAll = prevFlags.dotAll
          return false
        }

        const prevFlags = applyInlineFlagsToCtx(ctx, flagsStr)
        const ok = matchNode(node.body, pos, ctx, (endPos) => {
          const innerFlags = {
            ignoreCase: ctx.ignoreCase,
            multiline: ctx.multiline,
            dotAll: ctx.dotAll
          }
          ctx.ignoreCase = prevFlags.ignoreCase
          ctx.multiline = prevFlags.multiline
          ctx.dotAll = prevFlags.dotAll
          if (next(endPos)) return true
          ctx.ignoreCase = innerFlags.ignoreCase
          ctx.multiline = innerFlags.multiline
          ctx.dotAll = innerFlags.dotAll
          return false
        })
        ctx.ignoreCase = prevFlags.ignoreCase
        ctx.multiline = prevFlags.multiline
        ctx.dotAll = prevFlags.dotAll
        return ok
      }

      const prevCapture = node.index !== undefined ? ctx.captures.get(node.index) : undefined
      return matchNode(node.body, pos, ctx, (endPos) => {
        if (node.index !== undefined) {
          const captured = ctx.input.slice(pos, endPos)
          ctx.captures.set(node.index, captured)
          const label = node.name ? `(?<${node.name}>...)` : `Group #${node.index}`
          recordStep(
            ctx,
            label,
            pos,
            endPos,
            'Capture',
            `Captured "${captured}"${node.name ? ` as ${node.name}` : ''}`,
            node.index,
            node.id,
            node.span
          )
        }
        if (next(endPos)) return true
        if (node.index !== undefined) {
          if (prevCapture === undefined) {
            ctx.captures.delete(node.index)
          } else {
            ctx.captures.set(node.index, prevCapture)
          }
        }
        return false
      })
    }

    case 'quantifier': {
      const maxReps = node.max ?? ctx.input.length - pos + 1

      if (node.mode === 'lazy') {
        const tryLazy = (count: number, curPos: number): boolean => {
          if (ctx.truncated) return false
          if (count >= node.min) {
            if (count === 0) {
              recordStep(
                ctx,
                node.raw,
                curPos,
                curPos,
                'Optional',
                `Lazy skip ${node.raw}`,
                undefined,
                node.id,
                node.span
              )
            }
            if (next(curPos)) return true
          }
          if (count >= maxReps) return false
          return matchNode(node.child, curPos, ctx, (nextPos) => {
            if (nextPos === curPos && count >= node.min) return false
            return tryLazy(count + 1, nextPos)
          })
        }
        return tryLazy(0, pos)
      }

      if (node.mode === 'possessive') {
        let count = 0
        let curPos = pos
        while (count < maxReps && !ctx.truncated) {
          let nextPosFound: number | null = null
          const matchedOne = matchNode(node.child, curPos, ctx, (nextPos) => {
            if (nextPos === curPos && count >= node.min) {
              return false
            }
            nextPosFound = nextPos
            return true
          })
          if (!matchedOne || nextPosFound === null) break
          curPos = nextPosFound
          count += 1
        }
        if (count < node.min || ctx.truncated) return false
        if (count === 0) {
          recordStep(
            ctx,
            node.raw,
            curPos,
            curPos,
            'Optional',
            `Possessive matched 0 of ${node.raw}`,
            undefined,
            node.id,
            node.span
          )
        }
        return next(curPos)
      }

      // Greedy
      const collectGreedy = (count: number, curPos: number): boolean => {
        if (ctx.truncated) return false
        if (count < maxReps) {
          const matchedMore = matchNode(node.child, curPos, ctx, (nextPos) => {
            if (nextPos === curPos && count >= node.min) {
              return false
            }
            return collectGreedy(count + 1, nextPos)
          })
          if (matchedMore) return true
        }

        if (count >= node.min) {
          if (count === 0) {
            recordStep(
              ctx,
              node.raw,
              curPos,
              curPos,
              'Optional',
              `Skipped optional ${node.raw}`,
              undefined,
              node.id,
              node.span
            )
          }
          if (next(curPos)) return true
          if (count > node.min && !ctx.truncated) {
            ctx.backtracks += 1
            recordStep(
              ctx,
              node.raw,
              pos,
              curPos,
              'Backtrack',
              `Give back 1 repetition of ${node.raw}`,
              undefined,
              node.id,
              node.span
            )
          }
        }
        return false
      }

      return collectGreedy(0, pos)
    }
  }
}

export function traceRegexExecution(
  pattern: string,
  flags: string,
  input: string,
  optionsOrMaxSteps?: number | DebugTraceOptions
): DebugTraceResult {
  if (!pattern) {
    return { steps: [], backtracks: 0, truncated: false }
  }

  const maxSteps =
    typeof optionsOrMaxSteps === 'number'
      ? optionsOrMaxSteps
      : (optionsOrMaxSteps?.maxSteps ?? 1000)
  const traceAllAttempts =
    typeof optionsOrMaxSteps === 'object' ? Boolean(optionsOrMaxSteps.traceAllAttempts) : false

  const ast = parseRegexAst(pattern)
  const groupDefs = extractGroupDefs(pattern)
  const groupNames = new Map<number, string>()
  for (const def of groupDefs) {
    if (def.name) {
      groupNames.set(def.index, def.name)
    }
  }

  const ignoreCase = flags.includes('i')
  const multiline = flags.includes('m')
  const dotAll = flags.includes('s')

  const ctx: TraceContext = {
    input,
    ignoreCase,
    multiline,
    dotAll,
    steps: [],
    backtracks: 0,
    maxSteps,
    truncated: false,
    attemptStart: 0,
    captures: new Map(),
    groupNames
  }

  if (traceAllAttempts) {
    for (let attemptOffset = 0; attemptOffset <= input.length; attemptOffset += 1) {
      if (ctx.truncated) break
      ctx.attemptStart = attemptOffset
      ctx.ignoreCase = ignoreCase
      ctx.multiline = multiline
      ctx.dotAll = dotAll
      ctx.captures.clear()

      const matched = matchNode(ast, attemptOffset, ctx, (endPos) => {
        recordStep(
          ctx,
          'MATCH',
          attemptOffset,
          endPos,
          'Match',
          `Full match [${attemptOffset}, ${endPos})`,
          undefined,
          ast.id,
          ast.span
        )
        return true
      })

      if (matched) break

      if (!ctx.truncated) {
        recordStep(
          ctx,
          pattern,
          attemptOffset,
          attemptOffset,
          'Fail',
          `No match found starting at pos ${attemptOffset}`,
          undefined,
          ast.id,
          ast.span
        )
      }
    }

    return {
      steps: ctx.steps,
      backtracks: ctx.backtracks,
      truncated: ctx.truncated
    }
  }

  // Determine starting position using native RegExp if valid, else 0
  let startOffset = 0
  try {
    const cleanFlags = flags.replace(/g/g, '')
    const re = new RegExp(pattern.replace(/\(\?P</g, '(?<'), cleanFlags)
    const firstMatch = re.exec(input)
    if (firstMatch && firstMatch.index !== undefined) {
      startOffset = firstMatch.index
    }
  } catch {
    startOffset = 0
  }

  ctx.attemptStart = startOffset
  const matched = matchNode(ast, startOffset, ctx, (endPos) => {
    recordStep(
      ctx,
      'MATCH',
      startOffset,
      endPos,
      'Match',
      `Full match [${startOffset}, ${endPos})`,
      undefined,
      ast.id,
      ast.span
    )
    return true
  })

  if (!matched && !ctx.truncated) {
    recordStep(
      ctx,
      pattern,
      startOffset,
      startOffset,
      'Fail',
      `No match found starting at pos ${startOffset}`,
      undefined,
      ast.id,
      ast.span
    )
  }

  return {
    steps: ctx.steps,
    backtracks: ctx.backtracks,
    truncated: ctx.truncated
  }
}
