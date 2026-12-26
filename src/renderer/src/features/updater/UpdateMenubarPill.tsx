import { ArrowDownCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useUpdater } from './updater-context'

export function UpdateMenubarPill(): React.JSX.Element | null {
  const { snapshot, pendingVersionBadge, toastVisible, toggleToast } = useUpdater()

  if (pendingVersionBadge === null) {
    return null
  }

  const { status, progress } = snapshot
  if (status !== 'available' && status !== 'downloading' && status !== 'ready') {
    return null
  }

  const percent = Math.min(100, Math.max(0, Math.round(progress?.percent ?? 0)))

  let label: string
  let icon: React.JSX.Element

  if (status === 'downloading') {
    label = `Downloading ${percent}%`
    icon = <Loader2 className="size-3 animate-spin" aria-hidden="true" />
  } else if (status === 'ready') {
    label = `${pendingVersionBadge} ready`
    icon = <CheckCircle2 className="size-3" aria-hidden="true" />
  } else {
    label = `${pendingVersionBadge} available`
    icon = <ArrowDownCircle className="size-3" aria-hidden="true" />
  }

  return (
    <button
      type="button"
      onClick={toggleToast}
      aria-pressed={toastVisible}
      className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20 mr-1 cursor-pointer transition-colors tabular-nums"
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}
