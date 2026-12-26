import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type {
  CheckFrequency,
  ReleaseChannel,
  UpdaterPreferences
} from '@shared/ipc/domains/updater.ipc'

const RELEASE_CHANNELS: readonly ReleaseChannel[] = ['stable', 'rc', 'beta', 'alpha']
const CHECK_FREQUENCIES: readonly CheckFrequency[] = ['4h', 'daily', 'weekly', 'manual']

export const CHECK_FREQUENCY_MS: Readonly<Record<CheckFrequency, number | null>> = {
  '4h': 4 * 3600_000,
  daily: 24 * 3600_000,
  weekly: 7 * 24 * 3600_000,
  manual: null
}

function isReleaseChannel(value: unknown): value is ReleaseChannel {
  return typeof value === 'string' && RELEASE_CHANNELS.includes(value as ReleaseChannel)
}

function isCheckFrequency(value: unknown): value is CheckFrequency {
  return typeof value === 'string' && CHECK_FREQUENCIES.includes(value as CheckFrequency)
}

export function inferDefaultChannel(version: string): ReleaseChannel {
  if (version.includes('-alpha.')) return 'alpha'
  if (version.includes('-beta.')) return 'beta'
  if (version.includes('-rc.')) return 'rc'
  return 'stable'
}

export function createDefaultUpdaterPreferences(currentVersion: string): UpdaterPreferences {
  return {
    channel: inferDefaultChannel(currentVersion),
    checkFrequency: '4h',
    autoDownload: true,
    installOnQuit: true,
    showInAppToast: true,
    skippedVersion: null
  }
}

export function parseUpdaterPreferences(raw: unknown, currentVersion: string): UpdaterPreferences {
  const defaults = createDefaultUpdaterPreferences(currentVersion)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return defaults
  }

  const record = raw as Record<string, unknown>

  let skippedVersion: string | null = defaults.skippedVersion
  if (record['skippedVersion'] === null) {
    skippedVersion = null
  } else if (typeof record['skippedVersion'] === 'string') {
    const trimmed = record['skippedVersion'].trim()
    skippedVersion = trimmed.length > 0 ? trimmed : null
  }

  return {
    channel: isReleaseChannel(record['channel']) ? record['channel'] : defaults.channel,
    checkFrequency: isCheckFrequency(record['checkFrequency'])
      ? record['checkFrequency']
      : defaults.checkFrequency,
    autoDownload:
      typeof record['autoDownload'] === 'boolean' ? record['autoDownload'] : defaults.autoDownload,
    installOnQuit:
      typeof record['installOnQuit'] === 'boolean'
        ? record['installOnQuit']
        : defaults.installOnQuit,
    showInAppToast:
      typeof record['showInAppToast'] === 'boolean'
        ? record['showInAppToast']
        : defaults.showInAppToast,
    skippedVersion
  }
}

export function readUpdaterPreferences(
  storagePath: string,
  currentVersion: string
): UpdaterPreferences {
  if (!existsSync(storagePath)) {
    return createDefaultUpdaterPreferences(currentVersion)
  }

  try {
    const raw = readFileSync(storagePath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    return parseUpdaterPreferences(parsed, currentVersion)
  } catch {
    return createDefaultUpdaterPreferences(currentVersion)
  }
}

export async function writeUpdaterPreferences(
  storagePath: string,
  prefs: UpdaterPreferences
): Promise<void> {
  await mkdir(dirname(storagePath), { recursive: true })
  const tmpPath = `${storagePath}.tmp`
  await writeFile(tmpPath, JSON.stringify(prefs, null, 2), { encoding: 'utf8', mode: 0o600 })
  await rename(tmpPath, storagePath)
}
