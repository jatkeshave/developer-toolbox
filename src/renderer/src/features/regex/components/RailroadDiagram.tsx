import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckIcon, CopyIcon, Maximize2Icon } from 'lucide-react'
import { Button } from '@renderer/shadcn/ui/button'
import { parseRegexAst } from '../parser'
import type { RegexAstNode, RegexGroupDef, SourceSpan } from '../types'

export interface RailroadDiagramProps {
  pattern: string
  groupDefs: RegexGroupDef[]
  hoveredNodeId?: string | null
  activeNodeId?: string | null
  onHoverNode?: (nodeId: string | null, span?: SourceSpan | null) => void
  onSelectNode?: (nodeId: string, span: SourceSpan) => void
}

interface RenderContext {
  hoveredNodeId: string | null
  activeNodeId: string | null
  onHoverNode?: (nodeId: string | null, span?: SourceSpan | null) => void
  onSelectNode?: (nodeId: string, span: SourceSpan) => void
}

interface LayoutNode {
  width: number
  height: number
  entryY: number
  render: (x: number, y: number, ctx: RenderContext) => React.ReactNode
}

type PillVariant = 'literal' | 'charClass' | 'escape' | 'dot' | 'anchor'

const GROUP_SCHEME_COLORS = [
  'var(--dt-scheme-green)',
  'var(--dt-scheme-blue)',
  'var(--dt-scheme-yellow)',
  'var(--dt-scheme-magenta)',
  'var(--dt-scheme-red)'
] as const

function groupSchemeColor(index?: number): string {
  if (!index || index < 1) return 'var(--dt-scheme-blue)'
  return GROUP_SCHEME_COLORS[(index - 1) % GROUP_SCHEME_COLORS.length]
}

function pillAccentColor(variant: PillVariant): string | null {
  switch (variant) {
    case 'charClass':
      return 'var(--dt-scheme-yellow)'
    case 'escape':
    case 'dot':
      return 'var(--dt-scheme-cyan)'
    case 'anchor':
      return 'var(--dt-scheme-red)'
    case 'literal':
      return null
  }
}

function measureLabelWidth(text: string, minWidth = 42): number {
  return Math.max(minWidth, Math.min(200, text.length * 7.2 + 20))
}

function truncateLabel(text: string, maxChars = 24): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars - 1)}…`
}

interface KeyCounter {
  current: number
}

function nextKey(counter: KeyCounter, prefix: string): string {
  counter.current += 1
  return `${prefix}-${counter.current}`
}

function interactionProps(
  node: RegexAstNode,
  ctx: RenderContext
): {
  onPointerEnter: (e: React.PointerEvent<SVGGElement>) => void
  onPointerLeave: (e: React.PointerEvent<SVGGElement>) => void
  onClick: (e: React.MouseEvent<SVGGElement>) => void
  style: React.CSSProperties
} {
  return {
    onPointerEnter: (e: React.PointerEvent<SVGGElement>): void => {
      e.stopPropagation()
      ctx.onHoverNode?.(node.id, node.span)
    },
    onPointerLeave: (e: React.PointerEvent<SVGGElement>): void => {
      e.stopPropagation()
      ctx.onHoverNode?.(null, null)
    },
    onClick: (e: React.MouseEvent<SVGGElement>): void => {
      e.stopPropagation()
      ctx.onSelectNode?.(node.id, node.span)
    },
    style: { cursor: ctx.onSelectNode || ctx.onHoverNode ? 'pointer' : 'default' }
  }
}

function layoutPill(
  node: RegexAstNode,
  label: string,
  counter: KeyCounter,
  variant: PillVariant = 'literal'
): LayoutNode {
  const display = truncateLabel(label)
  const width = measureLabelWidth(display)
  const height = 28
  const entryY = 14
  const key = nextKey(counter, 'pill')
  const isAnchor = variant === 'anchor'
  const accent = pillAccentColor(variant)

  return {
    width,
    height,
    entryY,
    render: (x, y, ctx) => {
      const isActive = ctx.activeNodeId === node.id
      const isHovered = ctx.hoveredNodeId === node.id
      const stroke = isActive
        ? 'var(--primary)'
        : isHovered
          ? (accent ?? 'var(--primary)')
          : (accent ?? 'var(--border)')
      const fill = isActive
        ? 'color-mix(in oklab, var(--primary) 18%, var(--card))'
        : isHovered && accent
          ? `color-mix(in oklab, ${accent} 16%, var(--card))`
          : accent
            ? `color-mix(in oklab, ${accent} 9%, var(--card))`
            : 'var(--card)'

      return (
        <g key={key} {...interactionProps(node, ctx)}>
          <rect
            x={x}
            y={y}
            width={width}
            height={height}
            rx={isAnchor ? 14 : 6}
            fill={fill}
            stroke={stroke}
            strokeWidth={isActive || isHovered ? 2.25 : 1.5}
          />
          <text
            x={x + width / 2}
            y={y + 18}
            textAnchor="middle"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontSize={11}
            fill="var(--foreground)"
          >
            {display}
          </text>
        </g>
      )
    }
  }
}

function layoutGroupNode(
  node: Extract<RegexAstNode, { type: 'group' }>,
  counter: KeyCounter,
  optionalSuffix = false
): LayoutNode {
  const inner = layoutAstNode(node.body, counter)
  const padX = 12
  const padTop = 20
  const padBottom = 10
  const baseLabel =
    node.kind === 'named'
      ? (node.name ?? `#${node.index}`)
      : node.kind === 'capture'
        ? `group #${node.index}`
        : node.kind === 'nonCapture'
          ? 'non-capture'
          : node.kind === 'inlineFlags'
            ? `(?${node.flags ?? ''})`
            : node.kind
  const label = optionalSuffix ? `${baseLabel}?` : baseLabel

  const minLabelWidth = measureLabelWidth(label, 0)
  const width = Math.max(inner.width + padX * 2, minLabelWidth + 12)
  const height = inner.height + padTop + padBottom
  const entryY = padTop + inner.entryY
  const isCapture = node.kind === 'named' || node.kind === 'capture'
  const baseStroke = isCapture ? groupSchemeColor(node.index) : 'var(--dt-scheme-cyan)'
  const key = nextKey(counter, 'grp')

  return {
    width,
    height,
    entryY,
    render: (x, y, ctx) => {
      const isActive = ctx.activeNodeId === node.id
      const isHovered = ctx.hoveredNodeId === node.id
      const stroke = isActive ? 'var(--primary)' : baseStroke
      const fill = isActive
        ? 'color-mix(in oklab, var(--primary) 10%, transparent)'
        : isHovered
          ? `color-mix(in oklab, ${baseStroke} 10%, transparent)`
          : 'none'

      return (
        <g key={key} {...interactionProps(node, ctx)}>
          <rect
            x={x}
            y={y}
            width={width}
            height={height}
            rx={8}
            fill={fill}
            stroke={stroke}
            strokeOpacity={isCapture || isActive || isHovered ? 1 : 0.7}
            strokeDasharray="4 3"
            strokeWidth={isActive || isHovered ? 2.25 : 1.5}
          />
          <text
            x={x + 8}
            y={y + 13}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontSize={10}
            fontWeight={600}
            fill={stroke}
          >
            {truncateLabel(label, 18)}
          </text>
          <line
            x1={x}
            y1={y + entryY}
            x2={x + (width - inner.width) / 2}
            y2={y + entryY}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.55}
            strokeWidth={1.5}
          />
          <line
            x1={x + (width + inner.width) / 2}
            y1={y + entryY}
            x2={x + width}
            y2={y + entryY}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.55}
            strokeWidth={1.5}
          />
          {inner.render(x + (width - inner.width) / 2, y + padTop, ctx)}
        </g>
      )
    }
  }
}

function layoutAstNode(node: RegexAstNode, counter: KeyCounter): LayoutNode {
  switch (node.type) {
    case 'literal':
      return layoutPill(node, node.raw, counter, 'literal')
    case 'dot':
      return layoutPill(node, 'any char (.)', counter, 'dot')
    case 'charClass':
      return layoutPill(node, node.raw, counter, 'charClass')
    case 'escape':
      return layoutPill(node, node.raw, counter, 'escape')
    case 'anchor':
      return layoutPill(node, node.kind === 'start' ? '^ start' : '$ end', counter, 'anchor')

    case 'sequence': {
      if (node.nodes.length === 0) {
        return layoutPill(node, 'ε', counter, 'anchor')
      }
      const children = node.nodes.map((n) => layoutAstNode(n, counter))
      const gap = 14
      const width = children.reduce((sum, c) => sum + c.width, 0) + gap * (children.length - 1)
      const maxAbove = Math.max(...children.map((c) => c.entryY))
      const maxBelow = Math.max(...children.map((c) => c.height - c.entryY))
      const height = maxAbove + maxBelow
      const entryY = maxAbove
      const key = nextKey(counter, 'seq')

      return {
        width,
        height,
        entryY,
        render: (x, y, ctx) => {
          let cursorX = x
          const elements: React.ReactNode[] = []
          children.forEach((child, idx) => {
            const childY = y + entryY - child.entryY
            elements.push(child.render(cursorX, childY, ctx))
            if (idx < children.length - 1) {
              const lineY = y + entryY
              elements.push(
                <line
                  key={`${key}-conn-${idx}`}
                  x1={cursorX + child.width}
                  y1={lineY}
                  x2={cursorX + child.width + gap}
                  y2={lineY}
                  stroke="var(--muted-foreground)"
                  strokeOpacity={0.55}
                  strokeWidth={1.5}
                />
              )
            }
            cursorX += child.width + gap
          })
          return <g key={key}>{elements}</g>
        }
      }
    }

    case 'alternation': {
      const branches = node.branches.map((b) => layoutAstNode(b, counter))
      const padX = 20
      const gapY = 12
      const maxBranchW = Math.max(...branches.map((b) => b.width))
      const width = maxBranchW + padX * 2
      const totalHeight =
        branches.reduce((sum, b) => sum + b.height, 0) + gapY * Math.max(0, branches.length - 1)
      const entryY = branches[0].entryY
      const key = nextKey(counter, 'alt')

      return {
        width,
        height: totalHeight,
        entryY,
        render: (x, y, ctx) => {
          let cursorY = y
          const mainY = y + entryY
          const elements: React.ReactNode[] = []
          branches.forEach((branch, idx) => {
            const branchX = x + (width - branch.width) / 2
            const branchTrackY = cursorY + branch.entryY
            elements.push(
              <path
                key={`${key}-l-${idx}`}
                d={`M ${x} ${mainY} C ${x + 12} ${mainY}, ${branchX - 12} ${branchTrackY}, ${branchX} ${branchTrackY}`}
                fill="none"
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={1.5}
              />
            )
            elements.push(
              <path
                key={`${key}-r-${idx}`}
                d={`M ${branchX + branch.width} ${branchTrackY} C ${branchX + branch.width + 12} ${branchTrackY}, ${x + width - 12} ${mainY}, ${x + width} ${mainY}`}
                fill="none"
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={1.5}
              />
            )
            elements.push(branch.render(branchX, cursorY, ctx))
            cursorY += branch.height + gapY
          })
          return (
            <g key={key} {...interactionProps(node, ctx)}>
              {elements}
            </g>
          )
        }
      }
    }

    case 'group':
      return layoutGroupNode(node, counter)

    case 'quantifier': {
      const isOptionalGroup =
        node.kind === '?' && node.min === 0 && node.max === 1 && node.child.type === 'group'
      const inner = isOptionalGroup
        ? layoutGroupNode(node.child as Extract<RegexAstNode, { type: 'group' }>, counter, true)
        : layoutAstNode(node.child, counter)
      const isOptional = node.min === 0
      const isRepeating = node.max === null || node.max > 1
      const padX = 14
      const loopTop = isRepeating ? 16 : 0
      const bypassBottom = isOptional ? 20 : 0
      const width = inner.width + padX * 2
      const height = inner.height + loopTop + bypassBottom
      const entryY = loopTop + inner.entryY
      const key = nextKey(counter, 'quant')

      const badge =
        node.kind === 'range'
          ? `{${node.min}${node.max === null ? ',' : node.max === node.min ? '' : `,${node.max}`}}`
          : node.kind

      return {
        width,
        height,
        entryY,
        render: (x, y, ctx) => {
          const trackY = y + entryY
          const innerX = x + padX
          const innerY = y + loopTop
          const isActive = ctx.activeNodeId === node.id
          const isHovered = ctx.hoveredNodeId === node.id
          const quantColor = isActive ? 'var(--primary)' : 'var(--dt-scheme-magenta)'

          return (
            <g key={key} {...interactionProps(node, ctx)}>
              <line
                x1={x}
                y1={trackY}
                x2={innerX}
                y2={trackY}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={1.5}
              />
              <line
                x1={innerX + inner.width}
                y1={trackY}
                x2={x + width}
                y2={trackY}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={1.5}
              />
              {isOptional ? (
                <path
                  d={`M ${x + 2} ${trackY} Q ${x + 10} ${y + height - 6} ${x + 22} ${y + height - 6} L ${x + width - 22} ${y + height - 6} Q ${x + width - 10} ${y + height - 6} ${x + width - 2} ${trackY}`}
                  fill="none"
                  stroke={isHovered || isActive ? quantColor : 'var(--muted-foreground)'}
                  strokeOpacity={isHovered || isActive ? 0.9 : 0.55}
                  strokeWidth={isHovered || isActive ? 2 : 1.5}
                />
              ) : null}
              {isRepeating ? (
                <g>
                  <path
                    d={`M ${innerX + inner.width} ${trackY} Q ${innerX + inner.width + 8} ${y + 6} ${innerX + inner.width - 6} ${y + 6} L ${innerX + 6} ${y + 6} Q ${innerX - 8} ${y + 6} ${innerX} ${trackY}`}
                    fill="none"
                    stroke={quantColor}
                    strokeWidth={isHovered || isActive ? 2 : 1.4}
                  />
                  <text
                    x={x + width / 2}
                    y={y + 11}
                    textAnchor="middle"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fontSize={9}
                    fontWeight={600}
                    fill={quantColor}
                  >
                    {badge}
                    {node.mode === 'lazy' ? '?' : node.mode === 'possessive' ? '+' : ''}
                  </text>
                </g>
              ) : null}
              {inner.render(innerX, innerY, ctx)}
            </g>
          )
        }
      }
    }
  }
}

export function RailroadDiagram({
  pattern,
  groupDefs,
  hoveredNodeId = null,
  activeNodeId = null,
  onHoverNode,
  onSelectNode
}: RailroadDiagramProps): React.JSX.Element {
  const [zoom, setZoom] = useState<number>(100)
  const [panState, setPanState] = useState<{ pattern: string; x: number; y: number }>({
    pattern,
    x: 0,
    y: 0
  })
  const [copiedSvg, setCopiedSvg] = useState(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

  useEffect(() => {
    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const pan = panState.pattern === pattern ? { x: panState.x, y: panState.y } : { x: 0, y: 0 }

  const diagram = useMemo(() => {
    if (!pattern.trim()) return null
    const counter: KeyCounter = { current: 0 }
    const ast = parseRegexAst(pattern)
    return layoutAstNode(ast, counter)
  }, [pattern])

  const padX = 24
  const padY = 16
  const svgWidth = diagram ? Math.max(360, diagram.width + padX * 2) : 360
  const svgHeight = diagram ? Math.max(120, diagram.height + padY * 2) : 120
  const startX = diagram ? (svgWidth - diagram.width) / 2 : 0
  const trackY = diagram ? padY + diagram.entryY : 60

  const handleZoomOut = (): void => {
    setZoom((z) => Math.max(50, z - 25))
  }

  const handleZoomIn = (): void => {
    setZoom((z) => Math.min(200, z + 25))
  }

  const handleFit = (): void => {
    const containerWidth = containerRef.current?.clientWidth ?? svgWidth
    const available = Math.max(100, containerWidth - 24)
    const computed = Math.round((available / svgWidth) * 100)
    setZoom(Math.max(50, Math.min(200, computed)))
    setPanState({ pattern, x: 0, y: 0 })
  }

  const handleReset = (): void => {
    setZoom(100)
    setPanState({ pattern, x: 0, y: 0 })
  }

  const handleCopySvg = async (): Promise<void> => {
    const svgEl = svgRef.current
    if (!svgEl) return
    try {
      const serializer = new XMLSerializer()
      const markup = serializer.serializeToString(svgEl)
      await navigator.clipboard.writeText(markup)
      setCopiedSvg(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedSvg(false)
      }, 1500)
    } catch {
      // Clipboard write may be denied
    }
  }

  const renderCtx: RenderContext = {
    hoveredNodeId,
    activeNodeId,
    onHoverNode,
    onSelectNode
  }

  return (
    <div className="w-full rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 bg-muted/30">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            RAILROAD DIAGRAM
          </span>
          <span className="text-[11px] text-muted-foreground">· Drag to pan · Click node</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label="Zoom out"
            onClick={handleZoomOut}
            disabled={zoom <= 50}
          >
            -
          </Button>
          <span className="px-1.5 font-mono text-[11px] font-medium text-muted-foreground">
            {zoom}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label="Zoom in"
            onClick={handleZoomIn}
            disabled={zoom >= 200}
          >
            +
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={handleFit} disabled={!diagram}>
            <Maximize2Icon className="size-3" />
            Fit
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={handleReset}>
            Reset
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleCopySvg}
            disabled={!diagram}
          >
            {copiedSvg ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
            {copiedSvg ? 'Copied' : 'Copy SVG'}
          </Button>
        </div>
      </div>

      {!diagram ? (
        <div className="p-4 text-xs text-muted-foreground bg-muted/20">
          Enter a regular expression pattern to visualize its syntax railroad diagram.
        </div>
      ) : (
        <div
          ref={containerRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            dragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              originX: pan.x,
              originY: pan.y
            }
          }}
          onPointerMove={(e) => {
            if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return
            setPanState({
              pattern,
              x: dragRef.current.originX + (e.clientX - dragRef.current.startX),
              y: dragRef.current.originY + (e.clientY - dragRef.current.startY)
            })
          }}
          onPointerUp={(e) => {
            if (dragRef.current?.pointerId === e.pointerId) {
              dragRef.current = null
            }
          }}
          onPointerCancel={(e) => {
            if (dragRef.current?.pointerId === e.pointerId) {
              dragRef.current = null
            }
          }}
          className="p-3 bg-muted/20 overflow-hidden cursor-grab active:cursor-grabbing select-none"
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`,
              transformOrigin: 'center center'
            }}
          >
            <svg
              ref={svgRef}
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              role="img"
              aria-label={`Regex railroad diagram (${groupDefs.length} capture ${groupDefs.length === 1 ? 'group' : 'groups'})`}
              className="mx-auto block max-w-full"
            >
              <line
                x1={12}
                y1={trackY}
                x2={startX}
                y2={trackY}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={2}
              />
              <line
                x1={startX + diagram.width}
                y1={trackY}
                x2={svgWidth - 12}
                y2={trackY}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={2}
              />
              <circle cx={12} cy={trackY} r={4.5} fill="var(--primary)" />
              <circle cx={svgWidth - 12} cy={trackY} r={4.5} fill="var(--primary)" />
              {diagram.render(startX, padY, renderCtx)}
            </svg>
          </div>
        </div>
      )}
    </div>
  )
}
