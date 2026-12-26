import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Check, Copy } from 'lucide-react'
import {
  NS_PER_MS,
  computeDurationBetween,
  computeDurationOffset,
  getNowNs,
  msToWallClock,
  nsToMs
} from '@renderer/features/datetime/date-math'
import type {
  DurationOffsetUnits,
  DurationOperation,
  WallClockParts
} from '@renderer/features/datetime/types'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Checkbox } from '@renderer/shadcn/ui/checkbox'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

export interface DurationCalculatorPanelProps {
  activeNs: bigint
  onApplyTimestampNs: (nextNs: bigint) => void
}

type DurationUnitKey = keyof DurationOffsetUnits
type DurationUnitDrafts = Record<DurationUnitKey, string>

const MAX_SAFE_DATE_MS = 8_640_000_000_000_000

const DEFAULT_UNIT_DRAFTS: DurationUnitDrafts = {
  years: '0',
  months: '0',
  weeks: '2',
  days: '3',
  hours: '4',
  minutes: '0',
  seconds: '0'
}

const ZERO_UNIT_DRAFTS: DurationUnitDrafts = {
  years: '0',
  months: '0',
  weeks: '0',
  days: '0',
  hours: '0',
  minutes: '0',
  seconds: '0'
}

const DURATION_UNIT_FIELDS: readonly {
  key: DurationUnitKey
  id: string
  label: string
}[] = [
  { key: 'years', id: 'calc-years', label: 'Years' },
  { key: 'months', id: 'calc-months', label: 'Months' },
  { key: 'weeks', id: 'calc-weeks', label: 'Weeks' },
  { key: 'days', id: 'calc-days', label: 'Days' },
  { key: 'hours', id: 'calc-hours', label: 'Hours' },
  { key: 'minutes', id: 'calc-minutes', label: 'Minutes' },
  { key: 'seconds', id: 'calc-seconds', label: 'Seconds' }
]

const FALLBACK_STAT_LABELS = [
  'Total Days',
  'Total Hours',
  'Total Minutes',
  'Total Seconds',
  'Business Days',
  'Weekend Days'
] as const

function toSafeLocalWallClock(ns: bigint): WallClockParts {
  const ms = nsToMs(ns)
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_SAFE_DATE_MS) {
    return msToWallClock(Date.now(), 'local')
  }
  return msToWallClock(ms, 'local')
}

function normalizeTimeValue(timeStr: string): string {
  const trimmed = timeStr.trim()
  if (!trimmed) return '00:00:00'
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed
}

function normalizeWallClock(parts: WallClockParts): WallClockParts {
  return {
    date: parts.date,
    time: normalizeTimeValue(parts.time)
  }
}

function parseNonNegativeInt(raw: string): number {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return parsed
}

export function DurationCalculatorPanel({
  activeNs,
  onApplyTimestampNs
}: DurationCalculatorPanelProps): React.JSX.Element {
  const [startParts, setStartParts] = useState<WallClockParts>(() => {
    const activeWall = toSafeLocalWallClock(activeNs)
    return {
      date: `${activeWall.date.slice(0, 4)}-01-01`,
      time: '09:00:00'
    }
  })
  const [endParts, setEndParts] = useState<WallClockParts>(() => toSafeLocalWallClock(activeNs))
  const [includeEndDay, setIncludeEndDay] = useState<boolean>(false)

  const [operation, setOperation] = useState<DurationOperation>('add')
  const [baseParts, setBaseParts] = useState<WallClockParts>(() => toSafeLocalWallClock(activeNs))
  const [unitDrafts, setUnitDrafts] = useState<DurationUnitDrafts>(DEFAULT_UNIT_DRAFTS)
  const [copiedIso, setCopiedIso] = useState<boolean>(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const betweenResult = useMemo(
    () =>
      computeDurationBetween(
        normalizeWallClock(startParts),
        normalizeWallClock(endParts),
        includeEndDay
      ),
    [startParts, endParts, includeEndDay]
  )

  const offsetUnits = useMemo<DurationOffsetUnits>(
    () => ({
      years: parseNonNegativeInt(unitDrafts.years),
      months: parseNonNegativeInt(unitDrafts.months),
      weeks: parseNonNegativeInt(unitDrafts.weeks),
      days: parseNonNegativeInt(unitDrafts.days),
      hours: parseNonNegativeInt(unitDrafts.hours),
      minutes: parseNonNegativeInt(unitDrafts.minutes),
      seconds: parseNonNegativeInt(unitDrafts.seconds)
    }),
    [unitDrafts]
  )

  const offsetResult = useMemo(
    () => computeDurationOffset(normalizeWallClock(baseParts), offsetUnits, operation),
    [baseParts, offsetUnits, operation]
  )

  const handleSwapDates = (): void => {
    setStartParts(endParts)
    setEndParts(startParts)
  }

  const handleUseActiveStart = (): void => {
    setStartParts(toSafeLocalWallClock(activeNs))
  }

  const handleSetEndToNow = (): void => {
    setEndParts(toSafeLocalWallClock(getNowNs()))
  }

  const handleUseActiveBase = (): void => {
    setBaseParts(toSafeLocalWallClock(activeNs))
  }

  const handleOperationChange = (nextValue: string): void => {
    if (nextValue === 'add' || nextValue === 'sub') {
      setOperation(nextValue)
    }
  }

  const handleUnitChange = (key: DurationUnitKey, rawValue: string): void => {
    setUnitDrafts((prev) => ({
      ...prev,
      [key]: rawValue
    }))
  }

  const handleUnitBlur = (key: DurationUnitKey): void => {
    setUnitDrafts((prev) => ({
      ...prev,
      [key]: String(parseNonNegativeInt(prev[key]))
    }))
  }

  const handleClearUnits = (): void => {
    setUnitDrafts(ZERO_UNIT_DRAFTS)
  }

  const handleApplyResult = (): void => {
    if (!offsetResult) return
    onApplyTimestampNs(BigInt(Math.trunc(offsetResult.resultMs)) * NS_PER_MS)
  }

  const handleCopyIso = async (): Promise<void> => {
    if (!offsetResult) return
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(offsetResult.isoString)
        setCopiedIso(true)
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current)
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedIso(false)
          copyTimerRef.current = null
        }, 1000)
      }
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const displayStats =
    betweenResult?.stats ??
    FALLBACK_STAT_LABELS.map((label) => ({
      label,
      value: '—'
    }))

  return (
    <section
      className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
      aria-label="Date and time duration calculators"
    >
      <Card className="justify-between lg:col-span-6">
        <CardContent className="flex h-full flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-medium">Time Between Dates</h3>
                <p className="text-xs text-muted-foreground">
                  Exact calendar &amp; elapsed breakdown between two timestamps.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleSwapDates}>
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Swap</span>
              </Button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="dur-start-date" className="text-xs">
                  Start Date &amp; Time
                </Label>
                <button
                  type="button"
                  onClick={handleUseActiveStart}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Use Active
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="dur-start-date"
                  type="date"
                  value={startParts.date}
                  onChange={(event) =>
                    setStartParts((prev) => ({ ...prev, date: event.target.value }))
                  }
                  className="flex-1 font-mono text-xs"
                />
                <Input
                  id="dur-start-time"
                  type="time"
                  step="1"
                  aria-label="Start time"
                  value={startParts.time}
                  onChange={(event) =>
                    setStartParts((prev) => ({ ...prev, time: event.target.value }))
                  }
                  className="w-36 shrink-0 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="dur-end-date" className="text-xs">
                  End Date &amp; Time
                </Label>
                <button
                  type="button"
                  onClick={handleSetEndToNow}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Set to Now
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="dur-end-date"
                  type="date"
                  value={endParts.date}
                  onChange={(event) =>
                    setEndParts((prev) => ({ ...prev, date: event.target.value }))
                  }
                  className="flex-1 font-mono text-xs"
                />
                <Input
                  id="dur-end-time"
                  type="time"
                  step="1"
                  aria-label="End time"
                  value={endParts.time}
                  onChange={(event) =>
                    setEndParts((prev) => ({ ...prev, time: event.target.value }))
                  }
                  className="w-36 shrink-0 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="dur-include-end"
                checked={includeEndDay}
                onCheckedChange={(checked) => setIncludeEndDay(Boolean(checked))}
              />
              <Label htmlFor="dur-include-end" className="cursor-pointer text-xs font-medium">
                Include end day in calculation (+1 day)
              </Label>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1 rounded-lg border border-border bg-muted/50 p-3">
              <span className="block text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                Calendar Breakdown
              </span>
              <p className="text-sm font-medium text-foreground tabular-nums">
                {betweenResult
                  ? betweenResult.breakdownText
                  : 'Enter valid start and end dates to calculate breakdown'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {displayStats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-md border border-border bg-background px-2.5 py-2"
                >
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {stat.label}
                  </span>
                  <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                    {stat.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="justify-between lg:col-span-6">
        <CardContent className="flex h-full flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-medium">Add / Subtract Duration</h3>
                <p className="text-xs text-muted-foreground">
                  Offset any starting timestamp by calendar or time units.
                </p>
              </div>
              <Tabs value={operation} onValueChange={handleOperationChange}>
                <TabsList aria-label="Operation" className="h-7 group-data-horizontal/tabs:h-7">
                  <TabsTrigger value="add" className="px-2.5 text-xs">
                    + Add
                  </TabsTrigger>
                  <TabsTrigger value="sub" className="px-2.5 text-xs">
                    − Subtract
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="calc-base-date" className="text-xs">
                  Starting Date &amp; Time
                </Label>
                <button
                  type="button"
                  onClick={handleUseActiveBase}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Use Active
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="calc-base-date"
                  type="date"
                  value={baseParts.date}
                  onChange={(event) =>
                    setBaseParts((prev) => ({ ...prev, date: event.target.value }))
                  }
                  className="flex-1 font-mono text-xs"
                />
                <Input
                  id="calc-base-time"
                  type="time"
                  step="1"
                  aria-label="Starting time"
                  value={baseParts.time}
                  onChange={(event) =>
                    setBaseParts((prev) => ({ ...prev, time: event.target.value }))
                  }
                  className="w-36 shrink-0 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {DURATION_UNIT_FIELDS.map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label htmlFor={field.id} className="text-xs text-muted-foreground">
                    {field.label}
                  </Label>
                  <Input
                    id={field.id}
                    type="number"
                    min={0}
                    value={unitDrafts[field.key]}
                    onChange={(event) => handleUnitChange(field.key, event.target.value)}
                    onBlur={() => handleUnitBlur(field.key)}
                    className="font-mono text-xs tabular-nums"
                  />
                </div>
              ))}
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClearUnits}
                  className="w-full text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </Button>
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  Resulting Timestamp
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={!offsetResult}
                    onClick={handleApplyResult}
                    className="text-primary"
                  >
                    Set as Active
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={!offsetResult}
                    onClick={() => void handleCopyIso()}
                  >
                    {copiedIso ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy ISO</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <p className="text-base font-medium text-foreground tabular-nums">
                {offsetResult ? offsetResult.humanLabel : 'Enter a valid starting date'}
              </p>

              <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
                <code className="truncate rounded-md border border-border/60 bg-background px-2.5 py-1 font-mono text-xs text-foreground select-all">
                  {offsetResult ? offsetResult.isoString : '—'}
                </code>
                <code className="truncate rounded-md border border-border/60 bg-background px-2.5 py-1 font-mono text-xs text-foreground select-all tabular-nums">
                  {offsetResult ? `Unix: ${offsetResult.unixSeconds}` : 'Unix: —'}
                </code>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
