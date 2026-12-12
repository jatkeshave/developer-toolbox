import type { ComponentType } from 'react'

export interface RouteNavMeta {
  label: string
  icon?: ComponentType<{ className?: string }>
  visible?: boolean
  disabled?: boolean
  badge?: string | number
  description?: string
  category?: 'data' | 'security' | 'design'
  order?: number
}

export interface NavTreeNode {
  id: string
  path: string
  fullPath: string
  meta: RouteNavMeta
  children: NavTreeNode[]
}

export interface NavBuildOptions {
  includeHidden?: boolean
}

export interface NavSourceRoute {
  id?: string
  path?: string
  fullPath?: string
  to?: string
  options?: {
    staticData?: {
      nav?: RouteNavMeta
    }
  }
  children?: unknown
}

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    nav?: RouteNavMeta
  }
}
