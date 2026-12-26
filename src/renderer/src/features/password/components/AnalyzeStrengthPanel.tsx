import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  Eye,
  EyeOff,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  X
} from 'lucide-react'
import { PASSWORD_CHANNELS } from '@shared/ipc'
import { MAX_ANALYZE_CODE_POINTS, analyzePasswordStrength } from '../analyzer'
import { BreachChecker } from '../breach-checker'
import type { BreachCheckResult, PatternSegmentTone } from '../types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/shadcn/ui/collapsible'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/shadcn/ui/empty'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { Spinner } from '@renderer/shadcn/ui/spinner'

const WEAK_EXAMPLE = 'Tr0ub4dor2026qwerty9$k'
const HIBP_DEBOUNCE_MS = 350

const METER_LABELS = [
  '0 · Very Weak',
  '1 · Weak',
  '2 · Fair',
  '3 · Strong',
  '4 · Very Strong'
] as const

function getSegmentToneClass(tone: PatternSegmentTone): { box: string; sub: string } {
  switch (tone) {
    case 'critical':
      return {
        box: 'border-destructive/50 bg-destructive/10',
        sub: 'text-destructive'
      }
    case 'warning':
      return {
        box: 'border-amber-500/50 bg-amber-500/10',
        sub: 'text-amber-700 dark:text-amber-400'
      }
    case 'strong':
      return {
        box: 'border-primary bg-primary/10 dark:border-sidebar-primary dark:bg-sidebar-primary/15',
        sub: 'text-primary dark:text-sidebar-primary'
      }
    default:
      return {
        box: 'border-border bg-muted/60',
        sub: 'text-muted-foreground'
      }
  }
}

function getMeterSegmentFill(score: number, index: number, isCompromised: boolean): string {
  if (isCompromised) {
    return 'bg-destructive'
  }
  if (index > score) {
    return 'bg-muted'
  }
  if (score <= 1) {
    return 'bg-destructive'
  }
  if (score === 2) {
    return 'bg-amber-500'
  }
  return 'bg-primary dark:bg-sidebar-primary'
}

interface AnalyzeStrengthPanelProps {
  candidate: string
  onCandidateChange: (value: string) => void
}

export function AnalyzeStrengthPanel({
  candidate,
  onCandidateChange
}: AnalyzeStrengthPanelProps): React.JSX.Element {
  const [visible, setVisible] = useState(true)
  const [contextOpen, setContextOpen] = useState(false)
  const [contextTokens, setContextTokens] = useState<string[]>([])
  const [newTokenInput, setNewTokenInput] = useState('')
  const [liveHibpEnabled, setLiveHibpEnabled] = useState(true)
  const [breachRecord, setBreachRecord] = useState<{
    candidate: string
    result: BreachCheckResult
  } | null>(null)

  const [breachChecker] = useState(
    () =>
      new BreachChecker(async (prefix) => {
        return window.api.invoke(PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH, prefix)
      })
  )
  const abortControllerRef = useRef<AbortController | null>(null)
  const debounceTimerRef = useRef<number | null>(null)

  const analysis = useMemo(
    () => analyzePasswordStrength(candidate, contextTokens),
    [candidate, contextTokens]
  )

  const nfcCodePointCount = useMemo(
    () => (candidate.length === 0 ? 0 : Array.from(candidate.normalize('NFC')).length),
    [candidate]
  )

  const cancelPendingCheck = useCallback((): void => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }, [])

  const runBreachCheck = useCallback(
    async (value: string): Promise<void> => {
      if (!value) {
        setBreachRecord(null)
        return
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      const controller = new AbortController()
      abortControllerRef.current = controller
      setBreachRecord({ candidate: value, result: { status: 'loading' } })

      const result = await breachChecker.check(value, controller.signal)
      if (!controller.signal.aborted) {
        setBreachRecord({ candidate: value, result })
      }
    },
    [breachChecker]
  )

  useEffect(() => {
    cancelPendingCheck()
    if (!candidate || !liveHibpEnabled) {
      return
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      void runBreachCheck(candidate)
    }, HIBP_DEBOUNCE_MS)

    return () => {
      cancelPendingCheck()
    }
  }, [candidate, liveHibpEnabled, runBreachCheck, cancelPendingCheck])

  useEffect(() => {
    return () => {
      cancelPendingCheck()
    }
  }, [cancelPendingCheck])

  const handleAddContextToken = (): void => {
    const trimmed = newTokenInput.trim()
    if (!trimmed) return
    const normalized = trimmed.normalize('NFC')
    if (!contextTokens.some((t) => t.toLowerCase() === normalized.toLowerCase())) {
      setContextTokens((prev) => [...prev, normalized])
    }
    setNewTokenInput('')
  }

  const handleRemoveContextToken = (token: string): void => {
    setContextTokens((prev) => prev.filter((item) => item !== token))
  }

  const activeBreachResult =
    breachRecord && breachRecord.candidate === candidate ? breachRecord.result : null
  const effectiveBreachState: BreachCheckResult = !candidate
    ? { status: 'idle' }
    : (activeBreachResult ?? (liveHibpEnabled ? { status: 'idle' } : { status: 'paused' }))

  const isCompromised = effectiveBreachState.status === 'compromised'
  const crackTimeCards = analysis
    ? [
        analysis.crackTimes.onlineThrottled100PerHour,
        analysis.crackTimes.onlineNoThrottling10PerSecond,
        analysis.crackTimes.offlineSlowHashing1e4PerSecond,
        analysis.crackTimes.offlineFastHashing1e10PerSecond
      ]
    : []

  return (
    <div className="space-y-4">
      {/* 1. Candidate Password Card */}
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="candidate-password-input" className="text-base font-medium">
              Candidate Password
            </Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {analysis?.wasTruncated && (
                <Badge
                  variant="outline"
                  role="status"
                  className="border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  <span>First {MAX_ANALYZE_CODE_POINTS} code points analyzed</span>
                </Badge>
              )}
              <Badge variant="secondary" className="font-mono tabular-nums">
                {analysis?.wasTruncated
                  ? `${analysis.totalCodePoints} code points · first ${MAX_ANALYZE_CODE_POINTS} analyzed`
                  : `${nfcCodePointCount} / ${MAX_ANALYZE_CODE_POINTS}`}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onCandidateChange(WEAK_EXAMPLE)}
              >
                Try Weak Example
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={!candidate}
                onClick={() => onCandidateChange('')}
              >
                Clear
              </Button>
            </div>
          </div>

          <div className="relative flex items-center">
            <Input
              id="candidate-password-input"
              type={visible ? 'text' : 'password'}
              value={candidate}
              onChange={(e) => onCandidateChange(e.target.value)}
              placeholder="Enter or paste a password to evaluate..."
              aria-label="Candidate password"
              autoComplete="off"
              spellCheck={false}
              className="h-10 pr-20 font-mono text-sm"
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible((prev) => !prev)}
              className="absolute right-1.5 text-muted-foreground hover:text-foreground"
            >
              {visible ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Show</span>
                </>
              )}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Evaluated locally in memory using Unicode NFC normalization and zxcvbn. Live breach
            checks send only a 5-character SHA-1 prefix (HIBP k-anonymity).
          </p>

          {/* Collapsible Personal Context Tokens */}
          <Collapsible
            open={contextOpen}
            onOpenChange={setContextOpen}
            className="rounded-lg border border-border bg-muted/30 px-3 py-2"
          >
            <CollapsibleTrigger className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-foreground">
              <span>
                Personal Context Tokens (Optional)
                {contextTokens.length > 0 ? ` · ${contextTokens.length}` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span>Penalizes names, domains, or orgs</span>
                <ChevronDown
                  className={cn('h-3.5 w-3.5 transition-transform', contextOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-2.5 pt-2">
              {contextTokens.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {contextTokens.map((token) => (
                    <Badge
                      key={token}
                      variant="outline"
                      className="gap-1 bg-background font-mono text-xs"
                    >
                      <span>{token}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${token}`}
                        onClick={() => handleRemoveContextToken(token)}
                        className="rounded-full text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <Input
                  value={newTokenInput}
                  onChange={(e) => setNewTokenInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddContextToken()
                    }
                  }}
                  placeholder="Add identifier (e.g. alex.dev@acme-corp.io)..."
                  aria-label="New personal context token"
                  className="flex-1 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddContextToken}
                  disabled={!newTokenInput.trim()}
                >
                  Add Token
                </Button>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>

      {!analysis ? (
        <Card>
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldCheck className="h-4 w-4 text-primary dark:text-sidebar-primary" />
              </EmptyMedia>
              <EmptyTitle>Enter a password to analyze</EmptyTitle>
              <EmptyDescription>
                Type or paste any password above to inspect effective bits, crack-time estimates,
                pattern matches, and HIBP breach exposure.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onCandidateChange(WEAK_EXAMPLE)}
              >
                Try Weak Example
              </Button>
            </EmptyContent>
          </Empty>
        </Card>
      ) : (
        <>
          {/* 2. Strength Score & Verdict Card */}
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-medium text-foreground">Strength Score:</span>
                  {isCompromised ? (
                    <Badge variant="destructive" data-testid="strength-verdict-badge">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Compromised (Local: {analysis.score} / 4 · {analysis.tierLabel})
                      </span>
                    </Badge>
                  ) : (
                    <Badge
                      variant={analysis.score <= 1 ? 'destructive' : 'outline'}
                      data-testid="strength-verdict-badge"
                      className={cn(
                        analysis.score === 2 &&
                          'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400',
                        analysis.score >= 3 &&
                          'border-primary bg-primary/10 text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                      )}
                    >
                      {analysis.score} / 4 · {analysis.tierLabel}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    Effective Resistance: ~{analysis.effectiveBits.toFixed(1)} bits
                  </Badge>
                  <Badge variant="outline" className="font-mono text-muted-foreground tabular-nums">
                    Estimated Guesses: 10^{analysis.guessesLog10.toFixed(1)}
                  </Badge>
                </div>
              </div>

              <div
                className="grid grid-cols-5 gap-1.5"
                role="meter"
                aria-label="Password strength score"
                aria-valuemin={0}
                aria-valuemax={4}
                aria-valuenow={analysis.score}
              >
                {[0, 1, 2, 3, 4].map((index) => (
                  <div
                    key={index}
                    className={cn(
                      'h-2 rounded-full transition-colors',
                      getMeterSegmentFill(analysis.score, index, isCompromised)
                    )}
                  />
                ))}
              </div>
              <div className="grid grid-cols-5 text-center text-xs text-muted-foreground">
                {METER_LABELS.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* 3. Breach Corpus Check (HIBP k-Anonymity) */}
          <Card size="sm">
            <CardContent className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  Breach Corpus Check (HIBP k-Anonymity)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-pressed={liveHibpEnabled}
                    onClick={() => {
                      if (liveHibpEnabled) {
                        cancelPendingCheck()
                        setBreachRecord(null)
                        setLiveHibpEnabled(false)
                      } else {
                        setLiveHibpEnabled(true)
                      }
                    }}
                  >
                    {liveHibpEnabled ? (
                      <>
                        <Pause className="h-3 w-3" aria-hidden="true" />
                        <span>Pause Live Check</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>Resume Live Check</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void runBreachCheck(candidate)}
                    disabled={effectiveBreachState.status === 'loading'}
                  >
                    <RefreshCw
                      className={cn(
                        'h-3 w-3',
                        effectiveBreachState.status === 'loading' && 'animate-spin'
                      )}
                      aria-hidden="true"
                    />
                    <span>Recheck</span>
                  </Button>
                </div>
              </div>

              {effectiveBreachState.status === 'loading' && (
                <div
                  role="status"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground"
                >
                  <Spinner className="size-4 text-primary dark:text-sidebar-primary" />
                  <span>Querying HIBP range API with 5-character SHA-1 prefix…</span>
                </div>
              )}

              {effectiveBreachState.status === 'compromised' && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-destructive/60 bg-destructive/10 p-3"
                >
                  <ShieldAlert
                    className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-destructive">
                      Exposed in {(effectiveBreachState.breachCount ?? 0).toLocaleString('en-US')}{' '}
                      known data breaches — unsafe to use regardless of pattern score.
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      SHA-1 Prefix: {effectiveBreachState.prefix} (k-anonymity local suffix match)
                    </p>
                  </div>
                </div>
              )}

              {effectiveBreachState.status === 'clear' && (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-lg border border-primary bg-primary/10 p-3 dark:border-sidebar-primary dark:bg-sidebar-primary/15"
                >
                  <ShieldCheck
                    className="mt-0.5 h-5 w-5 shrink-0 text-primary dark:text-sidebar-primary"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-primary dark:text-sidebar-primary">
                      Not found in breached credential corpus (HIBP k-anonymity).
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      0 matches for SHA-1 prefix: {effectiveBreachState.prefix}
                    </p>
                  </div>
                </div>
              )}

              {effectiveBreachState.status === 'offline' && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
                >
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-medium text-foreground">Offline — breach lookup skipped</p>
                    <p>
                      Local strength evaluation remains active.
                      {effectiveBreachState.message ? ` (${effectiveBreachState.message})` : ''}
                    </p>
                  </div>
                </div>
              )}

              {effectiveBreachState.status === 'paused' && (
                <div
                  role="status"
                  className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
                >
                  Live HIBP Check is paused. Click Resume Live Check or Recheck to verify breach
                  exposure.
                </div>
              )}

              {effectiveBreachState.status === 'error' && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{effectiveBreachState.message ?? 'Breach check failed unexpectedly.'}</span>
                </div>
              )}

              {effectiveBreachState.status === 'idle' && (
                <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  Waiting to check SHA-1 prefix against HIBP range API…
                </div>
              )}
            </CardContent>
          </Card>

          {/* 4. 2x2 Crack-Time Threat Model Grid */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {crackTimeCards.map((model) => (
              <Card key={model.id} size="sm">
                <CardContent className="space-y-1">
                  <span className="block text-xs text-muted-foreground">
                    {model.label} ({model.rateLabel})
                  </span>
                  <span
                    className={cn(
                      'block text-lg font-semibold tracking-tight tabular-nums',
                      model.isFastCrackCritical ? 'text-destructive' : 'text-foreground'
                    )}
                  >
                    {model.display}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* 5. Pattern & Token Decomposition Strip */}
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-medium text-foreground">
                  Pattern &amp; Token Decomposition
                </h3>
                <span className="text-xs text-muted-foreground">
                  Detected attacker rule segments
                </span>
              </div>
              {analysis.sequence.length === 0 ? (
                <p className="text-xs text-muted-foreground">No structured patterns detected.</p>
              ) : (
                <div className="flex flex-wrap items-stretch gap-2">
                  {analysis.sequence.map((seg, idx) => {
                    const tone = getSegmentToneClass(seg.tone)
                    return (
                      <div
                        key={`${seg.startIndex}-${seg.endIndex}-${idx}`}
                        className={cn('space-y-1 rounded-md border px-3 py-2', tone.box)}
                      >
                        <div className="font-mono text-xs font-medium text-foreground break-all">
                          {seg.token}
                        </div>
                        <div className={cn('text-xs font-medium', tone.sub)}>
                          {seg.label} · 10^{seg.guessesLog10.toFixed(1)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{seg.details}</div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 6. Actionable Remediation Callout */}
          <Card size="sm" className="bg-muted/30">
            <CardContent className="flex items-start gap-2.5">
              {analysis.score >= 3 && !isCompromised ? (
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-sidebar-primary"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
              )}
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-foreground">
                  {isCompromised
                    ? 'This password has appeared in a known breach and must be replaced immediately.'
                    : analysis.feedback.warning ||
                      (analysis.score >= 3
                        ? 'Strong resistance against offline cracking attacks.'
                        : 'Consider increasing length or switching to a random password or EFF Diceware passphrase.')}
                </p>
                {analysis.feedback.suggestions.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                    {analysis.feedback.suggestions.map((suggestion) => (
                      <li key={suggestion}>{suggestion}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
