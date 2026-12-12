import { useEffect, useRef } from 'react'
import {
  AlertTriangle,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play
} from 'lucide-react'
import type { DebugStepState, DebugTraceResult, SourceSpan } from '@renderer/features/regex/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Button } from '@renderer/shadcn/ui/button'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Slider } from '@renderer/shadcn/ui/slider'
import { Switch } from '@renderer/shadcn/ui/switch'

export interface DebuggerPanelProps {
  trace: DebugTraceResult
  stepIndex: number
  isPlaying: boolean
  speed: number
  traceAllAttempts: boolean
  onStepChange: (nextIndex: number) => void
  onTogglePlay: () => void
  onSpeedChange: (nextSpeed: number) => void
  onTraceAllAttemptsChange: (next: boolean) => void
  onHoverStep?: (nodeId: string | null, span?: SourceSpan | null) => void
}

const SPEED_OPTIONS: ReadonlyArray<number> = [0.5, 1, 2, 4]

function stepStateClass(state: DebugStepState): string {
  switch (state) {
    case 'Capture':
    case 'Match':
      return 'rd-status-pass'
    case 'Backtrack':
    case 'Fail':
      return 'rd-status-fail'
    case 'Optional':
    case 'Branch':
      return 'rd-status-warn'
    case 'Assert':
      return 'rd-status-assert'
    case 'Advance':
    case 'Literal':
    default:
      return 'rd-status-info'
  }
}

function groupPillClass(index: number): string {
  const slot = ((Math.max(1, index) - 1) % 5) + 1
  return `rd-g${slot}`
}

export function DebuggerPanel({
  trace,
  stepIndex,
  isPlaying,
  speed,
  traceAllAttempts,
  onStepChange,
  onTogglePlay,
  onSpeedChange,
  onTraceAllAttemptsChange,
  onHoverStep
}: DebuggerPanelProps): React.JSX.Element {
  const totalSteps = trace.steps.length
  const safeStepIndex = totalSteps === 0 ? 0 : Math.min(Math.max(0, stepIndex), totalSteps - 1)
  const activeStep = totalSteps > 0 ? trace.steps[safeStepIndex] : undefined
  const captureEntries = activeStep
    ? Object.entries(activeStep.capturesSnapshot).filter(([, val]) => val !== undefined)
    : []

  const tableScrollRef = useRef<HTMLDivElement | null>(null)
  const hasMountedRef = useRef<boolean>(false)

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      if (safeStepIndex === 0) {
        return
      }
    }
    const activeRow =
      tableScrollRef.current?.querySelector<HTMLTableRowElement>('tr[data-active="true"]')
    activeRow?.scrollIntoView?.({ block: 'nearest' })
  }, [safeStepIndex])

  return (
    <div className="p-4 space-y-3">
      {/* Transport & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Debugger transport">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onStepChange(0)}
            disabled={totalSteps === 0 || safeStepIndex === 0}
            title="First step"
          >
            <ChevronFirst className="size-3.5" aria-hidden="true" />
            <span className="sr-only">First</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onStepChange(Math.max(0, safeStepIndex - 1))}
            disabled={totalSteps === 0 || safeStepIndex === 0}
            title="Previous step"
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
            <span>Prev</span>
          </Button>
          <Button
            id="rd-step-play"
            type="button"
            variant={isPlaying ? 'secondary' : 'default'}
            size="xs"
            onClick={onTogglePlay}
            disabled={totalSteps === 0}
          >
            {isPlaying ? (
              <>
                <Pause className="size-3" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="size-3" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onStepChange(Math.min(Math.max(0, totalSteps - 1), safeStepIndex + 1))}
            disabled={totalSteps === 0 || safeStepIndex >= totalSteps - 1}
            title="Next step"
          >
            <span>Next</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onStepChange(Math.max(0, totalSteps - 1))}
            disabled={totalSteps === 0 || safeStepIndex >= totalSteps - 1}
            title="Last step"
          >
            <ChevronLast className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Last</span>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium text-foreground">
            Step {totalSteps === 0 ? 0 : safeStepIndex + 1} / {totalSteps}
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              trace.backtracks > 0 ? 'rd-badge-warn' : 'rd-badge-pass'
            )}
          >
            {trace.backtracks} {trace.backtracks === 1 ? 'Backtrack' : 'Backtracks'}
          </span>
        </div>
      </div>

      {/* Speed & Trace All Attempts */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
          <span className="text-[11px] text-muted-foreground mr-1">Speed</span>
          {SPEED_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onSpeedChange(opt)}
              className={cn(
                'rounded px-1.5 py-0.5 font-mono text-[11px] border transition-colors cursor-pointer',
                speed === opt
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:text-foreground'
              )}
            >
              {opt}x
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer select-none">
          <span>Trace all attempts</span>
          <Switch
            size="sm"
            checked={traceAllAttempts}
            onCheckedChange={(checked) => onTraceAllAttemptsChange(checked)}
          />
        </label>
      </div>

      {/* Scrubber */}
      <div className="py-1">
        <Slider
          id="rd-step-scrubber"
          aria-label="Debugger step scrubber"
          min={1}
          max={Math.max(1, totalSteps)}
          value={[totalSteps === 0 ? 1 : safeStepIndex + 1]}
          disabled={totalSteps === 0}
          onValueChange={(val) => {
            const v = Array.isArray(val) ? val[0] : val
            if (typeof v === 'number' && !Number.isNaN(v)) {
              onStepChange(Math.max(0, v - 1))
            }
          }}
        />
      </div>

      {/* Truncated Warning */}
      {trace.truncated ? (
        <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] rd-badge-warn">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Execution trace reached step limit and was truncated.</span>
        </div>
      ) : null}

      {/* Active Token & Capture Snapshot Card */}
      {activeStep ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-semibold uppercase tracking-wider">Active Token</span>
            <span className="font-mono">
              pos {activeStep.start} → {activeStep.end}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <code className="font-mono text-xs font-medium text-foreground break-all">
              {activeStep.token}
            </code>
            <span
              className={cn(
                'font-mono text-[11px] font-semibold',
                stepStateClass(activeStep.state)
              )}
            >
              {activeStep.state}
            </span>
          </div>
          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
            {activeStep.matchedText ? (
              <>
                <span>Matched</span>
                <code className="font-mono text-foreground bg-background px-1 py-0.5 rounded border border-border">
                  {activeStep.matchedText}
                </code>
                <span>·</span>
              </>
            ) : null}
            <span>{activeStep.detail}</span>
          </div>
          {captureEntries.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-0.5">
                Captures
              </span>
              {captureEntries.map(([key, value], idx) => {
                const numericMatch = /^\$(\d+)$/.exec(key)
                const groupSlot = numericMatch ? Number(numericMatch[1]) : idx + 1
                return (
                  <span
                    key={key}
                    className={cn(
                      'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px]',
                      groupPillClass(groupSlot)
                    )}
                  >
                    {key}: {value}
                  </span>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          No execution steps recorded.
        </div>
      )}

      {/* Full Scrollable Step Table */}
      {totalSteps > 0 ? (
        <div className="rounded-lg border border-border overflow-hidden">
          <ScrollArea
            ref={tableScrollRef}
            className="max-h-64 *:data-[slot=scroll-area-viewport]:max-h-64"
          >
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-2.5 py-1.5 font-medium">Step</th>
                  <th className="px-2.5 py-1.5 font-medium">Token</th>
                  <th className="px-2.5 py-1.5 font-medium">Span</th>
                  <th className="px-2.5 pr-4 py-1.5 font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-[11px]">
                {trace.steps.map((row, idx) => {
                  const isActive = idx === safeStepIndex
                  return (
                    <tr
                      key={row.step}
                      data-active={isActive ? 'true' : 'false'}
                      onClick={() => onStepChange(idx)}
                      onMouseEnter={() =>
                        onHoverStep?.(row.nodeId ?? null, row.patternSpan ?? null)
                      }
                      onMouseLeave={() => onHoverStep?.(null, null)}
                      className={cn(
                        'rd-step-row scroll-mt-7 cursor-pointer hover:bg-muted/40 transition-colors',
                        isActive && 'bg-primary/10'
                      )}
                    >
                      <td
                        className={cn(
                          'px-2.5 py-1.5',
                          isActive ? 'font-semibold text-foreground' : 'text-muted-foreground'
                        )}
                      >
                        {row.step}
                      </td>
                      <td
                        className={cn(
                          'px-2.5 py-1.5 max-w-[140px] truncate',
                          isActive ? 'font-semibold text-foreground' : 'text-foreground'
                        )}
                        title={row.token}
                      >
                        {row.token}
                      </td>
                      <td
                        className={cn(
                          'px-2.5 py-1.5 whitespace-nowrap',
                          isActive && 'font-semibold'
                        )}
                      >
                        [{row.start}, {row.end})
                      </td>
                      <td
                        className={cn(
                          'px-2.5 pr-4 py-1.5',
                          isActive && 'font-semibold',
                          stepStateClass(row.state)
                        )}
                      >
                        {row.state}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollArea>
        </div>
      ) : null}
    </div>
  )
}
