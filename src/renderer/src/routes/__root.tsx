import { createRootRoute } from '@tanstack/react-router'
import { AppLayout } from '@renderer/layouts/AppLayout'

export const Route = createRootRoute({
  component: AppLayout
})
