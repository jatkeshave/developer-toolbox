import { useMemo, useState } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Search, X } from 'lucide-react'
import { navTree, type NavTreeNode } from '@renderer/router'
import { cn } from '@renderer/shadcn/lib/utils'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

type ToolFilterCategory = 'all' | 'data' | 'security' | 'design'

const TOOL_FILTER_CATEGORIES: ReadonlyArray<{ id: ToolFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'data', label: 'Data' },
  { id: 'security', label: 'Security' },
  { id: 'design', label: 'Design' }
]

interface SideNavLinkProps {
  node: NavTreeNode
  currentPathname: string
  compact?: boolean
}

function SideNavLink({
  node,
  currentPathname,
  compact = false
}: SideNavLinkProps): React.JSX.Element {
  const Icon = node.meta.icon
  const isActive =
    node.fullPath === '/'
      ? currentPathname === '/'
      : currentPathname === node.fullPath || currentPathname.startsWith(`${node.fullPath}/`)
  const isDisabled = Boolean(node.meta.disabled)

  const itemClasses = cn(
    'flex w-full items-center gap-2.5 rounded-md text-sm font-medium transition-colors',
    compact ? 'px-2 py-1.5' : 'px-3 py-2',
    isDisabled
      ? 'cursor-not-allowed text-muted-foreground/50 opacity-60'
      : isActive
        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
  )

  const content = (
    <>
      {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
      <span className="flex-1 truncate">{node.meta.label}</span>
      {node.meta.badge !== undefined ? (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {node.meta.badge}
        </span>
      ) : null}
    </>
  )

  if (isDisabled) {
    return (
      <span aria-disabled="true" title={node.meta.description} className={itemClasses}>
        {content}
      </span>
    )
  }

  return (
    <Link to={node.fullPath} title={node.meta.description} className={itemClasses}>
      {content}
    </Link>
  )
}

interface SideNavProps {
  items?: NavTreeNode[]
  className?: string
}

export function SideNav({ items = navTree, className }: SideNavProps): React.JSX.Element {
  const pathname = useRouterState({
    select: (state) => state.location.pathname
  })
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<ToolFilterCategory>('all')

  const mainSectionNodes = useMemo(
    () => items.filter((node) => node.fullPath !== '/tools'),
    [items]
  )

  const toolNodes = useMemo(
    () => items.find((node) => node.fullPath === '/tools')?.children ?? [],
    [items]
  )

  const filteredTools = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase()
    return toolNodes.filter((node) => {
      if (activeCategory !== 'all' && node.meta.category !== activeCategory) {
        return false
      }
      if (!normalizedQuery) {
        return true
      }
      const labelMatch = node.meta.label.toLowerCase().includes(normalizedQuery)
      const descMatch = node.meta.description?.toLowerCase().includes(normalizedQuery) ?? false
      return labelMatch || descMatch
    })
  }, [toolNodes, searchQuery, activeCategory])

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'flex h-full w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground',
        className
      )}
    >
      <div className="shrink-0 p-3 pb-2 sidenav-header-stack">
        <div className="px-1">
          <h1 className="text-sm font-semibold tracking-tight">Developer Toolbox</h1>
        </div>
        <nav aria-label="Main sections">
          <ul className="space-y-1">
            {mainSectionNodes.map((node) => (
              <li key={node.id}>
                <SideNavLink node={node} currentPathname={pathname} />
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="sidenav-tools-box">
        <div className="sidenav-tools-header">
          <p className="px-1 text-[11px] font-medium uppercase tracking-widest text-sidebar-foreground/70">
            Tools
          </p>
          <div className="sidenav-search-wrap">
            <Search className="sidenav-search-icon h-3.5 w-3.5" aria-hidden="true" />
            <input
              id="sidenav-search-input"
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search tools..."
              aria-label="Search tools"
              className="h-8 w-full rounded-md border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
            />
            {searchQuery ? (
              <button
                id="sidenav-search-clear"
                type="button"
                aria-label="Clear search"
                title="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter tools by category">
            {TOOL_FILTER_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                className="sidenav-filter-btn"
                data-filter={category.id}
                data-active={activeCategory === category.id ? 'true' : 'false'}
                onClick={() => setActiveCategory(category.id)}
              >
                {category.label}
              </button>
            ))}
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 overflow-hidden">
          <div className="sidenav-tools-scroll pr-2.5">
            {filteredTools.length > 0 ? (
              <ul id="sidenav-tools-list" className="space-y-1">
                {filteredTools.map((node) => (
                  <li
                    key={node.id}
                    data-tool-item=""
                    data-tool-name={node.meta.label}
                    data-tool-desc={node.meta.description ?? ''}
                    data-tool-category={node.meta.category ?? ''}
                  >
                    <SideNavLink node={node} currentPathname={pathname} compact />
                  </li>
                ))}
              </ul>
            ) : (
              <p id="sidenav-empty-state" className="px-2 py-2 text-xs text-muted-foreground">
                No matching tools found.
              </p>
            )}
          </div>
        </ScrollArea>
      </div>
    </aside>
  )
}
