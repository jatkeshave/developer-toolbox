import { render, type RenderResult } from '@testing-library/react'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { ThemeProvider } from '@renderer/components/ThemeProvider'
import { SettingsProvider } from '@renderer/features/settings/SettingsProvider'
import { UpdaterProvider } from '@renderer/features/updater/UpdaterProvider'
import { routeTree, type router as appRouter } from '@renderer/router'

export interface RenderRouteResult extends RenderResult {
  router: typeof appRouter
}

function createAppMemoryRouter(initialPath: string): typeof appRouter {
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] })
  }) as unknown as typeof appRouter
}

export function renderRoute(path = '/'): RenderRouteResult {
  const router = createAppMemoryRouter(path)
  const result = render(
    <ThemeProvider defaultTheme="system" storageKey="developer-toolbox-theme">
      <SettingsProvider>
        <UpdaterProvider>
          <RouterProvider router={router} />
        </UpdaterProvider>
      </SettingsProvider>
    </ThemeProvider>
  )
  return { ...result, router }
}
