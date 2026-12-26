import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DATE_FORMAT_TABS,
  DEFAULT_PINNED_FORMAT_IDS,
  DEFAULT_SELECTED_ZONES,
  IANA_ZONES,
  MAX_JS_DATE_MS,
  NS_PER_MS,
  NS_PER_SEC,
  NS_PER_US,
  QUICK_SHIFT_OPTIONS,
  STEP_UNIT_OPTIONS,
  buildDateCodeSnippets,
  computeAllDateFormats,
  computeDateTelemetry,
  computeDurationBetween,
  computeDurationOffset,
  computeTimezonePlanner,
  floorDiv,
  floorMod,
  formatAllDateFormatsJson,
  getNowNs,
  getSubsecondNs,
  msToWallClock,
  nsToMs,
  parseInputDate,
  shiftToUtcHourNs,
  startOfUtcDayNs,
  toLocalIsoWithOffsetNs,
  toUtcIsoNs,
  wallClockToMs
} from './date-math'

// 2026-12-12T22:08:39.123456789Z
const REF_SEC = BigInt(Date.UTC(2026, 11, 12, 22, 8, 39) / 1000)
const REF_NS = REF_SEC * NS_PER_SEC + 123_456_789n

// 2024-02-29T12:34:56.000000000Z (leap day)
const LEAP_NS = BigInt(Date.UTC(2024, 1, 29, 12, 34, 56)) * NS_PER_MS

// 1969-12-31T23:59:58.500000000Z (pre-1970 negative timestamp)
const PRE_EPOCH_NS = -1_500_000_000n

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('datetime constants and core bigint math', () => {
  it('exports expected constants, options, tabs, and all 16 IANA zones', () => {
    expect(NS_PER_SEC).toBe(1_000_000_000n)
    expect(NS_PER_MS).toBe(1_000_000n)
    expect(NS_PER_US).toBe(1_000n)
    expect(MAX_JS_DATE_MS).toBe(8_640_000_000_000_000)
    expect(DEFAULT_PINNED_FORMAT_IDS).toEqual(['iso8601', 'unix-ms', 'unix-ns'])
    expect(STEP_UNIT_OPTIONS.map((o) => o.label)).toEqual([
      '1 ns',
      '1 µs',
      '1 ms',
      '1 sec',
      '1 min',
      '1 hour',
      '1 day'
    ])
    expect(QUICK_SHIFT_OPTIONS.map((o) => o.label)).toEqual(['-1d', '-1h', '+1h', '+1d', '+7d'])
    expect(DATE_FORMAT_TABS.map((t) => t.id)).toEqual([
      'all',
      'standard',
      'epoch',
      'calendar',
      'code'
    ])
    expect(IANA_ZONES).toHaveLength(16)
    expect(DEFAULT_SELECTED_ZONES).toEqual([
      'America/Los_Angeles',
      'UTC',
      'America/New_York',
      'Europe/London',
      'Asia/Tokyo'
    ])
  })

  it('computes floorDiv and floorMod accurately for positive, zero, and negative values', () => {
    expect(floorDiv(5n, 2n)).toBe(2n)
    expect(floorDiv(-1_500_000_000n, NS_PER_SEC)).toBe(-2n)
    expect(floorDiv(-1n, NS_PER_SEC)).toBe(-1n)
    expect(floorDiv(-2_000_000_000n, NS_PER_SEC)).toBe(-2n)
    expect(floorDiv(1n, -3n)).toBe(-1n)

    expect(floorMod(-1_500_000_000n, NS_PER_SEC)).toBe(500_000_000n)
    expect(floorMod(-1n, NS_PER_SEC)).toBe(999_999_999n)
    expect(floorMod(0n, NS_PER_SEC)).toBe(0n)

    expect(() => floorDiv(1n, 0n)).toThrow(RangeError)
    expect(() => floorMod(1n, 0n)).toThrow(RangeError)
  })

  it('derives nsToMs, getSubsecondNs, and getNowNs with performance and Date.now fallback', () => {
    expect(nsToMs(REF_NS)).toBe(1_797_113_319_123)
    expect(nsToMs(PRE_EPOCH_NS)).toBe(-1500)
    expect(nsToMs(-1n)).toBe(-1)

    expect(getSubsecondNs(REF_NS)).toBe(123_456_789n)
    expect(getSubsecondNs(PRE_EPOCH_NS)).toBe(500_000_000n)
    expect(getSubsecondNs(0n)).toBe(0n)

    const nowPerf = getNowNs()
    expect(nowPerf).toBeGreaterThan(0n)

    vi.stubGlobal('performance', undefined)
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_123)
    expect(getNowNs()).toBe(1_700_000_000_123n * NS_PER_MS)
  })
})

describe('computeAllDateFormats, ISO formatters, snippets, and JSON export', () => {
  it('formats reference timestamp 2026-12-12T22:08:39.123456789Z across all 22 formats', () => {
    const formats = computeAllDateFormats(REF_NS)
    expect(formats).toHaveLength(22)
    expect(formats.map((f) => f.id)).toEqual([
      'iso8601',
      'iso8601-local',
      'rfc3339',
      'rfc2822',
      'http-date',
      'sql',
      'js-local',
      'js-string',
      'unix-s',
      'unix-ms',
      'unix-us',
      'unix-ns',
      'hex-ts',
      'cocoa',
      'gps',
      'filetime',
      'dotnet',
      'jdn',
      'mjd',
      'excel',
      'iso-week',
      'doy-cron'
    ])

    const byId = Object.fromEntries(formats.map((f) => [f.id, f]))
    expect(byId.iso8601.value).toBe('2026-12-12T22:08:39.123456789Z')
    expect(byId['iso8601-local'].value).toBe(toLocalIsoWithOffsetNs(REF_NS))
    expect(byId['iso8601-local'].value).toMatch(/\.123456789[+-]\d{2}:\d{2}$/)
    expect(byId.rfc3339.value).toBe('2026-12-12T22:08:39.123456789Z')
    expect(byId.rfc2822.value).toBe('Sat, 12 Dec 2026 22:08:39 +0000')
    expect(byId['http-date'].value).toBe('Sat, 12 Dec 2026 22:08:39 GMT')
    expect(byId.sql.value).toBe('2026-12-12 22:08:39')
    expect(byId['unix-s'].value).toBe('1797113319')
    expect(byId['unix-ms'].value).toBe('1797113319123')
    expect(byId['unix-us'].value).toBe('1797113319123456')
    expect(byId['unix-ns'].value).toBe('1797113319123456789')
    expect(byId['hex-ts'].value).toBe('0x6b1dc5e7')
    expect(byId.cocoa.value).toBe('818806119.123457 s')
    expect(byId.gps.value).toBe('1481148537')
    expect(byId.filetime.value).toBe('134415869191234567')
    expect(byId.dotnet.value).toBe('639327101191234567')
    expect(byId.jdn.value).toBe('2461387.422675')
    expect(byId.mjd.value).toBe('61386.922675')
    expect(byId.excel.value).toBe('46368.922675')
    expect(byId['iso-week'].value).toBe('2026-W50-6')
    expect(byId['doy-cron'].value).toBe('Day 346/365 · 8 22 12 12 6')
  })

  it('formats Unix epoch 0n, pre-1970 negative timestamps, and leap day 2024-02-29 accurately', () => {
    const epochFormats = Object.fromEntries(computeAllDateFormats(0n).map((f) => [f.id, f.value]))
    expect(epochFormats.iso8601).toBe('1970-01-01T00:00:00.000000000Z')
    expect(epochFormats.rfc3339).toBe('1970-01-01T00:00:00Z')
    expect(epochFormats.rfc2822).toBe('Thu, 01 Jan 1970 00:00:00 +0000')
    expect(epochFormats['http-date']).toBe('Thu, 01 Jan 1970 00:00:00 GMT')
    expect(epochFormats.sql).toBe('1970-01-01 00:00:00')
    expect(epochFormats['unix-s']).toBe('0')
    expect(epochFormats['unix-ns']).toBe('0')
    expect(epochFormats['hex-ts']).toBe('0x0')
    expect(epochFormats.cocoa).toBe('-978307200.000000 s')
    expect(epochFormats.gps).toBe('-315964782')
    expect(epochFormats.filetime).toBe('116444736000000000')
    expect(epochFormats.dotnet).toBe('621355968000000000')
    expect(epochFormats.jdn).toBe('2440587.500000')
    expect(epochFormats.mjd).toBe('40587.000000')
    expect(epochFormats.excel).toBe('25569.000000')
    expect(epochFormats['iso-week']).toBe('1970-W01-4')
    expect(epochFormats['doy-cron']).toBe('Day 1/365 · 0 0 1 1 4')

    const preFormats = Object.fromEntries(
      computeAllDateFormats(PRE_EPOCH_NS).map((f) => [f.id, f.value])
    )
    expect(preFormats.iso8601).toBe('1969-12-31T23:59:58.500000000Z')
    expect(preFormats.rfc3339).toBe('1969-12-31T23:59:58.500000000Z')
    expect(preFormats.sql).toBe('1969-12-31 23:59:58')
    expect(preFormats['unix-s']).toBe('-2')
    expect(preFormats['unix-ms']).toBe('-1500')
    expect(preFormats['unix-us']).toBe('-1500000')
    expect(preFormats['unix-ns']).toBe('-1500000000')
    expect(preFormats['hex-ts']).toBe('0xfffffffe')
    expect(preFormats.cocoa).toBe('-978307201.500000 s')
    expect(preFormats['iso-week']).toBe('1970-W01-3')

    const leapFormats = Object.fromEntries(
      computeAllDateFormats(LEAP_NS).map((f) => [f.id, f.value])
    )
    expect(leapFormats.rfc3339).toBe('2024-02-29T12:34:56Z')
    expect(leapFormats['iso-week']).toBe('2024-W09-4')
    expect(leapFormats['doy-cron']).toBe('Day 60/366 · 34 12 29 2 4')

    const cocoaEpochNs = 978_307_200n * NS_PER_SEC
    const cocoaEpochFormats = Object.fromEntries(
      computeAllDateFormats(cocoaEpochNs).map((f) => [f.id, f.value])
    )
    expect(cocoaEpochFormats.cocoa).toBe('0.000000 s')
  })

  it('builds all 5 live code snippets and pretty-prints 22-key JSON', () => {
    const snippets = buildDateCodeSnippets(REF_NS)
    expect(snippets).toHaveLength(5)
    expect(snippets.map((s) => s.id)).toEqual(['js', 'python', 'go', 'rust', 'sql'])
    expect(snippets[0].code).toContain('2026-12-12T22:08:39.123456789Z')
    expect(snippets[0].code).toContain('1797113319123456789n')
    expect(snippets[1].code).toContain('fromtimestamp(1797113319, tz=timezone.utc)')
    expect(snippets[2].code).toContain('time.Unix(0, 1797113319123456789)')
    expect(snippets[3].code).toContain('let nanos: i128 = 1797113319123456789;')
    expect(snippets[4].code).toContain('1797113319.123456789')

    const preSnippets = buildDateCodeSnippets(PRE_EPOCH_NS)
    expect(preSnippets[1].code).toContain('fromtimestamp(-2, tz=timezone.utc)')
    expect(preSnippets[4].code).toContain('to_timestamp(-1.500000000)')

    const formats = computeAllDateFormats(LEAP_NS)
    const json = formatAllDateFormatsJson(formats)
    const parsed = JSON.parse(json) as Record<string, string>
    expect(Object.keys(parsed)).toHaveLength(22)
    expect(parsed.iso8601).toBe('2024-02-29T12:34:56.000000000Z')
    expect(parsed['iso-week']).toBe('2024-W09-4')
  })

  it('handles extreme positive and negative years safely without throwing', () => {
    const maxValidNs = BigInt(MAX_JS_DATE_MS) * NS_PER_MS
    const minValidNs = -BigInt(MAX_JS_DATE_MS) * NS_PER_MS
    expect(toUtcIsoNs(maxValidNs)).toMatch(/^\+275760-09-13/)
    expect(toUtcIsoNs(minValidNs)).toMatch(/^-271821-04-20/)
    expect(() => computeAllDateFormats(maxValidNs + NS_PER_SEC * 10n)).not.toThrow()
    expect(() => computeAllDateFormats(minValidNs - NS_PER_SEC * 10n)).not.toThrow()
  })
})

describe('parseInputDate across all modes, boundaries, and overflow guards', () => {
  it('supports "now" and all 6 explicit input modes', () => {
    expect(parseInputDate('now', 'auto', () => REF_NS)).toBe(REF_NS)
    expect(parseInputDate('  NOW  ', 'unix-ns', () => 42n)).toBe(42n)

    expect(parseInputDate('1797113319.123456789', 'unix-s')).toBe(REF_NS)
    expect(parseInputDate('-1.5', 'unix-s')).toBe(PRE_EPOCH_NS)
    expect(parseInputDate('1797113319123.456789', 'unix-ms')).toBe(REF_NS)
    expect(parseInputDate('1797113319123456.789', 'unix-us')).toBe(REF_NS)
    expect(parseInputDate('1797113319123456789', 'unix-ns')).toBe(REF_NS)
    expect(parseInputDate('-1500000000', 'unix-ns')).toBe(PRE_EPOCH_NS)
    expect(parseInputDate('1797113319.5', 'unix-ns')).toBeNull()

    expect(parseInputDate('25569', 'excel')).toBe(0n)
    expect(parseInputDate('46368.922675', 'excel')).toBe(1_797_113_319_120_000_000n)
    expect(parseInputDate('2440587.5', 'jdn')).toBe(0n)
    expect(parseInputDate('2461387.422675', 'jdn')).toBe(1_797_113_319_120_000_000n)
  })

  it('auto-detects integer and decimal numeric epochs by digit length boundaries', () => {
    // 11 digits -> seconds
    expect(parseInputDate('99999999999', 'auto')).toBe(99_999_999_999n * NS_PER_SEC)
    // 12 digits -> ms
    expect(parseInputDate('100000000000', 'auto')).toBe(100_000_000_000n * NS_PER_MS)
    // 14 digits -> ms
    expect(parseInputDate('99999999999999', 'auto')).toBe(99_999_999_999_999n * NS_PER_MS)
    // 15 digits -> us
    expect(parseInputDate('100000000000000', 'auto')).toBe(100_000_000_000_000n * NS_PER_US)
    // 17 digits -> us
    expect(parseInputDate('99999999999999999', 'auto')).toBe(99_999_999_999_999_999n * NS_PER_US)
    // 18 digits -> ns
    expect(parseInputDate('100000000000000000', 'auto')).toBe(100_000_000_000_000_000n)
    // 19 digits -> ns
    expect(parseInputDate('1797113319123456789', 'auto')).toBe(REF_NS)
    // Negative 10 digits -> seconds
    expect(parseInputDate('-1500000000', 'auto')).toBe(-1_500_000_000n * NS_PER_SEC)

    // Decimal auto-detect by integer digit count
    expect(parseInputDate('1797113319.123456789', 'auto')).toBe(REF_NS) // 10 int digits -> s
    expect(parseInputDate('1797113319123.456789', 'auto')).toBe(REF_NS) // 13 int digits -> ms
    expect(parseInputDate('1797113319123456.789', 'auto')).toBe(REF_NS) // 16 int digits -> us
  })

  it('preserves up to 9 fractional digits in ISO/RFC3339 and supports Date.parse strings', () => {
    expect(parseInputDate('2026-12-12T22:08:39.123456789Z', 'auto')).toBe(REF_NS)
    expect(parseInputDate('2026-12-12 22:08:39.123456789Z', 'auto')).toBe(REF_NS)
    expect(parseInputDate('2026-12-13T03:38:39.123456789+05:30', 'auto')).toBe(REF_NS)
    expect(parseInputDate('2026-12-13T03:38:39.123456789+0530', 'auto')).toBe(REF_NS)
    expect(parseInputDate('2026-12-12T22:08:39.123456789999Z', 'auto')).toBe(REF_NS)
    expect(parseInputDate('1969-12-31T23:59:58.5Z', 'auto')).toBe(PRE_EPOCH_NS)
    expect(parseInputDate('Thu, 01 Jan 1970 00:00:00 GMT', 'auto')).toBe(0n)
    expect(parseInputDate('2024-02-29', 'auto')).toBe(BigInt(Date.UTC(2024, 1, 29)) * NS_PER_MS)
  })

  it('rejects empty, malformed, and out-of-range inputs exceeding ±MAX_JS_DATE_MS', () => {
    expect(parseInputDate('', 'auto')).toBeNull()
    expect(parseInputDate('   ', 'auto')).toBeNull()
    expect(parseInputDate('not-a-date', 'auto')).toBeNull()
    expect(parseInputDate('NaN', 'excel')).toBeNull()
    expect(parseInputDate('Infinity', 'jdn')).toBeNull()
    expect(parseInputDate('bad', 'unix-s')).toBeNull()
    expect(parseInputDate('1e5', 'unix-ms')).toBeNull()

    // Exact JS Date bounds pass
    expect(parseInputDate(String(MAX_JS_DATE_MS), 'unix-ms')).toBe(
      BigInt(MAX_JS_DATE_MS) * NS_PER_MS
    )
    expect(parseInputDate(String(-MAX_JS_DATE_MS), 'unix-ms')).toBe(
      -BigInt(MAX_JS_DATE_MS) * NS_PER_MS
    )

    // Exceeding ±MAX_JS_DATE_MS returns null
    expect(parseInputDate(String(MAX_JS_DATE_MS + 1), 'unix-ms')).toBeNull()
    expect(parseInputDate(String(-MAX_JS_DATE_MS - 1), 'unix-ms')).toBeNull()
    expect(parseInputDate('10000000000000000000000', 'auto')).toBeNull()
    expect(parseInputDate('8640000000001', 'unix-s')).toBeNull()
    expect(parseInputDate('1e20', 'excel')).toBeNull()
    expect(parseInputDate('1e305', 'excel')).toBeNull()
    expect(parseInputDate('1e20', 'jdn')).toBeNull()
    expect(parseInputDate('1e305', 'jdn')).toBeNull()
    expect(
      parseInputDate('now', 'auto', () => (BigInt(MAX_JS_DATE_MS) + 1n) * NS_PER_MS)
    ).toBeNull()
  })
})

describe('telemetry, DST wall-clock round-trips, and UTC day/hour shifts', () => {
  it('computes relative time, ISO week, day of year, and leap year metadata', () => {
    const refMs = nsToMs(REF_NS)
    expect(computeDateTelemetry(REF_NS, refMs).relativeLabel).toBe('just now')
    expect(computeDateTelemetry(REF_NS + 1_000n * NS_PER_SEC, refMs).relativeLabel).toBe(
      'in 16 minutes'
    )
    expect(computeDateTelemetry(REF_NS - 86_400n * NS_PER_SEC, refMs).relativeLabel).toBe(
      '1 day ago'
    )
    expect(computeDateTelemetry(REF_NS + 31_536_000n * 2n * NS_PER_SEC, refMs).relativeLabel).toBe(
      'in 2 years'
    )

    const refTel = computeDateTelemetry(REF_NS, refMs)
    expect(refTel.isoWeek).toEqual({ year: 2026, week: 50, day: 6 })
    expect(refTel.dayOfYear).toBe(346)
    expect(refTel.daysInYear).toBe(365)
    expect(refTel.isLeapYear).toBe(false)
    expect(refTel.metaSummary).toBe('Week 50 · Day 346')

    const leapTel = computeDateTelemetry(LEAP_NS, refMs)
    expect(leapTel.isoWeek).toEqual({ year: 2024, week: 9, day: 4 })
    expect(leapTel.dayOfYear).toBe(60)
    expect(leapTel.daysInYear).toBe(366)
    expect(leapTel.isLeapYear).toBe(true)
    expect(leapTel.metaSummary).toBe('Week 9 · Day 60 · Leap Year')
  })

  it('performs 2-pass DST-safe wall-clock round-trips in America/New_York and Europe/London', () => {
    // America/New_York spring forward (2026-03-08 02:00 EST -> 03:00 EDT = 07:00 UTC)
    const nySpringAfterMs = wallClockToMs('2026-03-08', '03:30:00', 'America/New_York')
    expect(nySpringAfterMs).toBe(Date.UTC(2026, 2, 8, 7, 30, 0))
    expect(msToWallClock(nySpringAfterMs, 'America/New_York')).toEqual({
      date: '2026-03-08',
      time: '03:30:00'
    })

    const nySpringBeforeMs = wallClockToMs('2026-03-08', '01:30:00', 'America/New_York')
    expect(nySpringBeforeMs).toBe(Date.UTC(2026, 2, 8, 6, 30, 0))
    expect(msToWallClock(nySpringBeforeMs, 'America/New_York')).toEqual({
      date: '2026-03-08',
      time: '01:30:00'
    })

    // America/New_York fall back (2026-11-01 02:00 EDT -> 01:00 EST = 06:00 UTC)
    const nyFallPostMs = wallClockToMs('2026-11-01', '02:30:00', 'America/New_York')
    expect(nyFallPostMs).toBe(Date.UTC(2026, 10, 1, 7, 30, 0))
    expect(msToWallClock(nyFallPostMs, 'America/New_York')).toEqual({
      date: '2026-11-01',
      time: '02:30:00'
    })

    // Europe/London spring forward (2026-03-29 01:00 UTC -> 02:00 BST) & fall back (2026-10-25 01:00 UTC)
    const lonSpringMs = wallClockToMs('2026-03-29', '02:30:00', 'Europe/London')
    expect(lonSpringMs).toBe(Date.UTC(2026, 2, 29, 1, 30, 0))
    expect(msToWallClock(lonSpringMs, 'Europe/London')).toEqual({
      date: '2026-03-29',
      time: '02:30:00'
    })

    const lonFallBeforeMs = wallClockToMs('2026-10-25', '00:30:00', 'Europe/London')
    expect(lonFallBeforeMs).toBe(Date.UTC(2026, 9, 24, 23, 30, 0))
    expect(msToWallClock(lonFallBeforeMs, 'Europe/London')).toEqual({
      date: '2026-10-25',
      time: '00:30:00'
    })

    // UTC and local round-trips + invalid guard
    const utcMs = wallClockToMs('2026-12-12', '22:08', 'UTC')
    expect(utcMs).toBe(Date.UTC(2026, 11, 12, 22, 8, 0))
    expect(msToWallClock(utcMs, 'UTC')).toEqual({ date: '2026-12-12', time: '22:08:00' })

    const localMs = wallClockToMs('2026-12-12', '14:08:39', 'local')
    expect(msToWallClock(localMs, 'local')).toEqual({ date: '2026-12-12', time: '14:08:39' })

    expect(wallClockToMs('', '00:00:00', 'UTC')).toBeNaN()
    expect(wallClockToMs('2026-12-12', '00:00:00', 'Invalid/Zone')).toBeNaN()
  })

  it('resets UTC day and shifts UTC hour while preserving minutes, seconds, and sub-second ns', () => {
    expect(toUtcIsoNs(startOfUtcDayNs(REF_NS))).toBe('2026-12-12T00:00:00.000000000Z')
    expect(toUtcIsoNs(startOfUtcDayNs(PRE_EPOCH_NS))).toBe('1969-12-31T00:00:00.000000000Z')

    const shifted = shiftToUtcHourNs(REF_NS, 9)
    expect(toUtcIsoNs(shifted)).toBe('2026-12-12T09:08:39.123456789Z')
    expect(getSubsecondNs(shifted)).toBe(123_456_789n)

    const shiftedPre = shiftToUtcHourNs(PRE_EPOCH_NS, 10)
    expect(toUtcIsoNs(shiftedPre)).toBe('1969-12-31T10:59:58.500000000Z')
  })
})

describe('duration calculator and timezone planner', () => {
  it('computes calendar breakdown, +1 day, inverted ranges, and >20,000-day O(1) fast path', () => {
    const res = computeDurationBetween(
      { date: '2026-01-01', time: '09:00:00' },
      { date: '2026-12-12', time: '14:08:39' },
      false
    )
    expect(res).not.toBeNull()
    expect(res?.swapped).toBe(false)
    expect(res?.breakdownText).toBe('11 months, 11 days, 5 hours, 8 minutes, 39 seconds')
    expect(res?.stats.map((s) => s.label)).toEqual([
      'Total Days',
      'Total Hours',
      'Total Minutes',
      'Total Seconds',
      'Business Days',
      'Weekend Days'
    ])

    // Include end day (+1 day)
    const inc = computeDurationBetween(
      { date: '2026-01-01', time: '09:00:00' },
      { date: '2026-01-01', time: '09:00:00' },
      true
    )
    expect(inc?.breakdownText).toBe('1 day, 0 hours, 0 minutes, 0 seconds')
    expect(inc?.stats[0].value).toBe('1.00')

    // Inverted range
    const inv = computeDurationBetween(
      { date: '2026-12-12', time: '14:08:39' },
      { date: '2026-01-01', time: '09:00:00' },
      false
    )
    expect(inv?.swapped).toBe(true)
    expect(inv?.breakdownText).toBe('− 11 months, 11 days, 5 hours, 8 minutes, 39 seconds')

    // Month/year borrowing across leap year Feb 2024
    const borrow = computeDurationBetween(
      { date: '2024-01-31', time: '00:00:00' },
      { date: '2024-03-01', time: '00:00:00' },
      false
    )
    expect(borrow?.breakdownText).toBe('30 days, 0 hours, 0 minutes, 0 seconds')

    // Year/month borrow (2023-02-01 23:59:59 -> 2024-01-01 00:00:00)
    const monthBorrow = computeDurationBetween(
      { date: '2023-02-01', time: '23:59:59' },
      { date: '2024-01-01', time: '00:00:00' },
      false
    )
    expect(monthBorrow?.breakdownText).toBe('10 months, 30 days, 0 hours, 0 minutes, 1 second')

    // >20,000-day O(1) fast path (1900-01-01 to 2026-12-12 = 46,366 days)
    const large = computeDurationBetween(
      { date: '1900-01-01', time: '00:00:00' },
      { date: '2026-12-12', time: '00:00:00' },
      false
    )
    expect(large).not.toBeNull()
    expect(large?.breakdownText).toBe(
      '126 years, 11 months, 11 days, 0 hours, 0 minutes, 0 seconds'
    )
    const biz = Number(large?.stats[4].value.replace(/\D/g, ''))
    const wknd = Number(large?.stats[5].value.replace(/\D/g, ''))
    const totalDays = Math.floor((large?.diffMs ?? 0) / 86_400_000)
    expect(totalDays).toBeGreaterThan(20_000)
    expect(biz + wknd).toBe(totalDays)

    expect(
      computeDurationBetween({ date: '', time: '' }, { date: '2026-01-01', time: '' }, false)
    ).toBeNull()
    expect(
      computeDurationBetween({ date: 'invalid', time: '' }, { date: '2026-01-01', time: '' }, false)
    ).toBeNull()
  })

  it('computes add and subtract duration offsets and validates bounds', () => {
    const added = computeDurationOffset(
      { date: '2026-12-12', time: '14:08:39' },
      { years: 0, months: 0, weeks: 2, days: 3, hours: 4, minutes: 0, seconds: 0 },
      'add'
    )
    expect(added).not.toBeNull()
    expect(added?.isoString).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(added?.unixSeconds).toBe(Math.floor((added?.resultMs ?? 0) / 1000))

    const subtracted = computeDurationOffset(
      { date: '2026-12-12', time: '14:08:39' },
      { years: 1, months: 2, weeks: 0, days: 3, hours: 4, minutes: 5, seconds: 6 },
      'sub'
    )
    expect(subtracted).not.toBeNull()
    expect((subtracted?.resultMs ?? 0) < (added?.resultMs ?? 0)).toBe(true)

    expect(
      computeDurationOffset(
        { date: '', time: '00:00:00' },
        { years: 0, months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0 },
        'add'
      )
    ).toBeNull()
    expect(
      computeDurationOffset(
        { date: '2026-12-12', time: '00:00:00' },
        { years: 500_000, months: 0, weeks: 0, days: 0, hours: 0, minutes: 0, seconds: 0 },
        'add'
      )
    ).toBeNull()
  })

  it('computes timezone planner 24h/12h rows, daytime state, and business-hours overlap', () => {
    const defaultPlan24 = computeTimezonePlanner(REF_NS, DEFAULT_SELECTED_ZONES, '24h')
    expect(defaultPlan24.activeUtcHour).toBe(22)
    expect(defaultPlan24.rows).toHaveLength(5)
    // San Francisco/LA vs Tokyo have zero shared 09:00-17:00 overlap
    expect(defaultPlan24.overlapUtcHours).toEqual([])
    expect(defaultPlan24.rows[1].meta.id).toBe('UTC')
    expect(defaultPlan24.rows[1].isDaytime).toBe(false) // 22:08 UTC is nighttime
    expect(defaultPlan24.rows[1].cells).toHaveLength(24)
    expect(defaultPlan24.rows[1].cells[22].isSelected).toBe(true)
    expect(defaultPlan24.rows[1].cells[9].label).toBe('09')
    expect(defaultPlan24.rows[1].cells[9].isBusinessHour).toBe(true)

    const overlapPlan12 = computeTimezonePlanner(
      shiftToUtcHourNs(REF_NS, 12),
      ['UTC', 'Europe/London', 'Europe/Paris', 'America/Phoenix'],
      '12h'
    )
    expect(overlapPlan12.activeUtcHour).toBe(12)
    expect(overlapPlan12.overlapUtcHours.length).toBeGreaterThan(0)
    expect(overlapPlan12.rows[0].isDaytime).toBe(true) // 12:08 UTC is daytime
    expect(overlapPlan12.rows[0].cells[0].label).toBe('12a')
    expect(overlapPlan12.rows[0].cells[12].label).toBe('12p')
    expect(overlapPlan12.rows[0].cells[15].label).toBe('3p')
    expect(overlapPlan12.rows[3].meta).toEqual({
      id: 'America/Phoenix',
      city: 'America/Phoenix',
      region: 'Custom'
    })

    const emptyPlan = computeTimezonePlanner(REF_NS, [], '24h')
    expect(emptyPlan.overlapUtcHours).toEqual([])
    expect(emptyPlan.rows).toEqual([])
  })
})
