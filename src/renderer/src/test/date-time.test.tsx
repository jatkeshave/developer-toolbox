import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './render-route'

const REF_ISO = '2026-12-12T22:08:39.123456789Z'

afterEach(() => {
  vi.useRealTimers()
})

describe('Date & Time screen', { timeout: 15_000 }, () => {
  it('renders Format Converter, converts ISO nanosecond and Unix epoch inputs, and handles invalid/out-of-range inputs', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/date-time')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Date & Time' })
    ).toBeInTheDocument()
    expect(screen.getByText('22 Formats')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Converted Formats' })).toBeInTheDocument()

    const liveBtn = screen.getByRole('button', { name: 'Live' })
    expect(liveBtn).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Valid Date')).toBeInTheDocument()

    const dateInput = screen.getByLabelText('Date String or Timestamp')
    await user.clear(dateInput)
    await user.type(dateInput, REF_ISO)

    expect(screen.getByText('Valid Date')).toBeInTheDocument()
    expect(dateInput).toHaveAttribute('aria-invalid', 'false')
    expect(screen.getByText('Week 50 · Day 346')).toBeInTheDocument()
    expect(screen.getByLabelText('Sub-second (ns)')).toHaveValue('123456789')

    const formatsRegion = screen.getByRole('region', { name: 'Converted date and time formats' })
    expect(within(formatsRegion).getAllByText(REF_ISO).length).toBeGreaterThanOrEqual(1)
    expect(within(formatsRegion).getByText('1797113319123456789')).toBeInTheDocument()
    expect(within(formatsRegion).getByText('134415869191234567')).toBeInTheDocument()

    // Switch input mode to Unix Seconds (s) and enter epoch timestamp
    const inputFormatSelect = screen.getByLabelText('Input Format')
    await user.selectOptions(inputFormatSelect, 'unix-s')
    await user.clear(dateInput)
    await user.type(dateInput, '1797113319')

    expect(screen.getByText('Valid Date')).toBeInTheDocument()
    expect(within(formatsRegion).getAllByText('2026-12-12T22:08:39.000000000Z')).toHaveLength(1)
    expect(within(formatsRegion).getByText('134415869190000000')).toBeInTheDocument()

    // Pre-1970 negative nanosecond timestamp in unix-ns mode
    await user.selectOptions(inputFormatSelect, 'unix-ns')
    await user.clear(dateInput)
    await user.type(dateInput, '-1500000000')
    expect(
      within(formatsRegion).getAllByText('1969-12-31T23:59:58.500000000Z').length
    ).toBeGreaterThanOrEqual(1)
    expect(screen.getByLabelText('Sub-second (ns)')).toHaveValue('500000000')

    // Switching to auto-detect re-interprets 10-digit epoch as seconds, then REF_ISO restores target
    await user.selectOptions(inputFormatSelect, 'auto')
    await user.clear(dateInput)
    await user.type(dateInput, REF_ISO)
    expect(within(formatsRegion).getAllByText(REF_ISO).length).toBeGreaterThanOrEqual(1)

    // Invalid string fallback preserves last valid readouts
    await user.clear(dateInput)
    await user.type(dateInput, 'not-a-valid-date')
    expect(screen.getByText('Invalid Format')).toBeInTheDocument()
    expect(dateInput).toHaveAttribute('aria-invalid', 'true')
    expect(within(formatsRegion).getAllByText(REF_ISO).length).toBeGreaterThanOrEqual(1)

    // Out-of-range numeric rejection without throwing
    await user.clear(dateInput)
    await user.type(dateInput, '10000000000000000000000')
    expect(screen.getByText('Invalid Format')).toBeInTheDocument()
    expect(dateInput).toHaveAttribute('aria-invalid', 'true')
  })

  it('supports quick shifts, stepping, sub-second editing, zone picker sub-ns preservation, Live ticker, and Copy All JSON', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/date-time')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Date & Time' })
    ).toBeInTheDocument()

    const dateInput = screen.getByLabelText('Date String or Timestamp')
    await user.clear(dateInput)
    await user.type(dateInput, REF_ISO)

    // Quick shifts
    await user.click(screen.getByRole('button', { name: '+1h' }))
    expect(dateInput).toHaveValue('2026-12-12T23:08:39.123456789Z')

    await user.click(screen.getByRole('button', { name: '-1d' }))
    expect(dateInput).toHaveValue('2026-12-11T23:08:39.123456789Z')

    await user.click(screen.getByRole('button', { name: '00:00 UTC' }))
    expect(dateInput).toHaveValue('2026-12-11T00:00:00.000000000Z')

    // Stepper unit + buttons and ArrowUp/ArrowDown
    await user.selectOptions(screen.getByLabelText('Step unit'), '60000000000')
    await user.click(screen.getByRole('button', { name: 'Increment timestamp' }))
    expect(dateInput).toHaveValue('2026-12-11T00:01:00.000000000Z')

    await user.click(screen.getByRole('button', { name: 'Decrement timestamp' }))
    expect(dateInput).toHaveValue('2026-12-11T00:00:00.000000000Z')

    dateInput.focus()
    await user.keyboard('{ArrowUp}')
    expect(dateInput).toHaveValue('2026-12-11T00:01:00.000000000Z')

    // Sub-second free typing while focused + zero-pad on blur + ±1 ns arrow stepping
    const subsecInput = screen.getByLabelText('Sub-second (ns)')
    await user.clear(subsecInput)
    await user.type(subsecInput, '123')
    expect(subsecInput).toHaveValue('123')
    expect(dateInput).toHaveValue('2026-12-11T00:01:00.123000000Z')

    await user.tab()
    expect(subsecInput).toHaveValue('123000000')

    subsecInput.focus()
    await user.keyboard('{ArrowUp}')
    expect(subsecInput).toHaveValue('123000001')
    expect(dateInput).toHaveValue('2026-12-11T00:01:00.123000001Z')

    await user.keyboard('{ArrowDown}')
    expect(subsecInput).toHaveValue('123000000')

    // Switch input zone to UTC and update native date picker while preserving sub-second ns
    await user.selectOptions(screen.getByLabelText('Input timezone'), 'UTC')
    const nativeDatePicker = screen.getByLabelText('Date & Time Picker (UTC)')
    fireEvent.change(nativeDatePicker, { target: { value: '2026-12-20' } })
    expect(dateInput).toHaveValue('2026-12-20T00:01:00.123000000Z')

    // Copy All JSON
    const writeTextSpy = vi.spyOn(navigator.clipboard, 'writeText')
    await user.click(screen.getByRole('button', { name: 'Copy All JSON' }))
    expect(await screen.findByRole('button', { name: 'Copied JSON' })).toBeInTheDocument()
    expect(writeTextSpy).toHaveBeenCalledTimes(1)
    const copiedPayload = JSON.parse(writeTextSpy.mock.calls[0][0]) as Record<string, string>
    expect(Object.keys(copiedPayload)).toHaveLength(22)
    expect(copiedPayload.iso8601).toBe('2026-12-20T00:01:00.123000000Z')

    // Live toggle starts interval and pauses automatically on manual action
    const liveBtn = screen.getByRole('button', { name: 'Live' })
    await user.click(liveBtn)
    expect(liveBtn).toHaveAttribute('aria-pressed', 'true')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 130))
    })
    await user.click(screen.getByRole('button', { name: '+1h' }))
    expect(liveBtn).toHaveAttribute('aria-pressed', 'false')
  })

  it('filters converted formats, toggles pins, and switches to Code Snippets tab', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/date-time')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Date & Time' })
    ).toBeInTheDocument()

    const dateInput = screen.getByLabelText('Date String or Timestamp')
    await user.clear(dateInput)
    await user.type(dateInput, REF_ISO)

    const formatsRegion = screen.getByRole('region', { name: 'Converted date and time formats' })

    // Default pinned formats have border-primary/40 and appear first
    const pinIsoBtn = within(formatsRegion).getByRole('button', { name: 'Unpin ISO 8601 (UTC)' })
    expect(pinIsoBtn).toHaveAttribute('aria-pressed', 'true')

    // Filter formats
    const filterInput = within(formatsRegion).getByLabelText('Filter converted formats')
    await user.type(filterInput, 'FileTime')
    expect(within(formatsRegion).getByText('Windows FileTime')).toBeInTheDocument()
    expect(within(formatsRegion).queryByText('ISO 8601 (UTC)')).not.toBeInTheDocument()

    // Empty filter state
    await user.clear(filterInput)
    await user.type(filterInput, 'nonexistent-format')
    expect(
      within(formatsRegion).getByText('No formats match "nonexistent-format".')
    ).toBeInTheDocument()

    // Clear filter and pin Windows FileTime / unpin ISO 8601 (UTC)
    await user.clear(filterInput)
    await user.click(within(formatsRegion).getByRole('button', { name: 'Unpin ISO 8601 (UTC)' }))
    expect(
      within(formatsRegion).getByRole('button', { name: 'Pin ISO 8601 (UTC)' })
    ).toHaveAttribute('aria-pressed', 'false')

    await user.click(within(formatsRegion).getByRole('button', { name: 'Pin Windows FileTime' }))
    expect(
      within(formatsRegion).getByRole('button', { name: 'Unpin Windows FileTime' })
    ).toHaveAttribute('aria-pressed', 'true')

    // Switch to Code Snippets tab and verify all 5 live-interpolated snippets + copy
    await user.click(within(formatsRegion).getByRole('tab', { name: 'Code Snippets' }))
    expect(within(formatsRegion).getByText('JavaScript / Node.js')).toBeInTheDocument()
    expect(within(formatsRegion).getByText('Python (datetime)')).toBeInTheDocument()
    expect(within(formatsRegion).getByText('Go (time)')).toBeInTheDocument()
    expect(within(formatsRegion).getByText('Rust (std / chrono)')).toBeInTheDocument()
    expect(within(formatsRegion).getByText('PostgreSQL / SQL')).toBeInTheDocument()
    expect(
      within(formatsRegion).getByText(/time\.Unix\(0, 1797113319123456789\)/)
    ).toBeInTheDocument()

    await user.click(within(formatsRegion).getByRole('button', { name: 'Copy Go (time) snippet' }))
    expect(await within(formatsRegion).findByText('Copied')).toBeInTheDocument()
  })

  it('calculates durations, toggles +1 day and Swap, computes Add/Subtract offsets, and syncs Set as Active', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/date-time')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Date & Time' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Duration Calculator' }))
    const durationPanel = screen.getByRole('tabpanel', { name: 'Duration Calculator' })
    expect(durationPanel).toBeVisible()

    // Time Between Dates
    const startDate = within(durationPanel).getByLabelText('Start Date & Time')
    const startTime = within(durationPanel).getByLabelText('Start time')
    const endDate = within(durationPanel).getByLabelText('End Date & Time')
    const endTime = within(durationPanel).getByLabelText('End time')

    fireEvent.change(startDate, { target: { value: '2026-01-01' } })
    fireEvent.change(startTime, { target: { value: '09:00:00' } })
    fireEvent.change(endDate, { target: { value: '2026-12-12' } })
    fireEvent.change(endTime, { target: { value: '14:08:39' } })

    expect(
      within(durationPanel).getByText('11 months, 11 days, 5 hours, 8 minutes, 39 seconds')
    ).toBeInTheDocument()

    // Include end day (+1 day)
    const includeEndCheckbox = within(durationPanel).getByRole('checkbox', {
      name: 'Include end day in calculation (+1 day)'
    })
    await user.click(includeEndCheckbox)
    expect(
      within(durationPanel).getByText('11 months, 12 days, 5 hours, 8 minutes, 39 seconds')
    ).toBeInTheDocument()

    // Uncheck +1 day and test Swap (produces negative breakdown)
    await user.click(includeEndCheckbox)
    await user.click(within(durationPanel).getByRole('button', { name: 'Swap' }))
    expect(startDate).toHaveValue('2026-12-12')
    expect(endDate).toHaveValue('2026-01-01')
    expect(
      within(durationPanel).getByText('− 11 months, 11 days, 5 hours, 8 minutes, 39 seconds')
    ).toBeInTheDocument()

    // Add / Subtract Duration arithmetic
    const baseDate = within(durationPanel).getByLabelText('Starting Date & Time')
    const baseTime = within(durationPanel).getByLabelText('Starting time')
    fireEvent.change(baseDate, { target: { value: '2026-06-15' } })
    fireEvent.change(baseTime, { target: { value: '10:00:00' } })

    await user.click(within(durationPanel).getByRole('button', { name: 'Clear' }))
    const daysInput = within(durationPanel).getByLabelText('Days')
    await user.clear(daysInput)
    await user.type(daysInput, '5')

    const expectedAddIso = new Date('2026-06-20T10:00:00').toISOString()
    expect(within(durationPanel).getByText(expectedAddIso)).toBeInTheDocument()

    // Subtract mode
    await user.click(within(durationPanel).getByRole('tab', { name: '− Subtract' }))
    const expectedSubIso = new Date('2026-06-10T10:00:00').toISOString()
    expect(within(durationPanel).getByText(expectedSubIso)).toBeInTheDocument()

    // Set as Active syncs back to Format Converter
    await user.click(within(durationPanel).getByRole('button', { name: 'Set as Active' }))
    await user.click(screen.getByRole('tab', { name: 'Format Converter' }))

    const expectedNs = BigInt(new Date('2026-06-10T10:00:00').getTime()) * 1_000_000n
    const formatsRegion = screen.getByRole('region', { name: 'Converted date and time formats' })
    expect(within(formatsRegion).getByText(expectedNs.toString())).toBeInTheDocument()
  })

  it('supports Timezone Planner 24h/12h toggle, adding/removing zones, and shifting UTC hour', async () => {
    const user = userEvent.setup()
    renderRoute('/tools/date-time')

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Date & Time' })
    ).toBeInTheDocument()

    // Pin timestamp to REF_ISO first so UTC hour/minutes/sub-ns are deterministic
    const dateInput = screen.getByLabelText('Date String or Timestamp')
    await user.clear(dateInput)
    await user.type(dateInput, REF_ISO)

    await user.click(screen.getByRole('tab', { name: 'Timezone Planner' }))
    const tzPanel = screen.getByRole('tabpanel', { name: 'Timezone Planner' })
    expect(tzPanel).toBeVisible()
    expect(within(tzPanel).getByText('5 Timezones')).toBeInTheDocument()

    // Toggle 24h -> 12h
    await user.click(within(tzPanel).getByRole('tab', { name: '12h' }))
    expect(within(tzPanel).getAllByText('12a').length).toBeGreaterThanOrEqual(1)
    await user.click(within(tzPanel).getByRole('tab', { name: '24h' }))

    // Add Europe/Paris
    await user.selectOptions(within(tzPanel).getByLabelText('Add City / Timezone'), 'Europe/Paris')
    await user.click(within(tzPanel).getByRole('button', { name: 'Add Zone' }))
    expect(within(tzPanel).getByText('6 Timezones')).toBeInTheDocument()
    expect(within(tzPanel).getByText('Paris / Berlin')).toBeInTheDocument()

    // Remove Tokyo and San Francisco so a shared business-hours overlap emerges
    await user.click(within(tzPanel).getByRole('button', { name: 'Remove Tokyo / Seoul' }))
    await user.click(within(tzPanel).getByRole('button', { name: 'Remove San Francisco / LA' }))
    expect(within(tzPanel).getByText('4 Timezones')).toBeInTheDocument()

    // Click overlap pill 14:00 UTC
    const overlapPill = within(tzPanel).getByRole('button', { name: '14:00 UTC' })
    await user.click(overlapPill)
    expect(overlapPill).toHaveAttribute('aria-pressed', 'true')

    // Click an hour cell in the UTC row (15:00 UTC) and verify sub-ns preservation back in Converter
    const utcHour15Btn = within(tzPanel).getByTitle(/^UTC \/ GMT: 15 /)
    await user.click(utcHour15Btn)

    await user.click(screen.getByRole('tab', { name: 'Format Converter' }))
    expect(screen.getByLabelText('Date String or Timestamp')).toHaveValue(
      '2026-12-12T15:08:39.123456789Z'
    )
  })
})
