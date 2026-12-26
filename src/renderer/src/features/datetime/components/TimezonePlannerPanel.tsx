import { useMemo, useState } from 'react'
import { CalendarCheck, CalendarX, Clock, Moon, Plus, Sun, X } from 'lucide-react'
import {
  DEFAULT_SELECTED_ZONES,
  IANA_ZONES,
  NS_PER_MS,
  NS_PER_SEC,
  computeTimezonePlanner,
  floorMod,
  msToWallClock,
  nsToMs,
  shiftToUtcHourNs,
  wallClockToMs
} from '@renderer/features/datetime/date-math'
import type { TimezoneClockFormat, WallClockParts } from '@renderer/features/datetime/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

export interface TimezonePlannerPanelProps {
  activeNs: bigint
  onChangeTimestampNs: (nextNs: bigint) => void
  onSetNow: () => void
}

interface UtcInputDraft {
  forNs: bigint
  date: string
  time: string
}

const MAX_SAFE_DATE_MS = 8_640_000_000_000_000

function normalizeTimeValue(timeStr: string): string {
  const trimmed = timeStr.trim()
  if (!trimmed) return '00:00:00'
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed
}

function formatUtcHourPill(utcHour: number): string {
  return `${String(utcHour).padStart(2, '0')}:00 UTC`
}

export function TimezonePlannerPanel({
  activeNs,
  onChangeTimestampNs,
  onSetNow
}: TimezonePlannerPanelProps): React.JSX.Element {
  const [selectedZones, setSelectedZones] = useState<string[]>(() => [...DEFAULT_SELECTED_ZONES])
  const [zoneToAdd, setZoneToAdd] = useState<string>(
    () =>
      IANA_ZONES.find((zone) => !DEFAULT_SELECTED_ZONES.includes(zone.id))?.id ??
      IANA_ZONES[0]?.id ??
      'UTC'
  )
  const [clockFormat, setClockFormat] = useState<TimezoneClockFormat>('24h')
  const [utcDraft, setUtcDraft] = useState<UtcInputDraft | null>(null)

  const activeMs = nsToMs(activeNs)
  const utcParts = useMemo<WallClockParts>(() => {
    if (!Number.isFinite(activeMs) || Math.abs(activeMs) > MAX_SAFE_DATE_MS) {
      return { date: '', time: '00:00:00' }
    }
    return msToWallClock(activeMs, 'UTC')
  }, [activeMs])

  const activeDraft = utcDraft?.forNs === activeNs ? utcDraft : null
  const refDateValue = activeDraft ? activeDraft.date : utcParts.date
  const refTimeValue = activeDraft ? activeDraft.time : utcParts.time

  const plannerSnapshot = useMemo(
    () => computeTimezonePlanner(activeNs, selectedZones, clockFormat),
    [activeNs, selectedZones, clockFormat]
  )

  const handleRefDateTimeChange = (nextDate: string, nextTime: string): void => {
    setUtcDraft({ forNs: activeNs, date: nextDate, time: nextTime })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return
    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(nextTime.trim())) return
    const nextMs = wallClockToMs(nextDate, normalizeTimeValue(nextTime), 'UTC')
    if (!Number.isFinite(nextMs) || Math.abs(nextMs) > MAX_SAFE_DATE_MS) return
    const nextNs = BigInt(Math.trunc(nextMs)) * NS_PER_MS + floorMod(activeNs, NS_PER_SEC)
    onChangeTimestampNs(nextNs)
  }

  const handleSetNowClick = (): void => {
    setUtcDraft(null)
    onSetNow()
  }

  const handleAddZone = (): void => {
    if (!zoneToAdd || selectedZones.includes(zoneToAdd)) return
    setSelectedZones((prev) => [...prev, zoneToAdd])
  }

  const handleRemoveZone = (zoneId: string): void => {
    setSelectedZones((prev) => prev.filter((id) => id !== zoneId))
  }

  const handleClockFormatChange = (nextValue: string): void => {
    if (nextValue === '24h' || nextValue === '12h') {
      setClockFormat(nextValue)
    }
  }

  const handleShiftUtcHour = (utcHour: number): void => {
    setUtcDraft(null)
    onChangeTimestampNs(shiftToUtcHourNs(activeNs, utcHour))
  }

  return (
    <div className="space-y-4">
      <Card aria-label="Timezone comparison controls">
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="tz-ref-date" className="text-xs text-muted-foreground">
                  Reference Date (UTC)
                </Label>
                <Input
                  id="tz-ref-date"
                  type="date"
                  value={refDateValue}
                  onChange={(event) => handleRefDateTimeChange(event.target.value, refTimeValue)}
                  onBlur={() => setUtcDraft(null)}
                  className="w-38 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="tz-ref-time" className="text-xs text-muted-foreground">
                  Reference Time (UTC)
                </Label>
                <Input
                  id="tz-ref-time"
                  type="time"
                  step="1"
                  value={refTimeValue}
                  onChange={(event) => handleRefDateTimeChange(refDateValue, event.target.value)}
                  onBlur={() => setUtcDraft(null)}
                  className="w-34 font-mono text-xs"
                />
              </div>

              <Button type="button" variant="outline" onClick={handleSetNowClick}>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Now</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="tz-add-select" className="text-xs text-muted-foreground">
                  Add City / Timezone
                </Label>
                <NativeSelect
                  id="tz-add-select"
                  value={zoneToAdd}
                  onChange={(event) => setZoneToAdd(event.target.value)}
                  className="w-60"
                >
                  {IANA_ZONES.map((zone) => (
                    <NativeSelectOption key={zone.id} value={zone.id}>
                      {zone.city} ({zone.id})
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>

              <Button
                type="button"
                disabled={!zoneToAdd || selectedZones.includes(zoneToAdd)}
                onClick={handleAddZone}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Zone</span>
              </Button>

              <Tabs value={clockFormat} onValueChange={handleClockFormatChange}>
                <TabsList aria-label="Clock format">
                  <TabsTrigger value="24h" className="px-2.5 text-xs">
                    24h
                  </TabsTrigger>
                  <TabsTrigger value="12h" className="px-2.5 text-xs">
                    12h
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">
              Click any hour cell in the 24-hour strip to shift the meeting time across all cities.
              Business hours (09:00–17:00) are highlighted.
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {selectedZones.length} {selectedZones.length === 1 ? 'Timezone' : 'Timezones'}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card size="sm" aria-label="Shared working hours overlap">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          {plannerSnapshot.overlapUtcHours.length > 0 ? (
            <>
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="text-xs font-medium text-foreground">
                  Shared Business Hours (09:00–17:00):
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {plannerSnapshot.overlapUtcHours.length}h overlap
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {plannerSnapshot.overlapUtcHours.map((utcHour) => {
                  const isActive = utcHour === plannerSnapshot.activeUtcHour
                  return (
                    <Button
                      key={utcHour}
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      size="xs"
                      aria-pressed={isActive}
                      onClick={() => handleShiftUtcHour(utcHour)}
                      className="font-mono tabular-nums"
                    >
                      {formatUtcHourPill(utcHour)}
                    </Button>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <CalendarX className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="text-xs font-medium text-muted-foreground">
                  No common 09:00–17:00 overlap across all {selectedZones.length} timezones
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                Remove a zone or shift hours manually
              </span>
            </>
          )}
        </CardContent>
      </Card>

      <section className="space-y-2" aria-label="Timezone comparison timeline">
        {plannerSnapshot.rows.length === 0 ? (
          <Card size="sm">
            <CardContent className="py-4 text-center text-xs text-muted-foreground">
              No timezones selected. Choose a city above and click Add Zone.
            </CardContent>
          </Card>
        ) : (
          plannerSnapshot.rows.map((row) => (
            <Card key={row.meta.id} size="sm">
              <CardContent className="space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted">
                      {row.isDaytime ? (
                        <Sun className="h-4 w-4 text-primary" aria-hidden="true" />
                      ) : (
                        <Moon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {row.meta.city}
                        </span>
                        <Badge variant="secondary" className="font-mono text-[11px]">
                          {row.offsetLabel}
                        </Badge>
                      </div>
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {row.meta.id}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <span className="block font-mono text-base font-medium text-foreground tabular-nums">
                        {row.timeFormatted}
                      </span>
                      <span className="block text-xs text-muted-foreground">{row.dateLabel}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Remove ${row.meta.city}`}
                      onClick={() => handleRemoveZone(row.meta.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center gap-1 overflow-x-auto">
                  {row.cells.map((cell) => (
                    <button
                      key={cell.utcHour}
                      type="button"
                      aria-pressed={cell.isSelected}
                      title={`${row.meta.city}: ${cell.label} (${cell.dateLabel})`}
                      onClick={() => handleShiftUtcHour(cell.utcHour)}
                      className={cn(
                        'flex h-8 min-w-7 flex-1 items-center justify-center rounded-sm font-mono text-[11px] tabular-nums transition-colors duration-150 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50',
                        cell.isSelected
                          ? 'bg-primary font-semibold text-primary-foreground'
                          : cell.isBusinessHour
                            ? 'bg-primary/10 text-foreground hover:bg-primary/20'
                            : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                      )}
                    >
                      {cell.label}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  )
}
