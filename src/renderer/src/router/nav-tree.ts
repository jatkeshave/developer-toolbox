import type { NavBuildOptions, NavSourceRoute, NavTreeNode } from './types'

function getChildRoutes(route: NavSourceRoute): NavSourceRoute[] {
  const { children } = route
  if (!children) return []
  if (Array.isArray(children)) {
    return children as NavSourceRoute[]
  }
  if (typeof children === 'object') {
    return Object.values(children as Record<string, NavSourceRoute>)
  }
  return []
}

function sortNavNodes(nodes: NavTreeNode[]): NavTreeNode[] {
  return [...nodes].sort(
    (a, b) => (a.meta.order ?? Number.MAX_SAFE_INTEGER) - (b.meta.order ?? Number.MAX_SAFE_INTEGER)
  )
}

function collectNavNodes(route: NavSourceRoute, options: NavBuildOptions): NavTreeNode[] {
  const includeHidden = options.includeHidden ?? false
  const nodes: NavTreeNode[] = []

  for (const child of getChildRoutes(route)) {
    const navMeta = child.options?.staticData?.nav
    if (navMeta) {
      if (!includeHidden && navMeta.visible === false) {
        continue
      }

      const fullPath = child.fullPath ?? child.to ?? child.path ?? '/'
      nodes.push({
        id: child.id ?? fullPath,
        path: child.path ?? fullPath,
        fullPath,
        meta: navMeta,
        children: collectNavNodes(child, options)
      })
    } else {
      // Promote nav-annotated descendants from wrapper/layout routes
      nodes.push(...collectNavNodes(child, options))
    }
  }

  return sortNavNodes(nodes)
}

/**
 * Builds a sorted, visibility-filtered navigation tree from a TanStack Router routeTree.
 */
export function buildNavTree(
  rootRoute: NavSourceRoute,
  options: NavBuildOptions = {}
): NavTreeNode[] {
  return collectNavNodes(rootRoute, options)
}
