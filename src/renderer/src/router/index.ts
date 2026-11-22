import { createHashHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from '@renderer/routeTree.gen'
import { buildNavTree } from './nav-tree'
import type { NavBuildOptions, NavTreeNode } from './types'

export const router = createRouter({
  routeTree,
  history: createHashHistory()
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export function getNavTree(options?: NavBuildOptions): NavTreeNode[] {
  return buildNavTree(routeTree, options)
}

export const navTree: NavTreeNode[] = getNavTree()

export { routeTree, buildNavTree }
export type { NavBuildOptions, NavSourceRoute, NavTreeNode, RouteNavMeta } from './types'
