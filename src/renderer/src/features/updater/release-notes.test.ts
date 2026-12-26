import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatEta,
  formatLastChecked,
  formatReleaseDate,
  formatTransferRate,
  getReleaseSummary,
  parseReleaseNotes
} from './release-notes'

describe('parseReleaseNotes', () => {
  it('returns empty array for null, empty, or whitespace inputs', () => {
    expect(parseReleaseNotes(null)).toEqual([])
    expect(parseReleaseNotes('')).toEqual([])
    expect(parseReleaseNotes('   \n\t  ')).toEqual([])
    expect(parseReleaseNotes('<p>  <br/> </p>')).toEqual([])
  })

  it('parses Markdown headings and list items with category tones', () => {
    const raw = `
## Added
- Added dark mode theme switcher
* Added keyboard shortcuts for navigation

### Breaking Changes
1. Removed legacy config format

## Improved
• Improved startup time with lazy routes

## Fixed
- Fixed crash when opening empty files
`
    expect(parseReleaseNotes(raw)).toEqual([
      {
        category: 'Added',
        tone: 'primary',
        items: ['Added dark mode theme switcher', 'Added keyboard shortcuts for navigation']
      },
      {
        category: 'Breaking Changes',
        tone: 'destructive',
        items: ['Removed legacy config format']
      },
      {
        category: 'Improved',
        tone: 'default',
        items: ['Improved startup time with lazy routes']
      },
      {
        category: 'Fixed',
        tone: 'muted',
        items: ['Fixed crash when opening empty files']
      }
    ])
  })

  it('supports bold headings, known labels, and inline label syntax', () => {
    const raw = `
**Features**
- Supports [release notes](https://example.com) with \`inline code\` and **bold** text

Security: Patched entity parsing edge case

Performance:
- Reduced memory overhead
`
    expect(parseReleaseNotes(raw)).toEqual([
      {
        category: 'Features',
        tone: 'primary',
        items: ['Supports release notes with inline code and bold text']
      },
      {
        category: 'Security',
        tone: 'destructive',
        items: ['Patched entity parsing edge case']
      },
      {
        category: 'Performance',
        tone: 'default',
        items: ['Reduced memory overhead']
      }
    ])
  })

  it('falls back to Release Highlights when items appear without headings', () => {
    const raw = '- First highlight\n- Second highlight'
    expect(parseReleaseNotes(raw)).toEqual([
      {
        category: 'Release Highlights',
        tone: 'default',
        items: ['First highlight', 'Second highlight']
      }
    ])
  })

  it('merges duplicate category sections and omits empty headings', () => {
    const raw = `
## Added
- Item one
## Empty Section
## added
- Item two
`
    expect(parseReleaseNotes(raw)).toEqual([
      {
        category: 'Added',
        tone: 'primary',
        items: ['Item one', 'Item two']
      }
    ])
  })

  it('strips HTML safely, decodes entities, and removes XSS payloads', () => {
    const raw = `
<!-- internal comment -->
<script>alert("xss")</script>
<style>body { color: red; }</style>
<h2>Added</h2>
<ul>
  <li>Added &quot;safe&quot; HTML parsing &amp; entity decoding &#39;ok&#39;&nbsp;&#65;&#x42;</li>
  <li>Escaped tag stays plain: &lt;img src=x onerror=alert(1)&gt;</li>
</ul>
<p>Invalid entity &#99999999; &#x99999999; &unknown;</p>
<p><img src="x" onerror="alert(1)" />Fixed bug<br/>Second line</p>
`
    const sections = parseReleaseNotes(raw)
    const serialized = JSON.stringify(sections)

    expect(serialized).not.toContain('alert("xss")')
    expect(serialized).not.toContain('<script')
    expect(serialized).not.toContain('<style')
    expect(serialized).not.toContain('body { color: red; }')
    expect(serialized).not.toContain('onerror="alert(1)"')

    expect(sections).toEqual([
      {
        category: 'Added',
        tone: 'primary',
        items: [
          'Added "safe" HTML parsing & entity decoding \'ok\' AB',
          'Escaped tag stays plain: <img src=x onerror=alert(1)>',
          'Invalid entity &#99999999; &#x99999999; &unknown;',
          'Fixed bug',
          'Second line'
        ]
      }
    ])
  })

  it('infers tones for custom section headings', () => {
    const raw = `
## Security Updates
- Patched dependency

## New Additions
- Added exporter

## Bug Fixes List
- Resolved timeout

## Misc Notes
- Updated icon
`
    expect(parseReleaseNotes(raw).map((s) => s.tone)).toEqual([
      'destructive',
      'primary',
      'muted',
      'default'
    ])
  })
})

describe('getReleaseSummary', () => {
  it('returns fallback when release notes are empty', () => {
    expect(getReleaseSummary(null, 'Fallback summary')).toBe('Fallback summary')
    expect(getReleaseSummary('   ', 'Fallback summary')).toBe('Fallback summary')
  })

  it('returns first plain-text sentence from parsed release notes', () => {
    const raw = `
## Added
- Added faster JSON formatting. Also added XML support.
- Secondary item
`
    expect(getReleaseSummary(raw, 'Fallback')).toBe('Added faster JSON formatting.')
  })

  it('truncates long summaries cleanly at a word boundary', () => {
    const longItem =
      'Implemented a comprehensive desktop updater workflow with automated release channel switching, checksum verification, cancellation guards, and persistent preferences across sessions'
    const summary = getReleaseSummary(`- ${longItem}`, 'Fallback')
    expect(summary.endsWith('…')).toBe(true)
    expect(summary.length).toBeLessThanOrEqual(141)
  })
})

describe('formatBytes', () => {
  it('handles null, negative, and non-finite inputs', () => {
    expect(formatBytes(null)).toBe('—')
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(Number.NaN)).toBe('—')
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('—')
  })

  it('formats bytes across units', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(88_709_530)).toBe('84.6 MB')
    expect(formatBytes(1024 * 1024 * 1024 * 2.5)).toBe('2.5 GB')
  })
})

describe('formatTransferRate', () => {
  it('handles zero, negative, and non-finite rates', () => {
    expect(formatTransferRate(0)).toBe('0 B/s')
    expect(formatTransferRate(-100)).toBe('0 B/s')
    expect(formatTransferRate(Number.NaN)).toBe('0 B/s')
  })

  it('formats valid rates', () => {
    expect(formatTransferRate(500)).toBe('500 B/s')
    expect(formatTransferRate(14_889_779)).toBe('14.2 MB/s')
  })
})

describe('formatEta', () => {
  it('returns Calculating... for unknown or invalid values', () => {
    expect(formatEta(0, 0, 100)).toBe('Calculating...')
    expect(formatEta(0, 1000, 0)).toBe('Calculating...')
    expect(formatEta(-5, 1000, 100)).toBe('Calculating...')
    expect(formatEta(Number.NaN, 1000, 100)).toBe('Calculating...')
  })

  it('formats seconds, minutes, hours, and completed state', () => {
    expect(formatEta(1000, 1000, 100)).toBe('~0s left')
    expect(formatEta(700, 1000, 100)).toBe('~3s left')
    expect(formatEta(0, 1300, 10)).toBe('~2m 10s left')
    expect(formatEta(0, 1200, 10)).toBe('~2m left')
    expect(formatEta(0, 3600, 1)).toBe('~1h left')
    expect(formatEta(0, 3720, 1)).toBe('~1h 2m left')
  })
})

describe('formatLastChecked', () => {
  const now = new Date(2026, 11, 26, 11, 25, 0)

  it('returns Never for null or invalid ISO values', () => {
    expect(formatLastChecked(null, now)).toBe('Never')
    expect(formatLastChecked('not-a-date', now)).toBe('Never')
  })

  it('returns Just now within one minute', () => {
    const thirtySecondsAgo = new Date(now.getTime() - 30_000).toISOString()
    expect(formatLastChecked(thirtySecondsAgo, now)).toBe('Just now')
  })

  it('formats Today, Yesterday, and older dates', () => {
    const earlierToday = new Date(2026, 11, 26, 9, 15, 0).toISOString()
    expect(formatLastChecked(earlierToday, now)).toMatch(/^Today, /)

    const yesterday = new Date(2026, 11, 25, 14, 5, 0).toISOString()
    expect(formatLastChecked(yesterday, now)).toMatch(/^Yesterday, /)

    const older = new Date(2026, 11, 20, 10, 0, 0).toISOString()
    expect(formatLastChecked(older, now)).toBe('Dec 20, 2026')
  })
})

describe('formatReleaseDate', () => {
  it('returns Unknown date for null or invalid values', () => {
    expect(formatReleaseDate(null)).toBe('Unknown date')
    expect(formatReleaseDate('invalid')).toBe('Unknown date')
  })

  it('formats ISO date in UTC', () => {
    expect(formatReleaseDate('2026-12-24T10:30:00.000Z')).toBe('December 24, 2026')
    expect(formatReleaseDate('2026-01-05')).toBe('January 5, 2026')
  })
})
