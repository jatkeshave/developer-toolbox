import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Home } from 'lucide-react'
import type { AppVersions } from '@shared/ipc/domains/app.ipc'
import { appClient } from '@renderer/features/app/app.api'

export const Route = createFileRoute('/')({
  staticData: {
    nav: {
      label: 'Home',
      icon: Home,
      order: 1,
      description: 'Overview and typed IPC demo'
    }
  },
  component: HomeRoute
})

function HomeRoute(): React.JSX.Element {
  const [versions, setVersions] = useState<AppVersions | null>(null)
  const [pingSent, setPingSent] = useState(false)

  useEffect(() => {
    let active = true
    appClient
      .getVersions()
      .then((result) => {
        if (active) setVersions(result)
      })
      .catch((error) => {
        console.error('Failed to fetch runtime versions via IPC:', error)
      })
    return () => {
      active = false
    }
  }, [])

  const handlePing = (): void => {
    appClient.ping()
    setPingSent(true)
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Home</h2>
        <p className="text-sm text-muted-foreground">
          Typed IPC bridge powered by @shared/ipc and file-based TanStack Router.
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 text-card-foreground">
        <h3 className="mb-2 text-sm font-medium">Runtime Versions (via IPC Invoke)</h3>
        {versions ? (
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>Electron: v{versions.electron}</li>
            <li>Chromium: v{versions.chrome}</li>
            <li>Node: v{versions.node}</li>
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Loading runtime versions...</p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handlePing}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Send Typed IPC Ping
        </button>
        {pingSent ? (
          <span className="text-xs text-muted-foreground">Ping sent to main process</span>
        ) : null}
      </div>
    </section>
  )
}
