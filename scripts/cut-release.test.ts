import { describe, expect, it } from 'vitest'
import {
  computeNextPrerelease,
  computeNextVersion,
  formatChangelogSection,
  updateChangelog
} from './cut-release.mjs'

describe('computeNextVersion', () => {
  it('bumps minor for breaking changes on 0.x versions', () => {
    expect(computeNextVersion('0.1.2', [{ subject: 'feat!: breaking change', body: '' }])).toBe(
      '0.2.0'
    )
    expect(
      computeNextVersion('0.3.0', [{ subject: 'fix: adjust api', body: 'BREAKING CHANGE: API' }])
    ).toBe('0.4.0')
  })

  it('bumps minor for feat and patch for fix/perf/revert on 0.x versions', () => {
    expect(computeNextVersion('0.1.2', [{ subject: 'feat(ui): add panel' }])).toBe('0.2.0')
    expect(computeNextVersion('0.1.2', [{ subject: 'fix: crash on empty' }])).toBe('0.1.3')
    expect(computeNextVersion('0.1.2', [{ subject: 'perf: speed up hash' }])).toBe('0.1.3')
    expect(computeNextVersion('0.1.2', [{ subject: 'revert: rollback change' }])).toBe('0.1.3')
  })

  it('supports explicit version override including 1.0.0 and validates SemVer', () => {
    expect(computeNextVersion('0.9.0', [], '1.0.0')).toBe('1.0.0')
    expect(() => computeNextVersion('0.9.0', [], 'v1.0.0')).toThrow(/invalid semver/i)
  })

  it('bumps major for breaking changes on >=1.0.0 versions', () => {
    expect(computeNextVersion('1.2.3', [{ subject: 'feat!: major api break' }])).toBe('2.0.0')
    expect(computeNextVersion('1.2.3', [{ subject: 'feat: new tool' }])).toBe('1.3.0')
    expect(computeNextVersion('1.2.3', [{ subject: 'fix: typo' }])).toBe('1.2.4')
  })

  it('returns null when there are no releasable commits', () => {
    expect(
      computeNextVersion('0.1.0', [
        { subject: 'docs: update README' },
        { subject: 'chore(release): v0.1.0' },
        { subject: 'test: add unit tests' },
        { subject: 'ci: tweak cache key' }
      ])
    ).toBeNull()
  })
})

describe('computeNextPrerelease', () => {
  it('starts a new prerelease series from the next SemVer bump', () => {
    expect(
      computeNextPrerelease('0.1.0', ['v0.1.0'], [{ subject: 'feat: new feature' }], 'alpha')
    ).toBe('v0.2.0-alpha.1')
  })

  it('increments existing prerelease tags on the same channel', () => {
    expect(
      computeNextPrerelease(
        '0.1.0',
        ['v0.1.0', 'v0.2.0-beta.1'],
        [{ subject: 'fix: bug tweak' }],
        'beta'
      )
    ).toBe('v0.2.0-beta.2')
  })

  it('starts at .1 when switching channels on the same base version', () => {
    expect(
      computeNextPrerelease(
        '0.1.0',
        ['v0.1.0', 'v0.2.0-beta.2'],
        [{ subject: 'feat: new feature' }],
        'rc'
      )
    ).toBe('v0.2.0-rc.1')
  })

  it('throws on invalid channel or when no releasable commits exist', () => {
    expect(() => computeNextPrerelease('0.1.0', ['v0.1.0'], [], 'nightly')).toThrow(
      /invalid prerelease channel/i
    )
    expect(() =>
      computeNextPrerelease('0.1.0', ['v0.1.0'], [{ subject: 'docs: typo' }], 'beta')
    ).toThrow(/no releasable commits/i)
  })
})

describe('formatChangelogSection and updateChangelog', () => {
  it('creates CHANGELOG.md with header when empty', () => {
    const section = formatChangelogSection('0.2.0', '2026-12-26', [
      { hash: 'abc1234', subject: 'feat(date): add converter' },
      { hash: 'def5678', subject: 'fix: trim input' },
      { hash: '9999999', subject: 'chore(release): v0.2.0' }
    ])

    expect(section).toContain('## [0.2.0] - 2026-12-26')
    expect(section).toContain('### Features')
    expect(section).toContain('- **date:** add converter (abc1234)')
    expect(section).toContain('### Bug Fixes')
    expect(section).toContain('- trim input (def5678)')
    expect(section).not.toContain('chore(release)')

    const created = updateChangelog('', section)
    expect(created).toBe(`# Changelog\n\n${section}\n`)
  })

  it('prepends new section below existing # Changelog header', () => {
    const existing = [
      '# Changelog',
      '',
      '## [0.1.0] - 2026-12-01',
      '',
      '- initial release',
      ''
    ].join('\n')
    const section = formatChangelogSection('0.2.0', '2026-12-26', [{ subject: 'fix: handle null' }])
    const updated = updateChangelog(existing, section)

    expect(updated.indexOf('# Changelog')).toBe(0)
    expect(updated.indexOf('## [0.2.0] - 2026-12-26')).toBeLessThan(
      updated.indexOf('## [0.1.0] - 2026-12-01')
    )
    expect(updated.endsWith('\n')).toBe(true)
  })
})
