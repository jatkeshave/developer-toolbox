import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, Regex } from 'lucide-react'
import { CheatSheetPopover } from '@renderer/features/regex/components/CheatSheetPopover'
import { DebuggerPanel } from '@renderer/features/regex/components/DebuggerPanel'
import { ExplainTreePanel } from '@renderer/features/regex/components/ExplainTreePanel'
import { HighlightedTestString } from '@renderer/features/regex/components/HighlightedTestString'
import {
  PatternEditor,
  type PatternEditorHandle
} from '@renderer/features/regex/components/PatternEditor'
import { PatternLibraryPopover } from '@renderer/features/regex/components/PatternLibraryPopover'
import { RailroadDiagram } from '@renderer/features/regex/components/RailroadDiagram'
import { RegexNodeEditor } from '@renderer/features/regex/components/RegexNodeEditor'
import { TestCasesPanel } from '@renderer/features/regex/components/TestCasesPanel'
import {
  REGEX_FLAGS,
  REGEX_PRESETS,
  computeReplacePreview,
  evaluateTestCases,
  executeRegex,
  generateCodeSnippet,
  getCodeLanguageMeta
} from '@renderer/features/regex/engine'
import { REGEX_LIBRARY } from '@renderer/features/regex/library'
import { explainRegex } from '@renderer/features/regex/parser'
import { executePcre2Async, replacePcre2Async } from '@renderer/features/regex/pcre2-client'
import { traceRegexExecution } from '@renderer/features/regex/tracer'
import type {
  CodeLanguage,
  RegexEngine,
  RegexExecutionResult,
  RegexFlag,
  RegexLibraryEntry,
  RegexPresetId,
  RegexTestCase,
  ReplacePreviewResult,
  SourceSpan
} from '@renderer/features/regex/types'
import { useSettings } from '@renderer/features/settings/settings-context'
import { cn } from '@renderer/shadcn/lib/utils'
import { Button } from '@renderer/shadcn/ui/button'
import { ScrollArea, ScrollBar } from '@renderer/shadcn/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

const TOOL_DESCRIPTION =
  'Inspect matches, step through backtracking, and visualize railroad diagrams.'

type InspectorTab = 'debugger' | 'explain' | 'replace' | 'tests' | 'code'
type VisualStageMode = 'railroad' | 'node-editor'

const CODE_LANGUAGES: ReadonlyArray<{ id: CodeLanguage; label: string }> = [
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
  { id: 'java', label: 'Java' },
  { id: 'csharp', label: 'C#' },
  { id: 'php', label: 'PHP' },
  { id: 'ruby', label: 'Ruby' },
  { id: 'swift', label: 'Swift' },
  { id: 'kotlin', label: 'Kotlin' }
]

export const Route = createFileRoute('/tools/regex-tester')({
  staticData: {
    nav: {
      label: 'Regex Debugger',
      icon: Regex,
      category: 'data',
      order: 3,
      description: TOOL_DESCRIPTION
    }
  },
  component: RegexTesterRoute
})

function groupPillClass(index: number): string {
  const slot = ((Math.max(1, index) - 1) % 5) + 1
  return `rd-g${slot}`
}

interface Pcre2AsyncState {
  key: string
  execution: RegexExecutionResult
  replacePreview: ReplacePreviewResult
}

function RegexTesterRoute(): React.JSX.Element {
  const defaultPreset = REGEX_PRESETS[0]
  const defaultLibraryEntry = REGEX_LIBRARY.find((e) => e.id === defaultPreset.id)
  const { tabWidth } = useSettings()

  const patternEditorRef = useRef<PatternEditorHandle>(null)

  const [engine, setEngine] = useState<RegexEngine>('js')
  const [activePreset, setActivePreset] = useState<RegexPresetId | null>(defaultPreset.id)
  const [pattern, setPattern] = useState<string>(defaultPreset.pattern)
  const [flags, setFlags] = useState<RegexFlag[]>(defaultPreset.flags)
  const [testString, setTestString] = useState<string>(defaultPreset.sample)
  const [replacement, setReplacement] = useState<string>(defaultPreset.replacement)
  const [testCases, setTestCases] = useState<RegexTestCase[]>(defaultLibraryEntry?.testCases ?? [])

  const [activeTab, setActiveTab] = useState<InspectorTab>('debugger')
  const [visualMode, setVisualMode] = useState<VisualStageMode>('railroad')
  const [visualCollapsed, setVisualCollapsed] = useState<boolean>(false)

  const [codeLanguage, setCodeLanguage] = useState<CodeLanguage>('javascript')
  const [stepIndex, setStepIndex] = useState<number>(0)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1)
  const [traceAllAttempts, setTraceAllAttempts] = useState<boolean>(false)

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [hoveredSpan, setHoveredSpan] = useState<SourceSpan | null>(null)
  const [selectedMatchIndex, setSelectedMatchIndex] = useState<number | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const [pcre2State, setPcre2State] = useState<Pcre2AsyncState | null>(null)

  const flagsString = useMemo(
    () =>
      REGEX_FLAGS.map((f) => f.flag)
        .filter((f) => flags.includes(f))
        .join(''),
    [flags]
  )

  const pcre2RequestKey = `${pattern}\0${flagsString}\0${testString}\0${replacement}`

  useEffect(() => {
    if (engine !== 'pcre2') return
    let cancelled = false

    Promise.all([
      executePcre2Async({ pattern, flags: flagsString, input: testString }),
      replacePcre2Async({
        pattern,
        flags: flagsString,
        input: testString,
        replacement
      })
    ]).then(([execRes, repRes]) => {
      if (cancelled) return
      setPcre2State({
        key: pcre2RequestKey,
        execution: execRes,
        replacePreview: repRes
      })
    })

    return () => {
      cancelled = true
    }
  }, [engine, pattern, flagsString, testString, replacement, pcre2RequestKey])

  const jsExecution = useMemo(
    () =>
      executeRegex({
        pattern,
        flags: flagsString,
        input: testString,
        engine: 'js'
      }),
    [pattern, flagsString, testString]
  )

  const jsReplacePreview = useMemo(
    () =>
      computeReplacePreview({
        pattern,
        flags: flagsString,
        input: testString,
        replacement,
        engine: 'js'
      }),
    [pattern, flagsString, testString, replacement]
  )

  const execution =
    engine === 'pcre2' && pcre2State?.key === pcre2RequestKey ? pcre2State.execution : jsExecution

  const replacePreview =
    engine === 'pcre2' && pcre2State?.key === pcre2RequestKey
      ? pcre2State.replacePreview
      : jsReplacePreview

  const isPcre2Running = engine === 'pcre2' && pcre2State?.key !== pcre2RequestKey

  const trace = useMemo(
    () =>
      traceRegexExecution(pattern, flagsString, testString, {
        maxSteps: 1000,
        traceAllAttempts
      }),
    [pattern, flagsString, testString, traceAllAttempts]
  )

  const explanations = useMemo(() => explainRegex(pattern), [pattern])

  const testCaseResults = useMemo(
    () =>
      evaluateTestCases({
        pattern,
        flags: flagsString,
        replacement,
        engine,
        cases: testCases
      }),
    [pattern, flagsString, replacement, engine, testCases]
  )

  const codeSnippet = useMemo(
    () =>
      generateCodeSnippet({
        pattern,
        flags: flagsString,
        replacement,
        language: codeLanguage,
        tabWidth
      }),
    [pattern, flagsString, replacement, codeLanguage, tabWidth]
  )

  const codeMeta = useMemo(() => getCodeLanguageMeta(codeLanguage), [codeLanguage])

  const safeStepIndex = trace.steps.length === 0 ? 0 : Math.min(stepIndex, trace.steps.length - 1)
  const activeStep = trace.steps[safeStepIndex]

  useEffect(() => {
    if (!isPlaying || activeTab !== 'debugger' || trace.steps.length === 0) return
    const intervalMs = Math.max(40, Math.round(240 / playbackSpeed))
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= trace.steps.length - 1) {
          setIsPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [isPlaying, activeTab, trace.steps.length, playbackSpeed])

  const copyText = async (text: string, key: string): Promise<void> => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current))
      }, 1500)
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const handleToggleFlag = (flag: RegexFlag): void => {
    setIsPlaying(false)
    setFlags((prev) => (prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag]))
  }

  const handleSelectPreset = (presetId: RegexPresetId): void => {
    const preset = REGEX_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    const libEntry = REGEX_LIBRARY.find((e) => e.id === presetId)
    setIsPlaying(false)
    setActivePreset(preset.id)
    setPattern(preset.pattern)
    setFlags(preset.flags)
    setTestString(preset.sample)
    setReplacement(preset.replacement)
    if (libEntry?.testCases) {
      setTestCases(libEntry.testCases)
    }
    setSelectedMatchIndex(null)
    setStepIndex(0)
  }

  const handleSelectLibraryEntry = (entry: RegexLibraryEntry): void => {
    setIsPlaying(false)
    setActivePreset(entry.id)
    setPattern(entry.pattern)
    setFlags(entry.flags)
    setTestString(entry.sample)
    setReplacement(entry.replacement)
    setTestCases(entry.testCases ?? [])
    setSelectedMatchIndex(null)
    setStepIndex(0)
  }

  const handlePatternChange = (next: string): void => {
    setIsPlaying(false)
    setPattern(next)
    setActivePreset(null)
    setSelectedMatchIndex(null)
    setStepIndex(0)
  }

  const handleResetSample = (): void => {
    const preset = REGEX_PRESETS.find((p) => p.id === (activePreset ?? 'url')) ?? defaultPreset
    setIsPlaying(false)
    setTestString(preset.sample)
    setSelectedMatchIndex(null)
    setStepIndex(0)
  }

  const handleTogglePlay = (): void => {
    if (trace.steps.length === 0) return
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    if (safeStepIndex >= trace.steps.length - 1) {
      setStepIndex(0)
    }
    setIsPlaying(true)
  }

  const handleHoverNode = (nodeId: string | null, span?: SourceSpan | null): void => {
    setHoveredNodeId(nodeId)
    setHoveredSpan(span ?? null)
  }

  const handleSelectNode = (nodeId: string, span: SourceSpan): void => {
    setHoveredNodeId(nodeId)
    setHoveredSpan(span)
  }

  const matchCountLabel = `${execution.matches.length} ${execution.matches.length === 1 ? 'match' : 'matches'}`

  return (
    <section className="space-y-4 max-w-[1200px]">
      {/* Clean Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Regex Debugger</h2>
          <p className="text-sm text-muted-foreground">{TOOL_DESCRIPTION}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rd-seg-group" role="group" aria-label="Regex engine">
            <button
              type="button"
              className="rd-seg-btn"
              data-active={engine === 'js' ? 'true' : 'false'}
              onClick={() => setEngine('js')}
            >
              JavaScript
            </button>
            <button
              type="button"
              className="rd-seg-btn"
              data-active={engine === 'pcre2' ? 'true' : 'false'}
              onClick={() => setEngine('pcre2')}
            >
              PCRE2
            </button>
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Pattern presets">
            {REGEX_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="rd-preset-btn"
                data-active={activePreset === preset.id ? 'true' : 'false'}
                onClick={() => handleSelectPreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <PatternLibraryPopover onSelectEntry={handleSelectLibraryEntry} />
          <CheatSheetPopover
            onInsertSnippet={(snippet) => patternEditorRef.current?.insertAtCursor(snippet)}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => copyText(`/${pattern}/${flagsString}`, 'pattern')}
          >
            {copiedKey === 'pattern' ? (
              <Check className="size-3.5 rd-status-pass" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            <span>{copiedKey === 'pattern' ? 'Copied' : 'Copy Pattern'}</span>
          </Button>
        </div>
      </div>

      {/* Pattern Bar */}
      <div className="space-y-2">
        <div className="rd-pattern-bar">
          <span className="rd-slash">/</span>
          <PatternEditor
            ref={patternEditorRef}
            id="rd-pattern-input"
            value={pattern}
            onChange={handlePatternChange}
            hoveredSpan={hoveredSpan}
            activeStepSpan={activeTab === 'debugger' ? (activeStep?.patternSpan ?? null) : null}
            errorOffset={execution.errorOffset}
            placeholder="Enter regular expression..."
          />
          <span className="rd-slash">/</span>

          <div className="flex items-center gap-1" role="group" aria-label="Regex flags">
            {REGEX_FLAGS.map((item) => {
              const active = flags.includes(item.flag)
              return (
                <button
                  key={item.flag}
                  type="button"
                  title={item.title}
                  data-active={active ? 'true' : 'false'}
                  onClick={() => handleToggleFlag(item.flag)}
                  className="rd-flag-btn"
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="h-4 w-px bg-border mx-1" />

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium text-foreground whitespace-nowrap">
            <span
              className={cn(
                'size-2 rounded-full',
                !execution.ok
                  ? 'rd-dot-fail'
                  : execution.matches.length > 0
                    ? 'rd-dot-pass'
                    : 'rd-dot-warn'
              )}
            />
            <span>
              {execution.ok ? `${matchCountLabel} · ${execution.durationMs} ms` : 'Invalid pattern'}
            </span>
            {engine === 'pcre2' ? (
              <span className="rounded bg-primary/15 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-primary">
                {isPcre2Running
                  ? 'PCRE2…'
                  : execution.engineUsed === 'pcre2-fallback'
                    ? 'PCRE2 (Fallback)'
                    : 'PCRE2 WASM'}
              </span>
            ) : null}
          </span>
        </div>

        {!execution.ok && execution.error ? (
          <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs rd-badge-fail">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="font-mono">{execution.error}</span>
          </div>
        ) : null}

        {execution.warnings.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs rd-badge-warn">
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              {execution.warnings.map((warning, idx) => (
                <p key={idx}>{warning}</p>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Collapsible Full-Width Visual Stage */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2 bg-muted/30">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Visual Stage
            </span>
            <div className="rd-seg-group" role="group" aria-label="Visual stage mode">
              <button
                type="button"
                className="rd-seg-btn"
                data-active={visualMode === 'railroad' ? 'true' : 'false'}
                onClick={() => setVisualMode('railroad')}
              >
                Railroad
              </button>
              <button
                type="button"
                className="rd-seg-btn"
                data-active={visualMode === 'node-editor' ? 'true' : 'false'}
                onClick={() => setVisualMode('node-editor')}
              >
                Node Editor
              </button>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setVisualCollapsed((prev) => !prev)}
          >
            {visualCollapsed ? (
              <>
                <ChevronDown className="size-3.5" aria-hidden="true" />
                <span>Expand</span>
              </>
            ) : (
              <>
                <ChevronUp className="size-3.5" aria-hidden="true" />
                <span>Collapse</span>
              </>
            )}
          </Button>
        </div>

        {!visualCollapsed ? (
          <div className="p-3">
            {visualMode === 'railroad' ? (
              <RailroadDiagram
                pattern={pattern}
                groupDefs={execution.groupDefs}
                hoveredNodeId={hoveredNodeId}
                activeNodeId={activeTab === 'debugger' ? (activeStep?.nodeId ?? null) : null}
                onHoverNode={handleHoverNode}
                onSelectNode={handleSelectNode}
              />
            ) : (
              <RegexNodeEditor
                pattern={pattern}
                onChangePattern={handlePatternChange}
                hoveredNodeId={hoveredNodeId}
                activeNodeId={activeTab === 'debugger' ? (activeStep?.nodeId ?? null) : null}
                onHoverNode={handleHoverNode}
                onSelectNode={handleSelectNode}
              />
            )}
          </div>
        ) : null}
      </div>

      {/* 2-Column Split Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Live Test String + Matches & Captures */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <HighlightedTestString
            input={testString}
            matches={execution.matches}
            groupDefs={execution.groupDefs}
            activeStep={activeTab === 'debugger' ? activeStep : null}
            selectedMatchIndex={selectedMatchIndex}
            onChange={(next) => {
              setIsPlaying(false)
              setTestString(next)
              setSelectedMatchIndex(null)
              setStepIndex(0)
            }}
            onResetSample={handleResetSample}
            onClear={() => {
              setIsPlaying(false)
              setTestString('')
              setSelectedMatchIndex(null)
              setStepIndex(0)
            }}
          />

          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5 bg-muted/30">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                Matches &amp; Captures
              </span>
              <span className="text-xs font-medium text-muted-foreground">
                {matchCountLabel} · UTF-16 ranges
              </span>
            </div>

            {execution.matches.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                {execution.ok
                  ? 'No matches found for the current pattern and test string.'
                  : 'Fix the pattern syntax error above to inspect matches.'}
              </div>
            ) : (
              <ScrollArea className="max-h-96 *:data-[slot=scroll-area-viewport]:max-h-96">
                <div className="divide-y divide-border pr-2.5">
                  {execution.matches.map((match) => {
                    const isSelected = selectedMatchIndex === match.index
                    return (
                      <div
                        key={match.index}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setSelectedMatchIndex((prev) =>
                            prev === match.index ? null : match.index
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedMatchIndex((prev) =>
                              prev === match.index ? null : match.index
                            )
                          }
                        }}
                        className={cn(
                          'p-3.5 space-y-2 cursor-pointer transition-colors hover:bg-muted/40',
                          isSelected && 'bg-primary/10'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                              #{match.index}
                            </span>
                            <code className="font-mono text-xs font-medium text-foreground truncate">
                              {match.value || '(empty match)'}
                            </code>
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                            [{match.start}, {match.end})
                          </span>
                        </div>

                        {match.groups.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {match.groups.map((group) => (
                              <span
                                key={group.index}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px]',
                                  groupPillClass(group.index)
                                )}
                              >
                                {group.name ?? `$${group.index}`}:{' '}
                                {group.value !== undefined ? group.value : 'undefined'}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>

        {/* Right Column: Tabbed Inspector */}
        <div className="lg:col-span-5 rounded-xl border border-border bg-card overflow-hidden min-w-0">
          <Tabs
            value={activeTab}
            onValueChange={(val) => {
              setIsPlaying(false)
              setActiveTab(val as InspectorTab)
            }}
            className="gap-0"
          >
            <div className="border-b border-border bg-muted/30 p-1.5">
              <TabsList className="w-full">
                <TabsTrigger value="debugger" className="text-xs">
                  Debugger
                </TabsTrigger>
                <TabsTrigger value="explain" className="text-xs">
                  Explain
                </TabsTrigger>
                <TabsTrigger value="replace" className="text-xs">
                  Replace
                </TabsTrigger>
                <TabsTrigger value="tests" className="text-xs">
                  Tests
                </TabsTrigger>
                <TabsTrigger value="code" className="text-xs">
                  Code
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="debugger">
              <DebuggerPanel
                trace={trace}
                stepIndex={safeStepIndex}
                isPlaying={isPlaying}
                speed={playbackSpeed}
                traceAllAttempts={traceAllAttempts}
                onStepChange={(next) => {
                  setIsPlaying(false)
                  setStepIndex(next)
                }}
                onTogglePlay={handleTogglePlay}
                onSpeedChange={setPlaybackSpeed}
                onTraceAllAttemptsChange={(next) => {
                  setIsPlaying(false)
                  setTraceAllAttempts(next)
                  setStepIndex(0)
                }}
                onHoverStep={handleHoverNode}
              />
            </TabsContent>

            <TabsContent value="explain">
              <ExplainTreePanel
                items={explanations}
                hoveredNodeId={hoveredNodeId}
                activeNodeId={activeStep?.nodeId ?? null}
                onHoverNode={handleHoverNode}
                onSelectNode={handleSelectNode}
              />
            </TabsContent>

            <TabsContent value="replace">
              <div className="p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rd-replace-input"
                    className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    Replacement Template
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => copyText(replacePreview.output, 'replace')}
                  >
                    {copiedKey === 'replace' ? (
                      <Check className="size-3 rd-status-pass" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'replace' ? 'Copied' : 'Copy Output'}</span>
                  </Button>
                </div>
                <input
                  id="rd-replace-input"
                  type="text"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="e.g. $<protocol>://$<domain>/v3$<path>"
                  className="h-8 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring/50"
                />

                <ScrollArea className="max-h-72 *:data-[slot=scroll-area-viewport]:max-h-72 rounded-lg border border-border bg-muted/30">
                  <div className="dt-editor-surface space-y-2 p-3 pr-3.5 font-mono text-[11px]">
                    {replacePreview.diffLines.length === 0 ? (
                      <div className="text-muted-foreground">No input lines to transform.</div>
                    ) : (
                      replacePreview.diffLines.map((line) => (
                        <div key={line.lineNumber} className="space-y-0.5">
                          {line.changed ? (
                            <>
                              <div className="text-muted-foreground line-through break-all">
                                {line.before}
                              </div>
                              <div className="rd-status-pass font-medium break-all">
                                {line.after}
                              </div>
                            </>
                          ) : (
                            <div className="text-muted-foreground break-all">
                              {line.before || ' '}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>
            </TabsContent>

            <TabsContent value="tests">
              <TestCasesPanel
                cases={testCases}
                results={testCaseResults}
                onChangeCases={setTestCases}
              />
            </TabsContent>

            <TabsContent value="code">
              <div className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {CODE_LANGUAGES.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setCodeLanguage(lang.id)}
                        className={cn(
                          'rounded-md px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer',
                          codeLanguage === lang.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        )}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => copyText(codeSnippet, 'code')}
                  >
                    {copiedKey === 'code' ? (
                      <Check className="size-3 rd-status-pass" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'code' ? 'Copied' : 'Copy'}</span>
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {codeMeta.title}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {codeMeta.subtitle}
                  </span>
                </div>
                <ScrollArea className="max-h-80 *:data-[slot=scroll-area-viewport]:max-h-80 rounded-lg border border-border bg-muted/40">
                  <pre className="dt-editor-surface p-3 pr-3.5 font-mono text-[11px] leading-relaxed text-foreground">
                    {codeSnippet}
                  </pre>
                  <ScrollBar orientation="horizontal" />
                </ScrollArea>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </section>
  )
}
