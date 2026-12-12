import {
  FLAGS,
  PCRE2CompileError,
  createPCRE2,
  type PCRE2,
  type PCRE2Match,
  type PCRE2Regex
} from 'pcre2-wasm'
import { extractGroupDefs } from './parser'
import type {
  RegexCaptureGroup,
  RegexExecutionResult,
  RegexMatch,
  ReplaceDiffLine,
  ReplacePreviewResult
} from './types'

export type Pcre2WorkerRequest =
  | {
      type: 'execute'
      requestId: number
      pattern: string
      flags: string
      input: string
    }
  | {
      type: 'replace'
      requestId: number
      pattern: string
      flags: string
      input: string
      replacement: string
    }

export type Pcre2WorkerResponse =
  | {
      type: 'execute'
      requestId: number
      result: RegexExecutionResult
    }
  | {
      type: 'replace'
      requestId: number
      result: ReplacePreviewResult
    }

const MAX_MATCHES = 500
let pcre2Promise: Promise<PCRE2> | null = null

function getPcre2(): Promise<PCRE2> {
  if (!pcre2Promise) {
    pcre2Promise = createPCRE2().catch((err: unknown) => {
      pcre2Promise = null
      throw err
    })
  }
  return pcre2Promise
}

function toPcre2Flags(flags: string): number {
  let mask = 0
  if (flags.includes('i')) mask |= FLAGS.CASELESS
  if (flags.includes('m')) mask |= FLAGS.MULTILINE
  if (flags.includes('s')) mask |= FLAGS.DOTALL
  if (flags.includes('u')) mask |= FLAGS.UTF | FLAGS.UCP
  if (flags.includes('y')) mask |= FLAGS.ANCHORED
  return mask
}

function mapPcre2Match(
  raw: PCRE2Match,
  matchIndex: number,
  groupDefs: ReturnType<typeof extractGroupDefs>
): RegexMatch {
  const start = raw.index
  const end = raw.index + raw.match.length
  const groups: RegexCaptureGroup[] = []

  for (let i = 0; i < raw.groups.length; i += 1) {
    const val = raw.groups[i]
    const def = groupDefs.find((g) => g.index === i + 1)
    let gStart = -1
    let gEnd = -1
    if (val !== null) {
      const relIdx = raw.match.indexOf(val)
      if (relIdx !== -1) {
        gStart = start + relIdx
        gEnd = gStart + val.length
      }
    }
    groups.push({
      index: i + 1,
      name: def?.name,
      value: val === null ? undefined : val,
      start: gStart,
      end: gEnd
    })
  }

  return {
    index: matchIndex,
    value: raw.match,
    start,
    end,
    groups
  }
}

async function handleExecute(
  pattern: string,
  flags: string,
  input: string
): Promise<RegexExecutionResult> {
  const startedAt = performance.now()
  const groupDefs = extractGroupDefs(pattern)
  const warnings: string[] = []

  if (!pattern) {
    return {
      ok: true,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      matches: [],
      groupDefs,
      warnings,
      engineUsed: 'pcre2-wasm'
    }
  }

  const compileFlags = toPcre2Flags(flags)
  let compiled: PCRE2Regex | null = null

  try {
    const pcre2 = await getPcre2()
    compiled = pcre2.compile(pattern, compileFlags)
    const matches: RegexMatch[] = []
    const isGlobal = flags.includes('g')

    if (isGlobal) {
      for (const m of compiled.matchAllIterator(input, {
        matchLimit: 250000,
        depthLimit: 5000
      })) {
        matches.push(mapPcre2Match(m, matches.length + 1, groupDefs))
        if (matches.length >= MAX_MATCHES) break
      }
    } else {
      const first = compiled.match(input, {
        matchLimit: 250000,
        depthLimit: 5000
      })
      if (first) {
        matches.push(mapPcre2Match(first, 1, groupDefs))
      }
    }

    return {
      ok: true,
      durationMs: Number(Math.max(0.1, performance.now() - startedAt).toFixed(2)),
      matches,
      groupDefs,
      warnings,
      engineUsed: 'pcre2-wasm'
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : 'PCRE2 execution error'
    const errorOffset = err instanceof PCRE2CompileError ? err.offset : undefined
    return {
      ok: false,
      error,
      errorOffset,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      matches: [],
      groupDefs,
      warnings,
      engineUsed: 'pcre2-wasm'
    }
  } finally {
    compiled?.destroy()
  }
}

async function handleReplace(
  pattern: string,
  flags: string,
  input: string,
  replacement: string
): Promise<ReplacePreviewResult> {
  if (!pattern) {
    return {
      ok: true,
      output: input,
      diffLines: []
    }
  }

  const compileFlags = toPcre2Flags(flags)
  const pcre2Replacement = replacement.replace(/\$<([a-zA-Z_][a-zA-Z0-9_]*)>/g, '${$1}')
  let compiled: PCRE2Regex | null = null

  try {
    const pcre2 = await getPcre2()
    compiled = pcre2.compile(pattern, compileFlags)
    const isGlobal = flags.includes('g')
    const output = isGlobal
      ? compiled.replaceAll(input, pcre2Replacement)
      : compiled.replace(input, pcre2Replacement)

    const beforeLines = input.split('\n')
    const afterLines = output.split('\n')
    const count = Math.max(beforeLines.length, afterLines.length)
    const diffLines: ReplaceDiffLine[] = []

    for (let i = 0; i < count; i += 1) {
      const before = beforeLines[i] ?? ''
      const after = afterLines[i] ?? ''
      diffLines.push({
        lineNumber: i + 1,
        before,
        after,
        changed: before !== after
      })
    }

    return {
      ok: true,
      output,
      diffLines
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'PCRE2 replace error',
      output: input,
      diffLines: []
    }
  } finally {
    compiled?.destroy()
  }
}

if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<Pcre2WorkerRequest>): void => {
    const req = event.data
    if (req.type === 'execute') {
      void handleExecute(req.pattern, req.flags, req.input).then((result) => {
        const res: Pcre2WorkerResponse = {
          type: 'execute',
          requestId: req.requestId,
          result
        }
        self.postMessage(res)
      })
    } else if (req.type === 'replace') {
      void handleReplace(req.pattern, req.flags, req.input, req.replacement).then((result) => {
        const res: Pcre2WorkerResponse = {
          type: 'replace',
          requestId: req.requestId,
          result
        }
        self.postMessage(res)
      })
    }
  }
}
