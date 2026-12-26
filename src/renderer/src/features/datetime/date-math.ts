import type {
  ConvertedDateFormat,
  DateCodeSnippet,
  DateFormatTab,
  DateInputMode,
  DateInputZone,
  DateTelemetry,
  DurationBetweenResult,
  DurationOffsetResult,
  DurationOffsetUnits,
  DurationOperation,
  IanaTimezoneMeta,
  TimezoneClockFormat,
  TimezoneHourCell,
  TimezonePlannerSnapshot,
  TimezoneRowSnapshot,
  WallClockParts
} from './types'

export const NS_PER_SEC = 1_000_000_000n
export const NS_PER_MS = 1_000_000n
export const NS_PER_US = 1_000n
export const MAX_JS_DATE_MS = 8_640_000_000_000_000

const MAX_JS_DATE_MS_BIG = BigInt(MAX_JS_DATE_MS)
const NS_PER_HOUR = 3_600n * NS_PER_SEC
const NS_PER_DAY = 86_400n * NS_PER_SEC
const MS_PER_DAY = 86_400_000

const FILETIME_EPOCH_OFFSET_NS = 11_644_473_600_000_000_000n
const DOTNET_EPOCH_OFFSET_NS = 62_135_596_800_000_000_000n
const COCOA_EPOCH_OFFSET_NS = 978_307_200_000_000_000n
const GPS_EPOCH_SEC = 315_964_800n
const GPS_LEAP_SECONDS = 18n

export const DEFAULT_PINNED_FORMAT_IDS = ['iso8601', 'unix-ms', 'unix-ns'] as const

export const STEP_UNIT_OPTIONS: ReadonlyArray<{ value: string; label: string; ns: bigint }> = [
  { value: '1', label: '1 ns', ns: 1n },
  { value: '1000', label: '1 µs', ns: 1_000n },
  { value: '1000000', label: '1 ms', ns: 1_000_000n },
  { value: '1000000000', label: '1 sec', ns: 1_000_000_000n },
  { value: '60000000000', label: '1 min', ns: 60_000_000_000n },
  { value: '3600000000000', label: '1 hour', ns: 3_600_000_000_000n },
  { value: '86400000000000', label: '1 day', ns: 86_400_000_000_000n }
]

export const QUICK_SHIFT_OPTIONS: ReadonlyArray<{
  label: string
  seconds: number
  deltaNs: bigint
}> = [
  { label: '-1d', seconds: -86400, deltaNs: -86400n * NS_PER_SEC },
  { label: '-1h', seconds: -3600, deltaNs: -3600n * NS_PER_SEC },
  { label: '+1h', seconds: 3600, deltaNs: 3600n * NS_PER_SEC },
  { label: '+1d', seconds: 86400, deltaNs: 86400n * NS_PER_SEC },
  { label: '+7d', seconds: 604800, deltaNs: 604800n * NS_PER_SEC }
]

export const DATE_FORMAT_TABS: ReadonlyArray<{ id: DateFormatTab; label: string }> = [
  { id: 'all', label: 'All (22)' },
  { id: 'standard', label: 'Standards & ISO' },
  { id: 'epoch', label: 'Epoch & Ticks' },
  { id: 'calendar', label: 'Calendar & System' },
  { id: 'code', label: 'Code Snippets' }
]

export const IANA_ZONES: readonly IanaTimezoneMeta[] = [
  { id: 'America/Los_Angeles', city: 'San Francisco / LA', region: 'US Pacific' },
  { id: 'America/Denver', city: 'Denver', region: 'US Mountain' },
  { id: 'America/Chicago', city: 'Chicago', region: 'US Central' },
  { id: 'America/New_York', city: 'New York', region: 'US Eastern' },
  { id: 'America/Sao_Paulo', city: 'São Paulo', region: 'Brazil' },
  { id: 'UTC', city: 'UTC / GMT', region: 'Coordinated Universal' },
  { id: 'Europe/London', city: 'London', region: 'United Kingdom' },
  { id: 'Europe/Paris', city: 'Paris / Berlin', region: 'Central Europe' },
  { id: 'Europe/Athens', city: 'Athens / Cairo', region: 'Eastern Europe' },
  { id: 'Asia/Dubai', city: 'Dubai', region: 'Gulf Standard' },
  { id: 'Asia/Kolkata', city: 'Bengaluru / Mumbai', region: 'India Standard' },
  { id: 'Asia/Bangkok', city: 'Bangkok / Jakarta', region: 'Indochina' },
  { id: 'Asia/Singapore', city: 'Singapore / Beijing', region: 'Asia Pacific' },
  { id: 'Asia/Tokyo', city: 'Tokyo / Seoul', region: 'Japan / Korea' },
  { id: 'Australia/Sydney', city: 'Sydney', region: 'Australia Eastern' },
  { id: 'Pacific/Auckland', city: 'Auckland', region: 'New Zealand' }
]

export const DEFAULT_SELECTED_ZONES: readonly string[] = [
  'America/Los_Angeles',
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Tokyo'
]

const RFC2822_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const RFC2822_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const

const RELATIVE_UNITS: ReadonlyArray<readonly [number, string]> = [
  [31_536_000, 'year'],
  [2_592_000, 'month'],
  [86_400, 'day'],
  [3_600, 'hour'],
  [60, 'minute'],
  [1, 'second']
]

const wallClockFormatterCache = new Map<string, Intl.DateTimeFormat>()
const zonePartsFormatterCache = new Map<string, Intl.DateTimeFormat>()
const zoneTimeFormatterCache = new Map<string, Intl.DateTimeFormat>()

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad9(n: bigint): string {
  return String(n).padStart(9, '0')
}

function formatYear(year: number): string {
  if (year < 0) {
    return `-${String(Math.abs(year)).padStart(6, '0')}`
  }
  if (year > 9999) {
    return `+${String(year).padStart(6, '0')}`
  }
  return String(year).padStart(4, '0')
}

function clampMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0
  if (ms > MAX_JS_DATE_MS) return MAX_JS_DATE_MS
  if (ms < -MAX_JS_DATE_MS) return -MAX_JS_DATE_MS
  return Math.trunc(ms)
}

function isWithinJsDateBounds(ns: bigint): boolean {
  const ms = floorDiv(ns, NS_PER_MS)
  return ms >= -MAX_JS_DATE_MS_BIG && ms <= MAX_JS_DATE_MS_BIG
}

function makeUtcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(Date.UTC(year, monthIndex, day))
  if (year >= 0 && year < 100) {
    date.setUTCFullYear(year)
  }
  return date
}

function normalizeTimeString(timeStr: string): string {
  const trimmed = timeStr.trim()
  if (!trimmed) return '00:00:00'
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed
}

function getWallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = wallClockFormatterCache.get(timeZone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    })
    wallClockFormatterCache.set(timeZone, fmt)
  }
  return fmt
}

function getZonePartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = zonePartsFormatterCache.get(timeZone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'shortOffset'
    })
    zonePartsFormatterCache.set(timeZone, fmt)
  }
  return fmt
}

function getZoneTimeFormatter(
  timeZone: string,
  clockFormat: TimezoneClockFormat
): Intl.DateTimeFormat {
  const key = `${timeZone}|${clockFormat}`
  let fmt = zoneTimeFormatterCache.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: clockFormat === '12h'
    })
    zoneTimeFormatterCache.set(key, fmt)
  }
  return fmt
}

function partsToRecord(parts: Intl.DateTimeFormatPart[]): Record<string, string> {
  const record: Record<string, string> = {}
  for (const part of parts) {
    record[part.type] = part.value
  }
  return record
}

/** Floor integer division for BigInt dividends and divisors. */
export function floorDiv(a: bigint, b: bigint): bigint {
  if (b === 0n) {
    throw new RangeError('Division by zero')
  }
  let q = a / b
  if (a % b !== 0n && a < 0n !== b < 0n) {
    q -= 1n
  }
  return q
}

/** Floor modulo for BigInt returning a remainder with the sign of `b`. */
export function floorMod(a: bigint, b: bigint): bigint {
  if (b === 0n) {
    throw new RangeError('Division by zero')
  }
  return ((a % b) + b) % b
}

/** Returns the current system timestamp in nanoseconds using high-resolution timing when available. */
export function getNowNs(): bigint {
  if (typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number') {
    const totalMs = performance.timeOrigin + performance.now()
    const wholeMs = Math.trunc(totalMs)
    const fracNs = Math.round((totalMs - wholeMs) * 1_000_000)
    return BigInt(wholeMs) * NS_PER_MS + BigInt(fracNs)
  }
  return BigInt(Date.now()) * NS_PER_MS
}

/** Converts a nanosecond timestamp to floored integer milliseconds. */
export function nsToMs(ns: bigint): number {
  return Number(floorDiv(ns, NS_PER_MS))
}

/** Returns the non-negative sub-second nanosecond component (`0n..999_999_999n`). */
export function getSubsecondNs(ns: bigint): bigint {
  return floorMod(ns, NS_PER_SEC)
}

function getSafeWholeSecDate(ns: bigint): Date {
  const secBig = floorDiv(ns, NS_PER_SEC)
  return new Date(clampMs(Number(secBig * 1000n)))
}

function getIsoWeek(d: Date): { year: number; week: number; day: number } {
  const date = makeUtcDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = makeUtcDate(date.getUTCFullYear(), 0, 1)
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7)
  return { year: date.getUTCFullYear(), week: weekNo, day: dayNum }
}

function getDayOfYear(d: Date): number {
  const start = makeUtcDate(d.getUTCFullYear(), 0, 0).getTime()
  const current = makeUtcDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime()
  return Math.floor((current - start) / MS_PER_DAY)
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function formatRelative(ms: number, referenceNowMs: number): string {
  const diffSec = Math.round((ms - referenceNowMs) / 1000)
  const abs = Math.abs(diffSec)
  if (abs < 5) return 'just now'
  const future = diffSec > 0
  for (const [secs, label] of RELATIVE_UNITS) {
    if (abs >= secs) {
      const val = Math.floor(abs / secs)
      const plural = val === 1 ? label : `${label}s`
      return future ? `in ${val} ${plural}` : `${val} ${plural} ago`
    }
  }
  return 'just now'
}

/** Formats a nanosecond timestamp as a 9-digit fractional UTC ISO 8601 string. */
export function toUtcIsoNs(ns: bigint): string {
  const subNs = floorMod(ns, NS_PER_SEC)
  const d = getSafeWholeSecDate(ns)
  return `${formatYear(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.${pad9(subNs)}Z`
}

/** Formats a nanosecond timestamp as a 9-digit fractional local ISO 8601 string with UTC offset. */
export function toLocalIsoWithOffsetNs(ns: bigint): string {
  const subNs = floorMod(ns, NS_PER_SEC)
  const d = getSafeWholeSecDate(ns)
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const absOff = Math.abs(off)
  const oh = pad2(Math.floor(absOff / 60))
  const om = pad2(absOff % 60)
  return `${formatYear(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad9(subNs)}${sign}${oh}:${om}`
}

function toRfc2822(d: Date): string {
  const weekday = RFC2822_DAYS[d.getUTCDay()]
  const month = RFC2822_MONTHS[d.getUTCMonth()]
  return `${weekday}, ${pad2(d.getUTCDate())} ${month} ${formatYear(d.getUTCFullYear())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} +0000`
}

function formatCocoaSeconds(ns: bigint): string {
  const diffNs = ns - COCOA_EPOCH_OFFSET_NS
  const sign = diffNs < 0n ? '-' : ''
  const absNs = diffNs < 0n ? -diffNs : diffNs
  const absUs = (absNs + 500n) / 1_000n
  const wholeSec = absUs / 1_000_000n
  const fracUs = absUs % 1_000_000n
  if (absUs === 0n) return '0.000000 s'
  return `${sign}${wholeSec}.${String(fracUs).padStart(6, '0')} s`
}

/** Computes all 22 converted date/time formats for a nanosecond timestamp. */
export function computeAllDateFormats(ns: bigint): ConvertedDateFormat[] {
  const secBig = floorDiv(ns, NS_PER_SEC)
  const msBig = floorDiv(ns, NS_PER_MS)
  const usBig = floorDiv(ns, NS_PER_US)
  const secNum = Number(secBig)
  const ms = clampMs(Number(msBig))
  const d = getSafeWholeSecDate(ns)

  const winTicks = floorDiv(ns + FILETIME_EPOCH_OFFSET_NS, 100n)
  const dotnetTicks = floorDiv(ns + DOTNET_EPOCH_OFFSET_NS, 100n)
  const cocoaSec = formatCocoaSeconds(ns)
  const gpsSec = secBig - GPS_EPOCH_SEC + GPS_LEAP_SECONDS
  const jdn = ms / MS_PER_DAY + 2440587.5
  const mjd = ms / MS_PER_DAY + 40587
  const excel = ms / MS_PER_DAY + 25569

  const isoWeek = getIsoWeek(d)
  const doy = getDayOfYear(d)
  const daysInYear = isLeapYear(d.getUTCFullYear()) ? 366 : 365
  const hexTs = `0x${(secNum >>> 0).toString(16)}`
  const sql = `${formatYear(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  const cron = `${d.getUTCMinutes()} ${d.getUTCHours()} ${d.getUTCDate()} ${d.getUTCMonth() + 1} ${d.getUTCDay()}`
  const isoUtc = toUtcIsoNs(ns)

  return [
    { id: 'iso8601', label: 'ISO 8601 (UTC)', tag: 'ISO', group: 'standard', value: isoUtc },
    {
      id: 'iso8601-local',
      label: 'ISO 8601 (Local)',
      tag: 'Local',
      group: 'standard',
      value: toLocalIsoWithOffsetNs(ns)
    },
    {
      id: 'rfc3339',
      label: 'RFC 3339',
      tag: 'Web',
      group: 'standard',
      value: isoUtc.replace('.000000000Z', 'Z')
    },
    { id: 'rfc2822', label: 'RFC 2822', tag: 'Email', group: 'standard', value: toRfc2822(d) },
    {
      id: 'http-date',
      label: 'HTTP / IMF-fixdate',
      tag: 'HTTP',
      group: 'standard',
      value: d.toUTCString()
    },
    { id: 'sql', label: 'ISO 9075 / SQL', tag: 'SQL', group: 'standard', value: sql },
    {
      id: 'js-local',
      label: 'JavaScript Local',
      tag: 'JS',
      group: 'standard',
      value: d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })
    },
    {
      id: 'js-string',
      label: 'ECMAScript Date',
      tag: 'JS',
      group: 'standard',
      value: d.toString().replace(/\s*\(.*\)$/, '')
    },

    {
      id: 'unix-s',
      label: 'Unix Timestamp (s)',
      tag: 'Epoch',
      group: 'epoch',
      value: secBig.toString()
    },
    {
      id: 'unix-ms',
      label: 'Unix Timestamp (ms)',
      tag: 'Epoch',
      group: 'epoch',
      value: msBig.toString()
    },
    {
      id: 'unix-us',
      label: 'Unix Timestamp (µs)',
      tag: 'Epoch',
      group: 'epoch',
      value: usBig.toString()
    },
    {
      id: 'unix-ns',
      label: 'Unix Timestamp (ns)',
      tag: 'Epoch',
      group: 'epoch',
      value: ns.toString()
    },
    { id: 'hex-ts', label: 'Hex Timestamp', tag: '32-bit', group: 'epoch', value: hexTs },
    { id: 'cocoa', label: 'Apple Core Data', tag: 'macOS', group: 'epoch', value: cocoaSec },
    { id: 'gps', label: 'GPS Time', tag: 'GNSS', group: 'epoch', value: gpsSec.toString() },
    {
      id: 'filetime',
      label: 'Windows FileTime',
      tag: 'Win32',
      group: 'epoch',
      value: winTicks.toString()
    },
    {
      id: 'dotnet',
      label: '.NET DateTime Ticks',
      tag: '.NET',
      group: 'epoch',
      value: dotnetTicks.toString()
    },

    {
      id: 'jdn',
      label: 'Julian Day (JDN)',
      tag: 'Astro',
      group: 'calendar',
      value: jdn.toFixed(6)
    },
    {
      id: 'mjd',
      label: 'Modified Julian (MJD)',
      tag: 'Astro',
      group: 'calendar',
      value: mjd.toFixed(6)
    },
    {
      id: 'excel',
      label: 'Excel Serial Date',
      tag: 'Sheet',
      group: 'calendar',
      value: excel.toFixed(6)
    },
    {
      id: 'iso-week',
      label: 'ISO Week Date',
      tag: 'Calendar',
      group: 'calendar',
      value: `${formatYear(isoWeek.year)}-W${pad2(isoWeek.week)}-${isoWeek.day}`
    },
    {
      id: 'doy-cron',
      label: 'Day of Year & Cron',
      tag: 'System',
      group: 'calendar',
      value: `Day ${doy}/${daysInYear} · ${cron}`
    }
  ]
}

function formatSignedDecimalSeconds(ns: bigint): string {
  const neg = ns < 0n
  const absNs = neg ? -ns : ns
  const sec = absNs / NS_PER_SEC
  const frac = absNs % NS_PER_SEC
  const sign = neg && absNs !== 0n ? '-' : ''
  return `${sign}${sec}.${pad9(frac)}`
}

/** Builds all 5 live-interpolated language code snippets for a nanosecond timestamp. */
export function buildDateCodeSnippets(ns: bigint): DateCodeSnippet[] {
  const secBig = floorDiv(ns, NS_PER_SEC)
  const msBig = floorDiv(ns, NS_PER_MS)
  const iso = toUtcIsoNs(ns)
  const sqlSeconds = formatSignedDecimalSeconds(ns)

  return [
    {
      id: 'js',
      lang: 'JavaScript / Node.js',
      tag: 'JS',
      code: `const date = new Date("${iso}");\nconst unixMs = ${msBig}n;\nconst unixNs = ${ns}n;`
    },
    {
      id: 'python',
      lang: 'Python (datetime)',
      tag: 'Python',
      code: `from datetime import datetime, timezone\ndt = datetime.fromtimestamp(${secBig}, tz=timezone.utc)\n# ns: ${ns}`
    },
    {
      id: 'go',
      lang: 'Go (time)',
      tag: 'Go',
      code: `t := time.Unix(0, ${ns})\nfmt.Println(t.UTC().Format(time.RFC3339Nano))`
    },
    {
      id: 'rust',
      lang: 'Rust (std / chrono)',
      tag: 'Rust',
      code: `let nanos: i128 = ${ns};\nlet dt = DateTime::from_timestamp_nanos(nanos as i64);`
    },
    {
      id: 'sql',
      lang: 'PostgreSQL / SQL',
      tag: 'SQL',
      code: `SELECT to_timestamp(${sqlSeconds}) AT TIME ZONE 'UTC';`
    }
  ]
}

/** Formats converted date formats into a pretty-printed `{ [id]: value }` JSON string. */
export function formatAllDateFormatsJson(formats: readonly ConvertedDateFormat[]): string {
  const payload: Record<string, string> = {}
  for (const format of formats) {
    payload[format.id] = format.value
  }
  return JSON.stringify(payload, null, 2)
}

function parseDecimalToScaledBigInt(str: string, scaleDigits: number): bigint | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(str)
  if (!match) return null
  const neg = match[1] === '-'
  const intPart = BigInt(match[2])
  const fracRaw = (match[3] || '').slice(0, scaleDigits).padEnd(scaleDigits, '0')
  const fracPart = fracRaw ? BigInt(fracRaw) : 0n
  const scale = 10n ** BigInt(scaleDigits)
  const total = intPart * scale + fracPart
  return neg ? -total : total
}

function parseAutoNumeric(s: string): bigint | null {
  if (s.includes('.')) {
    const intLen = s.replace(/^-/, '').split('.')[0].length
    if (intLen >= 16) return parseDecimalToScaledBigInt(s, 3)
    if (intLen >= 13) return parseDecimalToScaledBigInt(s, 6)
    return parseDecimalToScaledBigInt(s, 9)
  }
  const digits = s.replace(/^-/, '').length
  const big = BigInt(s)
  if (digits >= 18) return big
  if (digits >= 15) return big * NS_PER_US
  if (digits >= 12) return big * NS_PER_MS
  return big * NS_PER_SEC
}

function parseIsoWithFraction(s: string): bigint | null {
  const isoFracMatch =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s)
  if (!isoFracMatch) return null
  const offsetRaw = isoFracMatch[4] ?? ''
  const offsetNorm = /^[+-]\d{4}$/.test(offsetRaw)
    ? `${offsetRaw.slice(0, 3)}:${offsetRaw.slice(3)}`
    : offsetRaw
  const baseStr = `${isoFracMatch[1]}T${isoFracMatch[2]}${offsetNorm}`
  const baseMs = Date.parse(baseStr)
  if (!Number.isFinite(baseMs)) return null
  const fracStr = (isoFracMatch[3] || '').slice(0, 9).padEnd(9, '0')
  return BigInt(Math.trunc(baseMs)) * NS_PER_MS + BigInt(fracStr || '0')
}

/** Parses an input string under the given mode into a nanosecond timestamp, or `null` if invalid or out of JS Date range. */
export function parseInputDate(
  raw: string,
  mode: DateInputMode,
  nowNs: () => bigint = getNowNs
): bigint | null {
  const s = raw.trim()
  if (!s) return null
  if (s.toLowerCase() === 'now') {
    const current = nowNs()
    return isWithinJsDateBounds(current) ? current : null
  }

  let result: bigint | null = null

  if (mode === 'unix-s') {
    result = parseDecimalToScaledBigInt(s, 9)
  } else if (mode === 'unix-ms') {
    result = parseDecimalToScaledBigInt(s, 6)
  } else if (mode === 'unix-us') {
    result = parseDecimalToScaledBigInt(s, 3)
  } else if (mode === 'unix-ns') {
    result = /^-?\d+$/.test(s) ? BigInt(s) : null
  } else if (mode === 'excel') {
    const n = Number(s)
    if (!Number.isFinite(n)) return null
    const ms = Math.round((n - 25569) * MS_PER_DAY)
    if (!Number.isFinite(ms) || Math.abs(ms) > MAX_JS_DATE_MS) return null
    result = BigInt(ms) * NS_PER_MS
  } else if (mode === 'jdn') {
    const n = Number(s)
    if (!Number.isFinite(n)) return null
    const ms = Math.round((n - 2440587.5) * MS_PER_DAY)
    if (!Number.isFinite(ms) || Math.abs(ms) > MAX_JS_DATE_MS) return null
    result = BigInt(ms) * NS_PER_MS
  } else if (/^-?\d+(\.\d+)?$/.test(s)) {
    result = parseAutoNumeric(s)
  } else {
    const isoParsed = parseIsoWithFraction(s)
    if (isoParsed !== null) {
      result = isoParsed
    } else {
      const parsed = Date.parse(s)
      if (Number.isFinite(parsed)) {
        result = BigInt(Math.trunc(parsed)) * NS_PER_MS
      }
    }
  }

  if (result === null || !isWithinJsDateBounds(result)) {
    return null
  }
  return result
}

/** Computes relative time, ISO week, day of year, and leap-year telemetry for a timestamp. */
export function computeDateTelemetry(ns: bigint, referenceNowMs = Date.now()): DateTelemetry {
  const ms = clampMs(nsToMs(ns))
  const d = getSafeWholeSecDate(ns)
  const isoWeek = getIsoWeek(d)
  const dayOfYear = getDayOfYear(d)
  const leap = isLeapYear(d.getUTCFullYear())
  const daysInYear = leap ? 366 : 365
  const relativeLabel = formatRelative(ms, referenceNowMs)
  const metaSummary = `Week ${isoWeek.week} · Day ${dayOfYear}${leap ? ' · Leap Year' : ''}`

  return {
    relativeLabel,
    isoWeek,
    dayOfYear,
    daysInYear,
    isLeapYear: leap,
    metaSummary
  }
}

function getZonedAsUtcMs(ms: number, fmt: Intl.DateTimeFormat): number {
  const parts = partsToRecord(fmt.formatToParts(new Date(ms)))
  const h = parts.hour === '24' ? '00' : parts.hour
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(h),
    Number(parts.minute),
    Number(parts.second)
  )
}

/** Converts wall-clock date/time parts in `zone` to UTC epoch milliseconds using 2-pass DST refinement. */
export function wallClockToMs(dateStr: string, timeStr: string, zone: DateInputZone): number {
  if (!dateStr) return NaN
  const t = normalizeTimeString(timeStr)
  if (zone === 'local') {
    return new Date(`${dateStr}T${t}`).getTime()
  }
  if (zone === 'UTC') {
    return Date.parse(`${dateStr}T${t}Z`)
  }
  const naiveUtc = Date.parse(`${dateStr}T${t}Z`)
  if (!Number.isFinite(naiveUtc) || Math.abs(naiveUtc) > MAX_JS_DATE_MS) {
    return NaN
  }

  let fmt: Intl.DateTimeFormat
  try {
    fmt = getWallClockFormatter(zone)
  } catch {
    return NaN
  }

  const pass1Offset = getZonedAsUtcMs(naiveUtc, fmt) - naiveUtc
  const guess1 = naiveUtc - pass1Offset
  if (!Number.isFinite(guess1) || Math.abs(guess1) > MAX_JS_DATE_MS) {
    return NaN
  }
  const pass2Offset = getZonedAsUtcMs(guess1, fmt) - guess1
  const resolved = naiveUtc - pass2Offset
  return Math.abs(resolved) <= MAX_JS_DATE_MS ? resolved : NaN
}

/** Converts UTC epoch milliseconds to wall-clock `YYYY-MM-DD` and `HH:mm:ss` parts in `zone`. */
export function msToWallClock(ms: number, zone: DateInputZone): WallClockParts {
  const d = new Date(clampMs(ms))
  if (zone === 'local') {
    return {
      date: `${formatYear(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
    }
  }
  if (zone === 'UTC') {
    return {
      date: `${formatYear(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
      time: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
    }
  }

  const parts = partsToRecord(getWallClockFormatter(zone).formatToParts(d))
  const h = parts.hour === '24' ? '00' : parts.hour
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${h}:${parts.minute}:${parts.second}`
  }
}

/** Resets a nanosecond timestamp to `00:00:00.000000000Z` of its UTC day. */
export function startOfUtcDayNs(ns: bigint): bigint {
  return floorDiv(ns, NS_PER_DAY) * NS_PER_DAY
}

/** Shifts a nanosecond timestamp to `utcHour` while preserving minutes, seconds, and sub-second nanoseconds. */
export function shiftToUtcHourNs(ns: bigint, utcHour: number): bigint {
  const clampedHour = Math.max(0, Math.min(23, Math.trunc(utcHour)))
  const dayStart = startOfUtcDayNs(ns)
  const withinHour = floorMod(ns, NS_PER_HOUR)
  return dayStart + BigInt(clampedHour) * NS_PER_HOUR + withinHour
}

function countWeekdaysInRange(
  start: Date,
  totalDays: number
): { bizDays: number; weekendDays: number } {
  let bizDays = 0
  let weekendDays = 0
  if (totalDays <= 20_000) {
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    for (let i = 0; i < totalDays; i++) {
      const dow = cur.getDay()
      if (dow === 0 || dow === 6) weekendDays++
      else bizDays++
      cur.setDate(cur.getDate() + 1)
    }
    return { bizDays, weekendDays }
  }

  const fullWeeks = Math.floor(totalDays / 7)
  const remDays = totalDays % 7
  bizDays = fullWeeks * 5
  weekendDays = fullWeeks * 2
  const startDow = start.getDay()
  for (let i = 0; i < remDays; i++) {
    const dow = (startDow + i) % 7
    if (dow === 0 || dow === 6) weekendDays++
    else bizDays++
  }
  return { bizDays, weekendDays }
}

/** Computes exact calendar breakdown and elapsed/business-day stats between two wall-clock timestamps. */
export function computeDurationBetween(
  start: WallClockParts,
  end: WallClockParts,
  includeEndDay: boolean
): DurationBetweenResult | null {
  if (!start.date || !end.date) return null
  const startDate = new Date(`${start.date}T${normalizeTimeString(start.time)}`)
  let endDate = new Date(`${end.date}T${normalizeTimeString(end.time)}`)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return null
  }

  if (includeEndDay) {
    endDate = new Date(endDate.getTime() + MS_PER_DAY)
  }

  const swapped = endDate.getTime() < startDate.getTime()
  const a = swapped ? endDate : startDate
  const b = swapped ? startDate : endDate
  const diffMs = b.getTime() - a.getTime()

  let years = b.getFullYear() - a.getFullYear()
  let months = b.getMonth() - a.getMonth()
  let days = b.getDate() - a.getDate()
  let hours = b.getHours() - a.getHours()
  let minutes = b.getMinutes() - a.getMinutes()
  let seconds = b.getSeconds() - a.getSeconds()

  if (seconds < 0) {
    seconds += 60
    minutes--
  }
  if (minutes < 0) {
    minutes += 60
    hours--
  }
  if (hours < 0) {
    hours += 24
    days--
  }
  let yearCursor = b.getFullYear()
  let monthCursor = b.getMonth()
  while (days < 0) {
    const prevMonthDays = new Date(yearCursor, monthCursor, 0).getDate()
    days += prevMonthDays
    months--
    monthCursor--
    if (monthCursor < 0) {
      monthCursor = 11
      yearCursor--
    }
  }
  if (months < 0) {
    months += 12
    years--
  }

  const parts: string[] = []
  if (years) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`)
  if (months) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`)
  if (days) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`)
  parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`)
  parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`)
  parts.push(`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`)

  const totalDays = Math.floor(diffMs / MS_PER_DAY)
  const { bizDays, weekendDays } = countWeekdaysInRange(a, totalDays)

  return {
    breakdownText: `${swapped ? '− ' : ''}${parts.join(', ')}`,
    swapped,
    diffMs,
    stats: [
      { label: 'Total Days', value: (diffMs / MS_PER_DAY).toFixed(2) },
      { label: 'Total Hours', value: Math.floor(diffMs / 3_600_000).toLocaleString('en-US') },
      { label: 'Total Minutes', value: Math.floor(diffMs / 60_000).toLocaleString('en-US') },
      { label: 'Total Seconds', value: Math.floor(diffMs / 1_000).toLocaleString('en-US') },
      { label: 'Business Days', value: `${bizDays.toLocaleString('en-US')} weekdays` },
      { label: 'Weekend Days', value: `${weekendDays.toLocaleString('en-US')} weekend` }
    ]
  }
}

function sanitizeUnit(value: number): number {
  return Number.isFinite(value) ? Math.trunc(value) : 0
}

/** Offsets a wall-clock base timestamp by calendar and time units in add or subtract mode. */
export function computeDurationOffset(
  base: WallClockParts,
  units: DurationOffsetUnits,
  operation: DurationOperation
): DurationOffsetResult | null {
  if (!base.date) return null
  const d = new Date(`${base.date}T${normalizeTimeString(base.time)}`)
  if (Number.isNaN(d.getTime())) return null

  const sign = operation === 'add' ? 1 : -1
  d.setFullYear(d.getFullYear() + sanitizeUnit(units.years) * sign)
  d.setMonth(d.getMonth() + sanitizeUnit(units.months) * sign)
  d.setDate(d.getDate() + (sanitizeUnit(units.weeks) * 7 + sanitizeUnit(units.days)) * sign)
  d.setHours(
    d.getHours() + sanitizeUnit(units.hours) * sign,
    d.getMinutes() + sanitizeUnit(units.minutes) * sign,
    d.getSeconds() + sanitizeUnit(units.seconds) * sign
  )

  const resultMs = d.getTime()
  if (!Number.isFinite(resultMs) || Math.abs(resultMs) > MAX_JS_DATE_MS) {
    return null
  }

  return {
    resultMs,
    humanLabel: d.toLocaleString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit'
    }),
    isoString: d.toISOString(),
    unixSeconds: Math.floor(resultMs / 1000)
  }
}

function getZoneSnapshotParts(
  ms: number,
  timeZone: string,
  clockFormat: TimezoneClockFormat
): {
  hour24: number
  dateLabel: string
  offsetLabel: string
  timeFormatted: string
} {
  const d = new Date(clampMs(ms))
  const parts = partsToRecord(getZonePartsFormatter(timeZone).formatToParts(d))
  const hour24 = parseInt(parts.hour, 10) % 24
  return {
    hour24,
    dateLabel: `${parts.weekday}, ${parts.month} ${parts.day}`,
    offsetLabel: parts.timeZoneName || 'UTC',
    timeFormatted: getZoneTimeFormatter(timeZone, clockFormat).format(d)
  }
}

function formatHourCellLabel(hour24: number, clockFormat: TimezoneClockFormat): string {
  if (clockFormat === '24h') return pad2(hour24)
  if (hour24 === 0) return '12a'
  if (hour24 < 12) return `${hour24}a`
  if (hour24 === 12) return '12p'
  return `${hour24 - 12}p`
}

/** Computes a 24-hour comparison snapshot and shared 09:00-17:00 overlap across `selectedZones`. */
export function computeTimezonePlanner(
  ns: bigint,
  selectedZones: readonly string[],
  clockFormat: TimezoneClockFormat
): TimezonePlannerSnapshot {
  const ms = clampMs(nsToMs(ns))
  const dUtc = new Date(ms)
  const utcStartMs = makeUtcDate(
    dUtc.getUTCFullYear(),
    dUtc.getUTCMonth(),
    dUtc.getUTCDate()
  ).getTime()
  const activeUtcHour = dUtc.getUTCHours()

  const rows: TimezoneRowSnapshot[] = selectedZones.map((zoneId) => {
    const meta = IANA_ZONES.find((z) => z.id === zoneId) ?? {
      id: zoneId,
      city: zoneId,
      region: 'Custom'
    }
    const info = getZoneSnapshotParts(ms, zoneId, clockFormat)
    const isDaytime = info.hour24 >= 6 && info.hour24 < 18

    const cells: TimezoneHourCell[] = Array.from({ length: 24 }, (_, utcHour) => {
      const cellMs = utcStartMs + utcHour * 3_600_000
      const cellInfo = getZoneSnapshotParts(cellMs, zoneId, clockFormat)
      const localHour24 = cellInfo.hour24
      return {
        utcHour,
        localHour24,
        label: formatHourCellLabel(localHour24, clockFormat),
        dateLabel: cellInfo.dateLabel,
        isSelected: utcHour === activeUtcHour,
        isBusinessHour: localHour24 >= 9 && localHour24 <= 17
      }
    })

    return {
      meta,
      offsetLabel: info.offsetLabel,
      timeFormatted: info.timeFormatted,
      dateLabel: info.dateLabel,
      isDaytime,
      cells
    }
  })

  const overlapUtcHours: number[] = []
  if (rows.length > 0) {
    for (let utcHour = 0; utcHour < 24; utcHour++) {
      if (rows.every((row) => row.cells[utcHour].isBusinessHour)) {
        overlapUtcHours.push(utcHour)
      }
    }
  }

  return {
    activeUtcHour,
    overlapUtcHours,
    rows
  }
}
