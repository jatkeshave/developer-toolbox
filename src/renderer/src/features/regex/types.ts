export type RegexEngine = 'js' | 'pcre2'

export type RegexFlag = 'g' | 'i' | 'm' | 's' | 'u' | 'y'

export type CodeLanguage =
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'go'
  | 'rust'
  | 'java'
  | 'csharp'
  | 'php'
  | 'ruby'
  | 'swift'
  | 'kotlin'

export type RegexPresetId = string

export interface SourceSpan {
  start: number
  end: number
}

export interface RegexPreset {
  id: string
  label: string
  pattern: string
  flags: RegexFlag[]
  sample: string
  replacement: string
}

export type RegexLibraryCategory = 'web' | 'formats' | 'datetime' | 'logs'

export interface RegexLibraryEntry extends RegexPreset {
  category: RegexLibraryCategory
  description: string
  testCases?: RegexTestCase[]
}

export type CheatSheetCategory =
  'classes' | 'anchors' | 'quantifiers' | 'groups' | 'escapes' | 'flags' | 'replacement'

export interface CheatSheetItem {
  id: string
  category: CheatSheetCategory
  token: string
  insertText: string
  label: string
  description: string
}

export interface RegexGroupDef {
  index: number
  name?: string
  span?: SourceSpan
  nodeId?: string
}

export interface RegexCaptureGroup {
  index: number
  name?: string
  value: string | undefined
  start: number
  end: number
}

export interface RegexMatch {
  index: number
  value: string
  start: number
  end: number
  groups: RegexCaptureGroup[]
}

export interface RegexExecutionResult {
  ok: boolean
  error?: string
  errorOffset?: number
  durationMs: number
  matches: RegexMatch[]
  groupDefs: RegexGroupDef[]
  warnings: string[]
  engineUsed?: 'js' | 'pcre2-wasm' | 'pcre2-fallback'
}

export type RegexGroupKind =
  | 'capture'
  | 'named'
  | 'nonCapture'
  | 'lookahead'
  | 'negativeLookahead'
  | 'lookbehind'
  | 'negativeLookbehind'
  | 'atomic'
  | 'inlineFlags'

export type RegexQuantifierKind = '*' | '+' | '?' | 'range'

export type RegexQuantifierMode = 'greedy' | 'lazy' | 'possessive'

export type RegexAstNode =
  | { id: string; span: SourceSpan; type: 'sequence'; raw: string; nodes: RegexAstNode[] }
  | { id: string; span: SourceSpan; type: 'alternation'; raw: string; branches: RegexAstNode[] }
  | {
      id: string
      span: SourceSpan
      type: 'group'
      raw: string
      kind: RegexGroupKind
      index?: number
      name?: string
      flags?: string
      body: RegexAstNode
    }
  | {
      id: string
      span: SourceSpan
      type: 'quantifier'
      raw: string
      kind: RegexQuantifierKind
      min: number
      max: number | null
      mode: RegexQuantifierMode
      child: RegexAstNode
    }
  | { id: string; span: SourceSpan; type: 'charClass'; raw: string; negated: boolean; body: string }
  | { id: string; span: SourceSpan; type: 'escape'; raw: string; code: string }
  | { id: string; span: SourceSpan; type: 'anchor'; raw: string; kind: 'start' | 'end' }
  | { id: string; span: SourceSpan; type: 'dot'; raw: string }
  | { id: string; span: SourceSpan; type: 'literal'; raw: string; value: string }

export type RegexTokenKind =
  | 'charClass'
  | 'escape'
  | 'quantifier'
  | 'anchor'
  | 'group'
  | 'alternation'
  | 'dot'
  | 'literal'
  | 'error'

export interface RegexToken {
  start: number
  end: number
  kind: RegexTokenKind
  groupIndex?: number
  nodeId?: string
}

export interface ExplanationItem {
  id: string
  span: SourceSpan
  raw: string
  title: string
  description: string
  groupIndex?: number
  groupName?: string
  children?: ExplanationItem[]
}

export type DebugStepState =
  | 'Capture'
  | 'Literal'
  | 'Advance'
  | 'Optional'
  | 'Backtrack'
  | 'Assert'
  | 'Branch'
  | 'Fail'
  | 'Match'

export interface DebugStep {
  step: number
  token: string
  start: number
  end: number
  matchedText: string
  state: DebugStepState
  detail: string
  groupIndex?: number
  nodeId?: string
  patternSpan?: SourceSpan
  attemptStart: number
  capturesSnapshot: Record<string, string | undefined>
}

export interface DebugTraceOptions {
  maxSteps?: number
  traceAllAttempts?: boolean
}

export interface DebugTraceResult {
  steps: DebugStep[]
  backtracks: number
  truncated: boolean
}

export interface ReplaceDiffLine {
  lineNumber: number
  before: string
  after: string
  changed: boolean
}

export interface ReplacePreviewResult {
  ok: boolean
  error?: string
  output: string
  diffLines: ReplaceDiffLine[]
}

export type RegexTestExpectation =
  'matches' | 'noMatch' | 'matchCount' | 'firstMatch' | 'replacement'

export interface RegexTestCase {
  id: string
  label: string
  input: string
  expectation: RegexTestExpectation
  expectedCount?: number
  expectedText?: string
}

export interface RegexTestCaseResult {
  id: string
  passed: boolean
  actualSummary: string
  actualMatchCount: number
  actualFirstMatch?: string
  actualReplacement?: string
  error?: string
}
