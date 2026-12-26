import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Braces,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Globe,
  Pin,
  Search,
  Timer
} from 'lucide-react'
import {
  DATE_FORMAT_TABS,
  DEFAULT_PINNED_FORMAT_IDS,
  IANA_ZONES,
  MAX_JS_DATE_MS,
  NS_PER_MS,
  NS_PER_SEC,
  QUICK_SHIFT_OPTIONS,
  STEP_UNIT_OPTIONS,
  buildDateCodeSnippets,
  computeAllDateFormats,
  computeDateTelemetry,
  floorDiv,
  formatAllDateFormatsJson,
  getNowNs,
  getSubsecondNs,
  msToWallClock,
  nsToMs,
  parseInputDate,
  startOfUtcDayNs,
  toUtcIsoNs,
  wallClockToMs
} from '@renderer/features/datetime/date-math'
import { DurationCalculatorPanel } from '@renderer/features/datetime/components/DurationCalculatorPanel'
import { TimezonePlannerPanel } from '@renderer/features/datetime/components/TimezonePlannerPanel'
import type {
  DateFormatTab,
  DateInputMode,
  DateInputZone,
  DateTimeWorkspaceTab
} from '@renderer/features/datetime/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

const TOOL_DESCRIPTION =
  'Convert timestamps across 22 standard, epoch, and system formats, calculate durations, and compare global timezones.'

const MAX_VALID_NS = BigInt(MAX_JS_DATE_MS) * NS_PER_MS

const INPUT_MODE_OPTIONS: ReadonlyArray<{ value: DateInputMode; label: string }> = [
  { value: 'auto', label: 'Auto-Detect' },
  { value: 'unix-s', label: 'Unix Seconds (s)' },
  { value: 'unix-ms', label: 'Unix Milliseconds (ms)' },
  { value: 'unix-us', label: 'Unix Microseconds (µs)' },
  { value: 'unix-ns', label: 'Unix Nanoseconds (ns)' },
  { value: 'excel', label: 'Excel Serial Date' },
  { value: 'jdn', label: 'Julian Day Number (JDN)' }
]

const OTHER_IANA_ZONES = IANA_ZONES.filter((zone) => zone.id !== 'UTC')

interface DateTimeSearchParams {
  tab?: DateTimeWorkspaceTab
  group?: DateFormatTab
}

interface NativePickerDraft {
  forNs: bigint
  forZone: DateInputZone
  date: string
  time: string
}

function parseWorkspaceTab(raw: unknown): DateTimeWorkspaceTab | undefined {
  if (raw === 'converter' || raw === 'duration' || raw === 'timezone') {
    return raw
  }
  return undefined
}

function parseDateFormatTab(raw: unknown): DateFormatTab | undefined {
  if (
    raw === 'all' ||
    raw === 'standard' ||
    raw === 'epoch' ||
    raw === 'calendar' ||
    raw === 'code'
  ) {
    return raw
  }
  return undefined
}

function clampNsToJsBounds(ns: bigint): bigint {
  if (ns > MAX_VALID_NS) return MAX_VALID_NS
  if (ns < -MAX_VALID_NS) return -MAX_VALID_NS
  return ns
}

function normalizePickerTime(rawTime: string): string | null {
  const trimmed = rawTime.trim()
  if (trimmed === '') return '00:00:00'
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed
  return null
}

function getZoneDisplayName(zone: DateInputZone): string {
  if (zone === 'local') return 'Local'
  if (zone === 'UTC') return 'UTC'
  return IANA_ZONES.find((item) => item.id === zone)?.city ?? zone
}

export const Route = createFileRoute('/tools/date-time')({
  staticData: {
    nav: {
      label: 'Date & Time',
      icon: Clock,
      category: 'data',
      order: 8,
      description: TOOL_DESCRIPTION
    }
  },
  validateSearch: (search: Record<string, unknown>): DateTimeSearchParams => ({
    tab: parseWorkspaceTab(search.tab),
    group: parseDateFormatTab(search.group)
  }),
  component: DateTimeRoute
})

function DateTimeRoute(): React.JSX.Element {
  const { tab: initialTab, group: initialGroup } = Route.useSearch()

  const [workspaceTab, setWorkspaceTab] = useState<DateTimeWorkspaceTab>(initialTab ?? 'converter')
  const [currentNs, setCurrentNs] = useState<bigint>(() => clampNsToJsBounds(getNowNs()))
  const [inputText, setInputText] = useState<string>(() => toUtcIsoNs(currentNs))
  const [inputMode, setInputMode] = useState<DateInputMode>('auto')
  const [inputZone, setInputZone] = useState<DateInputZone>('local')
  const [stepUnitNsStr, setStepUnitNsStr] = useState<string>('1000000000')
  const [isLive, setIsLive] = useState<boolean>(false)
  const [hasInputError, setHasInputError] = useState<boolean>(false)
  const [subsecDraft, setSubsecDraft] = useState<string | null>(null)
  const [nativePickerDraft, setNativePickerDraft] = useState<NativePickerDraft | null>(null)

  const [formatSearch, setFormatSearch] = useState<string>('')
  const [activeFormatTab, setActiveFormatTab] = useState<DateFormatTab>(initialGroup ?? 'all')
  const [pinnedFormatIds, setPinnedFormatIds] = useState<string[]>(() => [
    ...DEFAULT_PINNED_FORMAT_IDS
  ])
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!isLive) return undefined
    const timerId = window.setInterval(() => {
      const nextNs = clampNsToJsBounds(getNowNs())
      setCurrentNs(nextNs)
      setInputText(toUtcIsoNs(nextNs))
      setHasInputError(false)
      setSubsecDraft(null)
      setNativePickerDraft(null)
    }, 100)
    return (): void => {
      window.clearInterval(timerId)
    }
  }, [isLive])

  const allFormats = useMemo(() => computeAllDateFormats(currentNs), [currentNs])
  const codeSnippets = useMemo(() => buildDateCodeSnippets(currentNs), [currentNs])
  const telemetry = useMemo(() => computeDateTelemetry(currentNs), [currentNs])
  const activeWallClock = useMemo(
    () => msToWallClock(nsToMs(currentNs), inputZone),
    [currentNs, inputZone]
  )

  const pinnedSet = useMemo(() => new Set(pinnedFormatIds), [pinnedFormatIds])

  const visibleFormats = useMemo(() => {
    const query = formatSearch.trim().toLowerCase()
    return allFormats
      .filter((format) => activeFormatTab === 'all' || format.group === activeFormatTab)
      .filter(
        (format) =>
          !query ||
          format.label.toLowerCase().includes(query) ||
          format.tag.toLowerCase().includes(query) ||
          format.value.toLowerCase().includes(query)
      )
      .sort((a, b) => {
        const aPinned = pinnedSet.has(a.id) ? 0 : 1
        const bPinned = pinnedSet.has(b.id) ? 0 : 1
        return aPinned - bPinned
      })
  }, [allFormats, activeFormatTab, formatSearch, pinnedSet])

  const activePickerDraft =
    nativePickerDraft &&
    nativePickerDraft.forNs === currentNs &&
    nativePickerDraft.forZone === inputZone
      ? nativePickerDraft
      : null
  const pickerDateValue = activePickerDraft ? activePickerDraft.date : activeWallClock.date
  const pickerTimeValue = activePickerDraft ? activePickerDraft.time : activeWallClock.time
  const subsecondDisplay = subsecDraft ?? String(getSubsecondNs(currentNs)).padStart(9, '0')
  const zoneDisplayName = getZoneDisplayName(inputZone)

  const markCopied = (key: string, durationMs = 1000): void => {
    setCopiedKey(key)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current))
      copyTimerRef.current = null
    }, durationMs)
  }

  const handleCopyText = async (text: string, key: string, durationMs = 1000): Promise<void> => {
    if (!text) return
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        markCopied(key, durationMs)
      }
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const applyTimestampNs = (
    nextNs: bigint,
    options?: { keepInputText?: boolean; keepSubsecDraft?: boolean; keepPickerDraft?: boolean }
  ): void => {
    const safeNs = clampNsToJsBounds(nextNs)
    setCurrentNs(safeNs)
    setHasInputError(false)
    if (!options?.keepInputText) {
      setInputText(toUtcIsoNs(safeNs))
    }
    if (!options?.keepSubsecDraft) {
      setSubsecDraft(null)
    }
    if (!options?.keepPickerDraft) {
      setNativePickerDraft(null)
    }
  }

  const handleSetNow = (): void => {
    setIsLive(false)
    applyTimestampNs(getNowNs())
  }

  const handleToggleLive = (): void => {
    if (isLive) {
      setIsLive(false)
      return
    }
    applyTimestampNs(getNowNs())
    setIsLive(true)
  }

  const handleStep = (direction: 1 | -1): void => {
    setIsLive(false)
    const stepNs = BigInt(stepUnitNsStr || '1000000000')
    applyTimestampNs(currentNs + (direction > 0 ? stepNs : -stepNs))
  }

  const handleQuickShift = (deltaNs: bigint): void => {
    setIsLive(false)
    applyTimestampNs(currentNs + deltaNs)
  }

  const handleStartOfUtcDay = (): void => {
    setIsLive(false)
    applyTimestampNs(startOfUtcDayNs(currentNs))
  }

  const handleInputTextChange = (raw: string): void => {
    setIsLive(false)
    setInputText(raw)
    const parsed = parseInputDate(raw, inputMode)
    if (parsed !== null) {
      applyTimestampNs(parsed, { keepInputText: true })
    } else {
      setHasInputError(true)
    }
  }

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      handleStep(1)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      handleStep(-1)
    }
  }

  const handleInputModeChange = (nextMode: DateInputMode): void => {
    setInputMode(nextMode)
    const parsed = parseInputDate(inputText, nextMode)
    if (parsed !== null) {
      applyTimestampNs(parsed, { keepInputText: true })
    } else {
      setHasInputError(true)
    }
  }

  const handleInputZoneChange = (nextZone: DateInputZone): void => {
    setInputZone(nextZone)
    setNativePickerDraft(null)
  }

  const handleNativePickerChange = (nextDate: string, nextTime: string): void => {
    setIsLive(false)
    const normalizedTime = normalizePickerTime(nextTime)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || normalizedTime === null) {
      setNativePickerDraft({
        forNs: currentNs,
        forZone: inputZone,
        date: nextDate,
        time: nextTime
      })
      return
    }
    const ms = wallClockToMs(nextDate, normalizedTime, inputZone)
    if (!Number.isFinite(ms)) {
      setNativePickerDraft({
        forNs: currentNs,
        forZone: inputZone,
        date: nextDate,
        time: nextTime
      })
      return
    }
    const subNs = getSubsecondNs(currentNs)
    const safeNs = clampNsToJsBounds(BigInt(Math.trunc(ms)) * NS_PER_MS + subNs)
    setNativePickerDraft({
      forNs: safeNs,
      forZone: inputZone,
      date: nextDate,
      time: nextTime
    })
    applyTimestampNs(safeNs, { keepPickerDraft: true })
  }

  const handleSubsecChange = (raw: string): void => {
    setIsLive(false)
    const digits = raw.replace(/\D/g, '').slice(0, 9)
    setSubsecDraft(digits)
    const subNs = BigInt((digits || '0').padEnd(9, '0'))
    const sec = floorDiv(currentNs, NS_PER_SEC)
    applyTimestampNs(sec * NS_PER_SEC + subNs, { keepSubsecDraft: true })
  }

  const handleSubsecKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIsLive(false)
      applyTimestampNs(currentNs + 1n)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIsLive(false)
      applyTimestampNs(currentNs - 1n)
    }
  }

  const handleTogglePin = (formatId: string): void => {
    setPinnedFormatIds((prev) =>
      prev.includes(formatId) ? prev.filter((id) => id !== formatId) : [...prev, formatId]
    )
  }

  const handleWorkspaceTabChange = (nextValue: string): void => {
    const parsed = parseWorkspaceTab(nextValue)
    if (parsed) {
      setWorkspaceTab(parsed)
    }
  }

  const handleFormatTabChange = (nextValue: string): void => {
    const parsed = parseDateFormatTab(nextValue)
    if (parsed) {
      setActiveFormatTab(parsed)
    }
  }

  const handleExternalTimestampNs = (nextNs: bigint): void => {
    setIsLive(false)
    applyTimestampNs(nextNs)
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight">Date &amp; Time</h2>
            <Badge variant="secondary">22 Formats</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{TOOL_DESCRIPTION}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" onClick={handleSetNow}>
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>Now</span>
          </Button>
          <Button
            type="button"
            onClick={() =>
              void handleCopyText(formatAllDateFormatsJson(allFormats), 'copy-all', 1200)
            }
          >
            {copiedKey === 'copy-all' ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Copied JSON</span>
              </>
            ) : (
              <>
                <Braces className="h-4 w-4" aria-hidden="true" />
                <span>Copy All JSON</span>
              </>
            )}
          </Button>
        </div>
      </header>

      <Tabs value={workspaceTab} onValueChange={handleWorkspaceTabChange} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <TabsList aria-label="Date and time workspace views">
            <TabsTrigger value="converter">
              <CalendarClock
                className={cn('h-3.5 w-3.5', workspaceTab === 'converter' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Format Converter</span>
            </TabsTrigger>
            <TabsTrigger value="duration">
              <Timer
                className={cn('h-3.5 w-3.5', workspaceTab === 'duration' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Duration Calculator</span>
            </TabsTrigger>
            <TabsTrigger value="timezone">
              <Globe
                className={cn('h-3.5 w-3.5', workspaceTab === 'timezone' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Timezone Planner</span>
            </TabsTrigger>
          </TabsList>
          <span className="text-xs font-medium text-muted-foreground">
            Active timestamp syncs across all tabs
          </span>
        </div>

        <TabsContent value="converter" keepMounted className="space-y-4">
          <Card aria-label="Date and timestamp input">
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">Timestamp Input</span>
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    10⁻⁹ s (ns)
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <Label htmlFor="dt-input-zone" className="text-xs text-muted-foreground">
                      Zone:
                    </Label>
                    <NativeSelect
                      id="dt-input-zone"
                      aria-label="Input timezone"
                      value={inputZone}
                      onChange={(event) => handleInputZoneChange(event.target.value)}
                      className="w-48 text-xs"
                    >
                      <NativeSelectOption value="local">Local (System)</NativeSelectOption>
                      <NativeSelectOption value="UTC">UTC</NativeSelectOption>
                      {OTHER_IANA_ZONES.map((zone) => (
                        <NativeSelectOption key={zone.id} value={zone.id}>
                          {zone.city} ({zone.id})
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>

                  <div
                    className="flex items-center gap-1.5"
                    role="group"
                    aria-label="Increment or decrement timestamp"
                  >
                    <Label htmlFor="dt-step-unit" className="text-xs text-muted-foreground">
                      Step:
                    </Label>
                    <NativeSelect
                      id="dt-step-unit"
                      aria-label="Step unit"
                      value={stepUnitNsStr}
                      onChange={(event) => setStepUnitNsStr(event.target.value)}
                      className="w-24 font-mono text-xs"
                    >
                      {STEP_UNIT_OPTIONS.map((option) => (
                        <NativeSelectOption key={option.value} value={option.value}>
                          {option.label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <div className="inline-flex h-8 items-center overflow-hidden rounded-lg border border-input bg-background dark:bg-input/30">
                      <button
                        type="button"
                        title="Increment timestamp (Arrow Up)"
                        aria-label="Increment timestamp"
                        onClick={() => handleStep(1)}
                        className="inline-flex h-full w-8 items-center justify-center border-r border-input text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Decrement timestamp (Arrow Down)"
                        aria-label="Decrement timestamp"
                        onClick={() => handleStep(-1)}
                        className="inline-flex h-full w-8 items-center justify-center text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={isLive}
                    onClick={handleToggleLive}
                    className={cn(
                      'gap-1.5 text-xs',
                      isLive &&
                        'border-primary bg-primary/10 text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-2 w-2 rounded-full',
                        isLive
                          ? 'animate-pulse bg-primary dark:bg-sidebar-primary'
                          : 'bg-muted-foreground'
                      )}
                    />
                    <span>Live</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSetNow}
                    className="text-xs"
                  >
                    <Clock
                      className="h-3.5 w-3.5 text-primary dark:text-sidebar-primary"
                      aria-hidden="true"
                    />
                    <span>Current Time</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
                <div className="space-y-1.5 md:col-span-4">
                  <Label htmlFor="dt-input-text" className="text-xs">
                    Date String or Timestamp
                  </Label>
                  <Input
                    id="dt-input-text"
                    type="text"
                    value={inputText}
                    onChange={(event) => handleInputTextChange(event.target.value)}
                    onKeyDown={handleInputKeyDown}
                    aria-invalid={hasInputError}
                    placeholder="ISO 8601, Unix (s/ms/µs/ns), RFC 2822..."
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="dt-input-format" className="text-xs">
                    Input Format
                  </Label>
                  <NativeSelect
                    id="dt-input-format"
                    value={inputMode}
                    onChange={(event) => handleInputModeChange(event.target.value as DateInputMode)}
                    className="w-full text-xs"
                  >
                    {INPUT_MODE_OPTIONS.map((option) => (
                      <NativeSelectOption key={option.value} value={option.value}>
                        {option.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>

                <div className="space-y-1.5 md:col-span-4">
                  <Label htmlFor="dt-native-date" className="text-xs">
                    Date &amp; Time Picker ({zoneDisplayName})
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      id="dt-native-date"
                      type="date"
                      value={pickerDateValue}
                      onChange={(event) =>
                        handleNativePickerChange(event.target.value, pickerTimeValue)
                      }
                      onBlur={() => setNativePickerDraft(null)}
                      className="flex-1 font-mono text-xs"
                    />
                    <Input
                      id="dt-native-time"
                      type="time"
                      step="1"
                      aria-label={`Time picker (${zoneDisplayName})`}
                      value={pickerTimeValue}
                      onChange={(event) =>
                        handleNativePickerChange(pickerDateValue, event.target.value)
                      }
                      onBlur={() => setNativePickerDraft(null)}
                      className="w-32 shrink-0 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="dt-subsec-ns" className="text-xs">
                    Sub-second (ns)
                  </Label>
                  <div className="relative flex items-center">
                    <Input
                      id="dt-subsec-ns"
                      type="text"
                      inputMode="numeric"
                      maxLength={9}
                      title="Nanoseconds (000000000 to 999999999)"
                      value={subsecondDisplay}
                      onChange={(event) => handleSubsecChange(event.target.value)}
                      onBlur={() => setSubsecDraft(null)}
                      onKeyDown={handleSubsecKeyDown}
                      className="pr-8 font-mono text-xs tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-2.5 font-mono text-[11px] text-muted-foreground">
                      ns
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-muted-foreground">
                    Quick Shift:
                  </span>
                  {QUICK_SHIFT_OPTIONS.map((option) => (
                    <Button
                      key={option.label}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => handleQuickShift(option.deltaNs)}
                      className="font-mono"
                    >
                      {option.label}
                    </Button>
                  ))}
                  <Button type="button" variant="outline" size="xs" onClick={handleStartOfUtcDay}>
                    00:00 UTC
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={hasInputError ? 'destructive' : 'outline'}
                    className={cn(
                      !hasInputError &&
                        'border-primary/20 bg-primary/10 text-primary dark:border-sidebar-primary/30 dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                    )}
                  >
                    {hasInputError ? 'Invalid Format' : 'Valid Date'}
                  </Badge>
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    {telemetry.relativeLabel}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {telemetry.metaSummary}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <section className="space-y-3" aria-label="Converted date and time formats">
            <Tabs
              value={activeFormatTab}
              onValueChange={handleFormatTabChange}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-base font-medium">Converted Formats</h3>
                  <div className="relative flex items-center">
                    <Search
                      className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      type="text"
                      value={formatSearch}
                      onChange={(event) => setFormatSearch(event.target.value)}
                      placeholder="Filter formats..."
                      aria-label="Filter converted formats"
                      className="w-48 pl-8 text-xs"
                    />
                  </div>
                </div>

                <TabsList aria-label="Date format categories">
                  {DATE_FORMAT_TABS.map((tab) => (
                    <TabsTrigger key={tab.id} value={tab.id}>
                      {tab.id === 'code' ? (
                        <>
                          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tab.label}</span>
                        </>
                      ) : (
                        tab.label
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {activeFormatTab === 'code' ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {codeSnippets.map((snippet) => {
                    const isCopied = copiedKey === `snippet-${snippet.id}`
                    return (
                      <Card key={snippet.id} size="sm" className="justify-between">
                        <CardContent className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-sm font-medium text-card-foreground">
                                {snippet.lang}
                              </span>
                              <Badge variant="secondary">{snippet.tag}</Badge>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              aria-label={`Copy ${snippet.lang} snippet`}
                              onClick={() =>
                                void handleCopyText(snippet.code, `snippet-${snippet.id}`)
                              }
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </Button>
                          </div>
                          <pre className="overflow-x-auto rounded-md bg-muted px-2.5 py-2 font-mono text-xs text-foreground select-all">
                            <code>{snippet.code}</code>
                          </pre>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              ) : visibleFormats.length === 0 ? (
                <Card size="sm">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No formats match &quot;{formatSearch}&quot;.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {visibleFormats.map((format) => {
                    const isPinned = pinnedSet.has(format.id)
                    const isCopied = copiedKey === `format-${format.id}`
                    return (
                      <Card
                        key={format.id}
                        size="sm"
                        className={cn(
                          'justify-between',
                          isPinned &&
                            'border-primary/40 ring-primary/40 dark:border-sidebar-primary/50 dark:ring-sidebar-primary/50'
                        )}
                      >
                        <CardContent className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-sm font-medium text-card-foreground">
                                {format.label}
                              </span>
                              <Badge variant="secondary">{format.tag}</Badge>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-xs"
                                aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${format.label}`}
                                aria-pressed={isPinned}
                                title={isPinned ? 'Unpin format' : 'Pin format to top'}
                                onClick={() => handleTogglePin(format.id)}
                                className={cn(
                                  isPinned
                                    ? 'border-primary/40 text-primary dark:border-sidebar-primary/50 dark:text-sidebar-primary'
                                    : 'text-muted-foreground'
                                )}
                              >
                                <Pin className="h-3 w-3" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                aria-label={`Copy ${format.label}`}
                                onClick={() =>
                                  void handleCopyText(format.value, `format-${format.id}`)
                                }
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                          <code
                            className="block w-full truncate rounded-md bg-muted px-2 py-1 font-mono text-xs text-foreground select-all tabular-nums"
                            title={format.value}
                          >
                            {format.value}
                          </code>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              )}
            </Tabs>
          </section>
        </TabsContent>

        <TabsContent value="duration" keepMounted className="space-y-4">
          <DurationCalculatorPanel
            activeNs={currentNs}
            onApplyTimestampNs={handleExternalTimestampNs}
          />
        </TabsContent>

        <TabsContent value="timezone" keepMounted className="space-y-4">
          <TimezonePlannerPanel
            activeNs={currentNs}
            onChangeTimestampNs={handleExternalTimestampNs}
            onSetNow={handleSetNow}
          />
        </TabsContent>
      </Tabs>
    </section>
  )
}
