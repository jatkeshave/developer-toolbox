import { createFileRoute } from '@tanstack/react-router'
import { Settings } from 'lucide-react'

export const Route = createFileRoute('/settings')({
  staticData: {
    nav: {
      label: 'Settings',
      icon: Settings,
      order: 3,
      description: 'Application preferences'
    }
  },
  component: SettingsRoute
})

function SettingsRoute(): React.JSX.Element {
  return (
    <section className="space-y-2">
      <h2 className="text-2xl font-semibold tracking-tight">Settings</h2>
      <p className="text-sm text-muted-foreground">
        Configure application preferences and toolbox defaults here.
      </p>
    </section>
  )
}
