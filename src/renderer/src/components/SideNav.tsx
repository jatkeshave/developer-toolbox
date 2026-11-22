import { Link, useRouterState } from '@tanstack/react-router'
import { navTree, type NavTreeNode } from '@renderer/router'
import { cn } from '@renderer/shadcn/lib/utils'

interface SideNavItemProps {
  node: NavTreeNode
  currentPathname: string
  depth?: number
}

function SideNavItem({ node, currentPathname, depth = 0 }: SideNavItemProps): React.JSX.Element {
  const Icon = node.meta.icon
  const isActive =
    node.fullPath === '/'
      ? currentPathname === '/'
      : currentPathname === node.fullPath || currentPathname.startsWith(`${node.fullPath}/`)
  const isDisabled = Boolean(node.meta.disabled)

  const itemClasses = cn(
    'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
    depth > 0 && 'pl-7 text-xs',
    isDisabled
      ? 'cursor-not-allowed text-muted-foreground/50 opacity-60'
      : isActive
        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
  )

  const content = (
    <>
      {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
      <span className="flex-1 truncate">{node.meta.label}</span>
      {node.meta.badge !== undefined ? (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {node.meta.badge}
        </span>
      ) : null}
    </>
  )

  return (
    <li>
      {isDisabled ? (
        <span aria-disabled="true" title={node.meta.description} className={itemClasses}>
          {content}
        </span>
      ) : (
        <Link to={node.fullPath} title={node.meta.description} className={itemClasses}>
          {content}
        </Link>
      )}
      {node.children.length > 0 ? (
        <ul className="mt-1 space-y-1">
          {node.children.map((child) => (
            <SideNavItem
              key={child.id}
              node={child}
              currentPathname={currentPathname}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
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

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'flex h-full w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground',
        className
      )}
    >
      <div className="mb-4 px-3 py-1.5">
        <h1 className="text-sm font-semibold tracking-tight">Developer Toolbox</h1>
      </div>
      <nav className="flex-1 overflow-y-auto">
        <ul className="space-y-1">
          {items.map((node) => (
            <SideNavItem key={node.id} node={node} currentPathname={pathname} />
          ))}
        </ul>
      </nav>
    </aside>
  )
}
