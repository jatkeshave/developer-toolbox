export type DateTimeWorkspaceTab = 'converter' | 'duration' | 'timezone'
export type DateFormatGroup = 'standard' | 'epoch' | 'calendar'
export type DateFormatTab = 'all' | DateFormatGroup | 'code'
export type DateInputMode = 'auto' | 'unix-s' | 'unix-ms' | 'unix-us' | 'unix-ns' | 'excel' | 'jdn'
export type DateInputZone = 'local' | 'UTC' | string
export type DurationOperation = 'add' | 'sub'
export type TimezoneClockFormat = '24h' | '12h'

export interface ConvertedDateFormat {
  id: string
  label: string
  tag: string
  group: DateFormatGroup
  value: string
}

export interface DateCodeSnippet {
  id: 'js' | 'python' | 'go' | 'rust' | 'sql'
  lang: string
  tag: string
  code: string
}

export interface IanaTimezoneMeta {
  id: string
  city: string
  region: string
}

export interface WallClockParts {
  date: string
  time: string
}

export interface DateTelemetry {
  relativeLabel: string
  isoWeek: { year: number; week: number; day: number }
  dayOfYear: number
  daysInYear: number
  isLeapYear: boolean
  metaSummary: string
}

export interface DurationStatItem {
  label: string
  value: string
}

export interface DurationBetweenResult {
  breakdownText: string
  swapped: boolean
  diffMs: number
  stats: DurationStatItem[]
}

export interface DurationOffsetUnits {
  years: number
  months: number
  weeks: number
  days: number
  hours: number
  minutes: number
  seconds: number
}

export interface DurationOffsetResult {
  resultMs: number
  humanLabel: string
  isoString: string
  unixSeconds: number
}

export interface TimezoneHourCell {
  utcHour: number
  localHour24: number
  label: string
  dateLabel: string
  isSelected: boolean
  isBusinessHour: boolean
}

export interface TimezoneRowSnapshot {
  meta: IanaTimezoneMeta
  offsetLabel: string
  timeFormatted: string
  dateLabel: string
  isDaytime: boolean
  cells: TimezoneHourCell[]
}

export interface TimezonePlannerSnapshot {
  activeUtcHour: number
  overlapUtcHours: number[]
  rows: TimezoneRowSnapshot[]
}
