import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CHECK_FREQUENCY_MS,
  createDefaultUpdaterPreferences,
  inferDefaultChannel,
  parseUpdaterPreferences,
  readUpdaterPreferences,
  writeUpdaterPreferences
} from './updater.preferences'

describe('updater.preferences', () => {
  const tempDirs: string[] = []

  function makeTempDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'updater-prefs-test-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
  })

  it('infers release channel from version prerelease tags', () => {
    expect(inferDefaultChannel('1.2.3')).toBe('stable')
    expect(inferDefaultChannel('1.2.3-rc.1')).toBe('rc')
    expect(inferDefaultChannel('1.2.3-beta.4')).toBe('beta')
    expect(inferDefaultChannel('1.2.3-alpha.0')).toBe('alpha')
    expect(inferDefaultChannel('1.2.3-nightly.1')).toBe('stable')
  })

  it('exposes expected check frequency intervals', () => {
    expect(CHECK_FREQUENCY_MS).toEqual({
      '4h': 4 * 3600_000,
      daily: 24 * 3600_000,
      weekly: 7 * 24 * 3600_000,
      manual: null
    })
  })

  it('creates default preferences derived from current version', () => {
    expect(createDefaultUpdaterPreferences('0.5.0-beta.2')).toEqual({
      channel: 'beta',
      checkFrequency: '4h',
      autoDownload: true,
      installOnQuit: true,
      showInAppToast: true,
      skippedVersion: null
    })
  })

  it('falls back to defaults for non-object or invalid field values', () => {
    const defaults = createDefaultUpdaterPreferences('1.0.0')

    expect(parseUpdaterPreferences(null, '1.0.0')).toEqual(defaults)
    expect(parseUpdaterPreferences([], '1.0.0')).toEqual(defaults)
    expect(parseUpdaterPreferences('bad', '1.0.0')).toEqual(defaults)

    expect(
      parseUpdaterPreferences(
        {
          channel: 'canary',
          checkFrequency: 'hourly',
          autoDownload: 'yes',
          installOnQuit: 1,
          showInAppToast: null,
          skippedVersion: '   '
        },
        '1.0.0-rc.1'
      )
    ).toEqual({
      channel: 'rc',
      checkFrequency: '4h',
      autoDownload: true,
      installOnQuit: true,
      showInAppToast: true,
      skippedVersion: null
    })
  })

  it('accepts valid preference fields and trims skippedVersion', () => {
    expect(
      parseUpdaterPreferences(
        {
          channel: 'alpha',
          checkFrequency: 'weekly',
          autoDownload: false,
          installOnQuit: false,
          showInAppToast: false,
          skippedVersion: '  2.0.0-alpha.3  '
        },
        '1.0.0'
      )
    ).toEqual({
      channel: 'alpha',
      checkFrequency: 'weekly',
      autoDownload: false,
      installOnQuit: false,
      showInAppToast: false,
      skippedVersion: '2.0.0-alpha.3'
    })

    expect(parseUpdaterPreferences({ skippedVersion: null }, '1.0.0').skippedVersion).toBeNull()
    expect(parseUpdaterPreferences({ skippedVersion: 123 }, '1.0.0').skippedVersion).toBeNull()
  })

  it('returns defaults when preference file is missing or corrupted', () => {
    const dir = makeTempDir()
    const missingPath = join(dir, 'missing.json')
    expect(readUpdaterPreferences(missingPath, '1.0.0')).toEqual(
      createDefaultUpdaterPreferences('1.0.0')
    )

    const corruptPath = join(dir, 'corrupt.json')
    writeFileSync(corruptPath, '{not valid json', 'utf8')
    expect(readUpdaterPreferences(corruptPath, '1.0.0-alpha.1')).toEqual(
      createDefaultUpdaterPreferences('1.0.0-alpha.1')
    )
  })

  it('writes preferences atomically with 0o600 permissions and reads them back', async () => {
    const dir = makeTempDir()
    const storagePath = join(dir, 'nested', 'updater-preferences.json')
    const prefs = {
      channel: 'rc' as const,
      checkFrequency: 'daily' as const,
      autoDownload: false,
      installOnQuit: true,
      showInAppToast: false,
      skippedVersion: '0.9.0-rc.1'
    }

    await writeUpdaterPreferences(storagePath, prefs)

    const mode = statSync(storagePath).mode & 0o777
    expect(mode).toBe(0o600)
    expect(JSON.parse(readFileSync(storagePath, 'utf8'))).toEqual(prefs)
    expect(readUpdaterPreferences(storagePath, '0.8.0')).toEqual(prefs)
  })
})
