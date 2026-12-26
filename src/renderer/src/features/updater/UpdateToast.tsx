import { useNavigate } from '@tanstack/react-router'
import { ArrowDownCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Progress } from '@renderer/shadcn/ui/progress'
import { formatBytes, formatTransferRate, getReleaseSummary } from './release-notes'
import { useUpdater } from './updater-context'

export function UpdateToast(): React.JSX.Element | null {
  const navigate = useNavigate()
  const {
    snapshot,
    toastVisible,
    dismissToast,
    downloadUpdate,
    cancelDownload,
    quitAndInstall,
    updatePreferences
  } = useUpdater()

  const { status, updateInfo, progress } = snapshot

  if (
    !toastVisible ||
    !updateInfo ||
    (status !== 'available' && status !== 'downloading' && status !== 'ready')
  ) {
    return null
  }

  const percent = Math.min(100, Math.max(0, Math.round(progress?.percent ?? 0)))

  let icon: React.JSX.Element
  let title: string
  let subtitle: string
  let body: string

  if (status === 'downloading') {
    icon = <Loader2 className="size-4 animate-spin" aria-hidden="true" />
    title = 'Downloading Update'
    subtitle = updateInfo.fileName ?? 'Downloading update package'
    body = 'Downloading in background. You can keep working while it finishes.'
  } else if (status === 'ready') {
    icon = <CheckCircle2 className="size-4" aria-hidden="true" />
    title = 'Ready to Restart'
    subtitle = updateInfo.sha512 ? 'SHA-512 Verified' : 'Ready to Install'
    body = `Developer Toolbox v${updateInfo.version} is staged and ready. Restart now to apply the update.`
  } else {
    icon = <ArrowDownCircle className="size-4" aria-hidden="true" />
    title = 'Update Available'
    subtitle = `${formatBytes(updateInfo.fileSizeBytes)} · ${
      updateInfo.sha512 ? 'SHA-512 Verified' : 'Signed Release'
    }`
    body = getReleaseSummary(
      updateInfo.releaseNotes,
      'A new version of Developer Toolbox is ready to download.'
    )
  }

  const handleDetails = (): void => {
    dismissToast()
    void navigate({ to: '/settings', search: { tab: 'updates' } })
  }

  const handleInstallOnQuit = (): void => {
    void updatePreferences({ installOnQuit: true }).then(() => {
      dismissToast()
    })
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Software update notification"
      className="fixed bottom-6 right-6 z-50 w-96 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-lg"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold leading-tight text-foreground">{title}</p>
            <Badge variant="secondary" className="font-mono text-[10px] leading-none">
              v{updateInfo.version}
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">{subtitle}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Dismiss update notification"
          onClick={dismissToast}
          className="shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">{body}</p>

      {status === 'downloading' ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground tabular-nums">
              {percent}% · {formatTransferRate(progress?.bytesPerSecond ?? 0)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label="Cancel download"
              onClick={() => void cancelDownload()}
              className="text-muted-foreground hover:text-destructive"
            >
              Cancel
            </Button>
          </div>
          <Progress value={percent} aria-label="Update download progress" />
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleDetails}
          className="text-primary hover:bg-muted"
        >
          Details
        </Button>
        <div className="flex items-center gap-2">
          {status === 'available' ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={dismissToast}>
                Later
              </Button>
              <Button type="button" size="sm" onClick={() => void downloadUpdate()}>
                Download &amp; Install
              </Button>
            </>
          ) : null}
          {status === 'downloading' ? (
            <Button type="button" variant="outline" size="sm" onClick={dismissToast}>
              Hide
            </Button>
          ) : null}
          {status === 'ready' ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={handleInstallOnQuit}>
                On Quit
              </Button>
              <Button type="button" size="sm" onClick={() => void quitAndInstall()}>
                Restart Now
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </aside>
  )
}
