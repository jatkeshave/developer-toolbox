import { createFileRoute } from '@tanstack/react-router'
import { Wrench } from 'lucide-react'

export const Route = createFileRoute('/tools')({
  staticData: {
    nav: {
      label: 'Tools',
      icon: Wrench,
      order: 2,
      description: 'Developer utilities'
    }
  },
  component: ToolsRoute
})

function ToolsRoute(): React.JSX.Element {
  return (
    <section className="space-y-2">
      <h2 className="text-2xl font-semibold tracking-tight">Tools</h2>
      <p className="text-sm text-muted-foreground">
        Add your developer utilities as nested or standalone file routes under
        src/renderer/src/routes.
      </p>
    </section>
  )
}
