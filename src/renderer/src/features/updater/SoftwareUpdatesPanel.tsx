import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react'
import type {
  CheckFrequency,
  ReleaseChannel,
  UnsupportedReason,
  UpdaterStatus
} from '@shared/ipc/domains/updater.ipc'
import type { AppVersions } from '@shared/ipc/domains/app.ipc'
import { appClient } from '@renderer/features/app/app.api'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Progress } from '@renderer/shadcn/ui/progress'
import { Switch } from '@renderer/shadcn/ui/switch'
import {
  formatBytes,
  formatEta,
  formatLastChecked,
  formatReleaseDate,
  formatTransferRate,
  parseReleaseNotes,
  type ReleaseNoteTone
} from './release-notes'
import { SIMULATED_UPDATER_STATES, type SimulatedUpdaterState } from './updater.dev-simulator'
import { useUpdater } from './updater-context'

export interface SoftwareUpdatesPanelProps {
  scrollToReleaseNotes?: boolean
}

const DEFAULT_FEED_URL = 'https://github.com/jatkeshave/developer-toolbox/releases'

const SIMULATOR_LABELS: Readonly<Record<SimulatedUpdaterState, string>> = {
  'up-to-date': 'Up to Date',
  checking: 'Checking',
  available: 'Available',
  downloading: 'Downloading',
  ready: 'Ready',
  error: 'Error'
}

const CHANNEL_OPTIONS: ReadonlyArray<{
  value: ReleaseChannel
  label: string
  hint: string
}> = [
  {
    value: 'stable',
    label: 'Stable',
    hint: 'Recommended production releases verified on GitHub Releases.'
  },
  {
    value: 'rc',
    label: 'RC',
    hint: 'Release candidates nearing final promotion with minimal risk.'
  },
  {
    value: 'beta',
    label: 'Beta',
    hint: 'Early access builds with upcoming features ready for testing.'
  },
  {
    value: 'alpha',
    label: 'Alpha',
    hint: 'Bleeding-edge pre-releases for active experimentation.'
  }
]

const FREQUENCY_OPTIONS: ReadonlyArray<{ value: CheckFrequency; label: string }> = [
  { value: '4h', label: 'On launch & every 4 hours' },
  { value: 'daily', label: 'Once daily' },
  { value: 'weekly', label: 'Once weekly' },
  { value: 'manual', label: 'Manual check only' }
]

const UNSUPPORTED_COPY: Readonly<
  Record<UnsupportedReason, { title: string; description: string }>
> = {
  'dev-build': {
    title: 'Auto-updates unavailable in development',
    description:
      'This is an unpackaged development build. Package and install a release build to receive automatic updates.'
  },
  'snap-managed': {
    title: 'Managed by Snap Store',
    description:
      'Updates are managed by the Snap Store. Run snap refresh or wait for your system to apply updates automatically.'
  },
  'platform-unsupported': {
    title: 'Platform not supported',
    description:
      'Auto-updates are currently supported on Linux builds only. Download new releases directly from GitHub Releases.'
  }
}

function getStatusBadgeConfig(status: UpdaterStatus): { label: string; className: string } {
  switch (status) {
    case 'up-to-date':
      return {
        label: 'Up to Date',
        className: 'border-border bg-muted text-foreground'
      }
    case 'checking':
      return {
        label: 'Checking',
        className: 'border-primary/30 bg-primary/10 text-primary'
      }
    case 'available':
      return {
        label: 'Update Available',
        className: 'border-primary/30 bg-primary/10 text-primary'
      }
    case 'downloading':
      return {
        label: 'Downloading',
        className: 'border-primary/30 bg-primary/10 text-primary'
      }
    case 'ready':
      return {
        label: 'Ready to Install',
        className: 'border-primary/40 bg-primary text-primary-foreground'
      }
    case 'error':
      return {
        label: 'Check Failed',
        className: 'border-destructive/30 bg-destructive/10 text-destructive'
      }
    case 'unsupported':
      return {
        label: 'Unsupported',
        className: 'border-border bg-muted text-muted-foreground'
      }
    case 'idle':
    default:
      return {
        label: 'Idle',
        className: 'border-border bg-muted text-muted-foreground'
      }
  }
}

function getToneBadgeClassName(tone: ReleaseNoteTone): string {
  switch (tone) {
    case 'primary':
      return 'border-primary/30 bg-primary/10 text-primary'
    case 'destructive':
      return 'border-destructive/30 bg-destructive/10 text-destructive'
    case 'muted':
      return 'border-border bg-muted text-muted-foreground'
    case 'default':
    default:
      return 'border-border bg-background text-foreground'
  }
}

function StatusIcon({ status }: { status: UpdaterStatus }): React.JSX.Element {
  switch (status) {
    case 'up-to-date':
      return <CheckCircle2 className="h-5 w-5 text-foreground" aria-hidden="true" />
    case 'checking':
      return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
    case 'available':
      return <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
    case 'downloading':
      return <ArrowDownToLine className="h-5 w-5 text-primary" aria-hidden="true" />
    case 'ready':
      return <Download className="h-5 w-5 text-primary" aria-hidden="true" />
    case 'error':
      return <AlertCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
    case 'unsupported':
      return <Info className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
    case 'idle':
    default:
      return <Clock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
  }
}

export function SoftwareUpdatesPanel({
  scrollToReleaseNotes = false
}: SoftwareUpdatesPanelProps): React.JSX.Element {
  const {
    snapshot,
    isDevSimulatorEnabled,
    simulatedState,
    setSimulatedState,
    clearSimulation,
    previewToast,
    checkForUpdates,
    downloadUpdate,
    cancelDownload,
    quitAndInstall,
    updatePreferences,
    skipVersion
  } = useUpdater()

  const [versions, setVersions] = useState<AppVersions | null>(null)
  const releaseNotesRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.resolve()
      .then(() => appClient.getVersions())
      .then((result) => {
        if (!cancelled && result && typeof result === 'object' && 'electron' in result) {
          setVersions(result)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (scrollToReleaseNotes && releaseNotesRef.current) {
      releaseNotesRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [scrollToReleaseNotes])

  const {
    status,
    unsupportedReason,
    currentVersion,
    platform,
    arch,
    lastCheckedAt,
    updateInfo,
    progress,
    error,
    preferences
  } = snapshot

  const parsedSections = useMemo(
    () => parseReleaseNotes(updateInfo?.releaseNotes ?? null),
    [updateInfo?.releaseNotes]
  )

  const statusBadge = getStatusBadgeConfig(status)
  const activeChannel =
    CHANNEL_OPTIONS.find((option) => option.value === preferences.channel) ?? CHANNEL_OPTIONS[0]

  const isCheckDisabled = status === 'checking' || status === 'unsupported'
  const isVersionSkipped = updateInfo !== null && preferences.skippedVersion === updateInfo.version

  const percent = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)))
  const transferredBytes = progress?.transferredBytes ?? 0
  const totalBytes = progress?.totalBytes ?? updateInfo?.fileSizeBytes ?? 0
  const bytesPerSecond = progress?.bytesPerSecond ?? 0

  let statusHeading = 'Ready to check for updates'
  let statusDescription = 'Check GitHub Releases for newer builds matching your selected channel.'

  if (status === 'up-to-date') {
    statusHeading = "You're up to date"
    statusDescription = `Developer Toolbox v${currentVersion} is the latest version available on the ${activeChannel.label} channel.`
  } else if (status === 'checking') {
    statusHeading = 'Checking for updates…'
    statusDescription = `Contacting GitHub Releases for the latest ${activeChannel.label} build.`
  } else if (status === 'available' && updateInfo) {
    statusHeading = `Version ${updateInfo.version} is available`
    statusDescription = isVersionSkipped
      ? `You skipped v${updateInfo.version}. You can still download it manually below.`
      : `A newer release is ready to download for ${platform}-${arch}.`
  } else if (status === 'downloading' && updateInfo) {
    statusHeading = `Downloading v${updateInfo.version}…`
    statusDescription =
      'Your update is downloading in the background and will be verified before install.'
  } else if (status === 'ready' && updateInfo) {
    statusHeading = `v${updateInfo.version} is ready to install`
    statusDescription = preferences.installOnQuit
      ? 'Restart Developer Toolbox now or wait to apply the update automatically when you quit.'
      : 'Restart Developer Toolbox to finish installing the verified update package.'
  } else if (status === 'error') {
    statusHeading = 'Unable to check for updates'
    statusDescription =
      error?.message ?? 'An unexpected error occurred while contacting the update server.'
  } else if (status === 'unsupported') {
    const copy =
      UNSUPPORTED_COPY[unsupportedReason ?? 'platform-unsupported'] ??
      UNSUPPORTED_COPY['platform-unsupported']
    statusHeading = copy.title
    statusDescription = copy.description
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              Software Updates
            </h3>
            <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
              v{currentVersion}
              {versions ? ` · Electron ${versions.electron}` : ''}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Manage Electron auto-updates, release channels, and package signature verification for
            Developer Toolbox.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isDevSimulatorEnabled ? (
            <Button type="button" variant="outline" size="sm" onClick={previewToast}>
              Preview Update Toast
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={isCheckDisabled}
            onClick={() => {
              void checkForUpdates()
            }}
          >
            {status === 'checking' ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            Check for Updates
          </Button>
        </div>
      </header>

      <section
        aria-label="Update status"
        className="space-y-4 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className={statusBadge.className}>
              {statusBadge.label}
            </Badge>
            {isVersionSkipped && status === 'available' ? (
              <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
                Skipped
              </Badge>
            ) : null}
            <span className="text-xs text-muted-foreground tabular-nums">
              Last checked: {formatLastChecked(lastCheckedAt)}
            </span>
          </div>

          {isDevSimulatorEnabled ? (
            <div
              role="group"
              aria-label="Simulate updater state"
              className="flex flex-wrap items-center gap-0.5 rounded-md border border-border bg-muted/40 p-0.5"
            >
              <button
                type="button"
                aria-pressed={simulatedState === null}
                onClick={clearSimulation}
                className={
                  simulatedState === null
                    ? 'h-6 whitespace-nowrap rounded-sm bg-primary px-2 text-[11px] font-medium text-primary-foreground transition-colors'
                    : 'h-6 whitespace-nowrap rounded-sm px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground'
                }
              >
                Live
              </button>
              {SIMULATED_UPDATER_STATES.map((state) => {
                const active = simulatedState === state
                return (
                  <button
                    key={state}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSimulatedState(state)}
                    className={
                      active
                        ? 'h-6 whitespace-nowrap rounded-sm bg-primary px-2 text-[11px] font-medium text-primary-foreground transition-colors'
                        : 'h-6 whitespace-nowrap rounded-sm px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground'
                    }
                  >
                    {SIMULATOR_LABELS[state]}
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted">
              <StatusIcon status={status} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <h4 className="text-base font-semibold tracking-tight text-foreground">
                {statusHeading}
              </h4>
              <p className="text-sm text-muted-foreground">{statusDescription}</p>
              {status === 'error' && error?.code ? (
                <p className="font-mono text-xs text-destructive">Code: {error.code}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                <span>Current: v{currentVersion}</span>
                <span>Target: {updateInfo ? `v${updateInfo.version}` : '—'}</span>
                <span>
                  Package: {updateInfo ? formatBytes(updateInfo.fileSizeBytes) : '—'} · {platform}-
                  {arch}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {status === 'up-to-date' || status === 'idle' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void checkForUpdates()
                }}
              >
                <RefreshCw aria-hidden="true" />
                Check Again
              </Button>
            ) : null}

            {status === 'checking' ? (
              <Button type="button" variant="outline" size="sm" disabled>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Checking…
              </Button>
            ) : null}

            {status === 'available' && updateInfo ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void skipVersion(isVersionSkipped ? null : updateInfo.version)
                  }}
                >
                  {isVersionSkipped ? 'Undo Skip' : 'Skip Version'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    void downloadUpdate()
                  }}
                >
                  <Download aria-hidden="true" />
                  Download &amp; Install
                </Button>
              </>
            ) : null}

            {status === 'ready' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void updatePreferences({ installOnQuit: true })
                  }}
                >
                  Install on Quit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    void quitAndInstall()
                  }}
                >
                  <RotateCw aria-hidden="true" />
                  Restart &amp; Install
                </Button>
              </>
            ) : null}

            {status === 'error' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void checkForUpdates()
                }}
              >
                <RefreshCw aria-hidden="true" />
                Retry Check
              </Button>
            ) : null}
          </div>
        </div>

        {status === 'downloading' ? (
          <div className="space-y-2.5 rounded-lg border border-border bg-sidebar p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="truncate font-mono text-xs font-medium text-foreground">
                  {updateInfo?.fileName ?? 'Update package'}
                </span>
                <Badge
                  variant="outline"
                  className="border-primary/30 bg-primary/10 font-mono text-[11px] text-primary tabular-nums"
                >
                  {percent}%
                </Badge>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  void cancelDownload()
                }}
              >
                <X aria-hidden="true" />
                Cancel
              </Button>
            </div>

            <Progress value={percent} aria-label="Update download progress" className="gap-0" />

            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {formatBytes(transferredBytes)} / {formatBytes(totalBytes)} ·{' '}
              {formatTransferRate(bytesPerSecond)} ·{' '}
              {formatEta(transferredBytes, totalBytes, bytesPerSecond)}
            </p>
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section
          id="release-notes-section"
          ref={releaseNotesRef}
          aria-labelledby="release-notes-heading"
          className="space-y-5 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm lg:col-span-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div className="space-y-1">
              <h4
                id="release-notes-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                {updateInfo ? `Release Notes — v${updateInfo.version}` : 'Release Notes'}
              </h4>
              <p className="text-xs text-muted-foreground">
                {updateInfo
                  ? `Published ${formatReleaseDate(updateInfo.releaseDate)}`
                  : 'Notes appear automatically when a newer release is available.'}
              </p>
            </div>
            <Badge variant="outline" className="border-border bg-muted text-foreground">
              {activeChannel.label}
            </Badge>
          </div>

          {parsedSections.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-8 text-center">
              <p className="text-sm font-medium text-foreground">No release notes available</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {updateInfo
                  ? 'No changelog entries were published for this release.'
                  : 'Check for updates to view changelog highlights for the latest build.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {parsedSections.map((section) => (
                <div key={section.category} className="space-y-2">
                  <Badge variant="outline" className={getToneBadgeClassName(section.tone)}>
                    {section.category}
                  </Badge>
                  <ul className="space-y-1.5 pl-4 text-sm text-foreground">
                    {section.items.map((item, idx) => (
                      <li
                        key={`${section.category}-${idx}`}
                        className="list-disc marker:text-muted-foreground"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3 rounded-lg border border-border bg-sidebar p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Signature &amp; Checksum Verification</span>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="space-y-0.5">
                <dt className="text-muted-foreground">SHA-512 Checksum</dt>
                <dd className="break-all font-mono text-foreground">
                  {updateInfo?.sha512 ?? 'Pending update manifest'}
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Release Feed</dt>
                <dd className="flex items-center gap-1.5 break-all font-mono text-foreground">
                  <span>{updateInfo?.feedUrl ?? DEFAULT_FEED_URL}</span>
                  <ExternalLink
                    className="h-3 w-3 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section
          aria-labelledby="updater-preferences-heading"
          className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm lg:col-span-2"
        >
          <div className="space-y-5">
            <div className="border-b border-border pb-4">
              <h4
                id="updater-preferences-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                Auto-Update Preferences
              </h4>
              <p className="mt-1 text-xs text-muted-foreground">
                Control which releases Developer Toolbox tracks and how updates are delivered.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-foreground">Release Channel</span>
              <div
                role="group"
                aria-label="Release Channel"
                className="grid grid-cols-4 gap-0.5 rounded-md border border-border bg-muted/40 p-0.5"
              >
                {CHANNEL_OPTIONS.map((option) => {
                  const active = preferences.channel === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        void updatePreferences({ channel: option.value })
                      }}
                      className={
                        active
                          ? 'h-7 whitespace-nowrap rounded-sm bg-primary px-2 text-xs font-medium text-primary-foreground transition-colors'
                          : 'h-7 whitespace-nowrap rounded-sm px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground'
                      }
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-muted-foreground">{activeChannel.hint}</p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="check-frequency-select"
                className="block text-sm font-medium text-foreground"
              >
                Check Frequency
              </label>
              <NativeSelect
                id="check-frequency-select"
                value={preferences.checkFrequency}
                className="w-full"
                onChange={(event) => {
                  void updatePreferences({
                    checkFrequency: event.target.value as CheckFrequency
                  })
                }}
              >
                {FREQUENCY_OPTIONS.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label
                    htmlFor="toggle-auto-download"
                    className="block text-sm font-medium text-foreground"
                  >
                    Auto-download updates
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Download verified update packages in the background when detected.
                  </p>
                </div>
                <Switch
                  id="toggle-auto-download"
                  checked={preferences.autoDownload}
                  onCheckedChange={(checked) => {
                    void updatePreferences({ autoDownload: Boolean(checked) })
                  }}
                />
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label
                    htmlFor="toggle-install-on-quit"
                    className="block text-sm font-medium text-foreground"
                  >
                    Install on quit
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Apply downloaded updates automatically the next time the app closes.
                  </p>
                </div>
                <Switch
                  id="toggle-install-on-quit"
                  checked={preferences.installOnQuit}
                  onCheckedChange={(checked) => {
                    void updatePreferences({ installOnQuit: Boolean(checked) })
                  }}
                />
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <label
                    htmlFor="toggle-in-app-toast"
                    className="block text-sm font-medium text-foreground"
                  >
                    In-app update toast
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Display a notification banner when an update is available or ready.
                  </p>
                </div>
                <Switch
                  id="toggle-in-app-toast"
                  checked={preferences.showInAppToast}
                  onCheckedChange={(checked) => {
                    void updatePreferences({ showInAppToast: Boolean(checked) })
                  }}
                />
              </div>
            </div>
          </div>

          <footer className="border-t border-border pt-4">
            <dl className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
              <div>
                <dt className="text-muted-foreground">Electron</dt>
                <dd className="text-foreground">{versions?.electron ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Chromium</dt>
                <dd className="text-foreground">{versions?.chrome ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Node</dt>
                <dd className="text-foreground">{versions?.node ?? '—'}</dd>
              </div>
            </dl>
          </footer>
        </section>
      </div>
    </div>
  )
}
