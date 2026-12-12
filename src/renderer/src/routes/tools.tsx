import { Outlet, createFileRoute } from '@tanstack/react-router'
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
  return <Outlet />
}
