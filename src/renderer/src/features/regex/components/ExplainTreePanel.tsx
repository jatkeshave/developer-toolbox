import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { ExplanationItem, SourceSpan } from '@renderer/features/regex/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

export interface ExplainTreePanelProps {
  items: ExplanationItem[]
  hoveredNodeId?: string | null
  activeNodeId?: string | null
  onHoverNode?: (nodeId: string | null, span?: SourceSpan | null) => void
  onSelectNode?: (nodeId: string, span: SourceSpan) => void
}

function groupPillClass(index: number): string {
  const slot = ((Math.max(1, index) - 1) % 5) + 1
  return `rd-g${slot}`
}

interface ExplainTreeNodeProps {
  item: ExplanationItem
  depth: number
  collapsedIds: Set<string>
  hoveredNodeId?: string | null
  activeNodeId?: string | null
  onToggleCollapse: (id: string) => void
  onHoverNode?: (nodeId: string | null, span?: SourceSpan | null) => void
  onSelectNode?: (nodeId: string, span: SourceSpan) => void
}

function ExplainTreeNode({
  item,
  depth,
  collapsedIds,
  hoveredNodeId,
  activeNodeId,
  onToggleCollapse,
  onHoverNode,
  onSelectNode
}: ExplainTreeNodeProps): React.JSX.Element {
  const hasChildren = Boolean(item.children && item.children.length > 0)
  const isCollapsed = collapsedIds.has(item.id)
  const isHighlighted = hoveredNodeId === item.id || activeNodeId === item.id

  return (
    <div className="space-y-1">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectNode?.(item.id, item.span)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelectNode?.(item.id, item.span)
          }
        }}
        onMouseEnter={() => onHoverNode?.(item.id, item.span)}
        onMouseLeave={() => onHoverNode?.(null, null)}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        className={cn(
          'rounded-lg border border-border py-2 pr-2.5 space-y-1 transition-colors cursor-pointer',
          isHighlighted ? 'border-primary bg-primary/10' : 'bg-card hover:bg-muted/40'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {hasChildren ? (
              <button
                type="button"
                aria-label={isCollapsed ? 'Expand node' : 'Collapse node'}
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleCollapse(item.id)
                }}
                className="inline-flex size-4 shrink-0 items-center justify-center rounded hover:bg-muted text-muted-foreground cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="inline-block size-4 shrink-0" />
            )}

            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground truncate max-w-[160px]">
              {item.raw}
            </code>

            <span className="font-medium text-foreground truncate">{item.title}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {item.groupIndex ? (
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 font-mono text-[10px]',
                  groupPillClass(item.groupIndex)
                )}
              >
                {item.groupName ?? `#${item.groupIndex}`}
              </span>
            ) : null}
            <span className="rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              [{item.span.start}, {item.span.end})
            </span>
          </div>
        </div>

        <p className="text-muted-foreground pl-5 leading-relaxed">{item.description}</p>
      </div>

      {hasChildren && !isCollapsed ? (
        <div className="space-y-1">
          {item.children?.map((child) => (
            <ExplainTreeNode
              key={child.id}
              item={child}
              depth={depth + 1}
              collapsedIds={collapsedIds}
              hoveredNodeId={hoveredNodeId}
              activeNodeId={activeNodeId}
              onToggleCollapse={onToggleCollapse}
              onHoverNode={onHoverNode}
              onSelectNode={onSelectNode}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function ExplainTreePanel({
  items,
  hoveredNodeId,
  activeNodeId,
  onHoverNode,
  onSelectNode
}: ExplainTreePanelProps): React.JSX.Element {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())

  const handleToggleCollapse = (id: string): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  return (
    <ScrollArea className="max-h-[460px] *:data-[slot=scroll-area-viewport]:max-h-[460px]">
      <div className="space-y-2 p-4 pr-4 text-xs">
        {items.length === 0 ? (
          <p className="text-muted-foreground">Enter a pattern to see its breakdown.</p>
        ) : (
          items.map((item) => (
            <ExplainTreeNode
              key={item.id}
              item={item}
              depth={0}
              collapsedIds={collapsedIds}
              hoveredNodeId={hoveredNodeId}
              activeNodeId={activeNodeId}
              onToggleCollapse={handleToggleCollapse}
              onHoverNode={onHoverNode}
              onSelectNode={onSelectNode}
            />
          ))
        )}
      </div>
    </ScrollArea>
  )
}
