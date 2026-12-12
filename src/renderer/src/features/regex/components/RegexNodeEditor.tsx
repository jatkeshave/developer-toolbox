import { useMemo, useState } from 'react'
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Input } from '@renderer/shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/shadcn/ui/select'
import { findAstNodeById, parseRegexAst } from '../parser'
import { insertAstSibling, removeAstNode, serializeRegexAst, updateAstNode } from '../serializer'
import type {
  RegexAstNode,
  RegexGroupKind,
  RegexQuantifierKind,
  RegexQuantifierMode,
  SourceSpan
} from '../types'

export interface RegexNodeEditorProps {
  pattern: string
  onChangePattern: (nextPattern: string) => void
  hoveredNodeId?: string | null
  activeNodeId?: string | null
  onHoverNode?: (nodeId: string | null, span?: SourceSpan | null) => void
  onSelectNode?: (nodeId: string, span: SourceSpan) => void
}

interface RegexFlowNodeData extends Record<string, unknown> {
  label: string
  sublabel: string
  accent: string
  span: SourceSpan
  isHovered: boolean
  isActive: boolean
  isSelected: boolean
}

type RegexFlowNodeType = Node<RegexFlowNodeData, 'regexNode'>

const GROUP_SCHEME_COLORS = [
  'var(--dt-scheme-green)',
  'var(--dt-scheme-blue)',
  'var(--dt-scheme-yellow)',
  'var(--dt-scheme-magenta)',
  'var(--dt-scheme-red)'
] as const

function groupAccentColor(index?: number): string {
  if (!index || index < 1) return 'var(--dt-scheme-blue)'
  return GROUP_SCHEME_COLORS[(index - 1) % GROUP_SCHEME_COLORS.length]
}

function nodeAccentColor(node: RegexAstNode): string {
  switch (node.type) {
    case 'charClass':
      return 'var(--dt-scheme-yellow)'
    case 'escape':
    case 'dot':
      return 'var(--dt-scheme-cyan)'
    case 'anchor':
      return 'var(--dt-scheme-red)'
    case 'quantifier':
    case 'alternation':
      return 'var(--dt-scheme-magenta)'
    case 'group':
      return node.kind === 'capture' || node.kind === 'named'
        ? groupAccentColor(node.index)
        : 'var(--dt-scheme-cyan)'
    case 'literal':
    case 'sequence':
      return 'var(--border)'
  }
}

function nodeLabelAndSublabel(node: RegexAstNode): { label: string; sublabel: string } {
  switch (node.type) {
    case 'literal':
      return { label: node.raw || node.value, sublabel: 'Literal' }
    case 'charClass':
      return { label: node.raw, sublabel: node.negated ? 'Negated Class' : 'Char Class' }
    case 'escape':
      return { label: node.raw, sublabel: 'Escape' }
    case 'dot':
      return { label: '.', sublabel: 'Any Char' }
    case 'anchor':
      return { label: node.kind === 'start' ? '^' : '$', sublabel: 'Anchor' }
    case 'alternation':
      return { label: '|', sublabel: `${node.branches.length} Branches` }
    case 'group': {
      const label =
        node.kind === 'named'
          ? `(?<${node.name ?? ''}>)`
          : node.kind === 'capture'
            ? `Group #${node.index ?? ''}`
            : node.kind === 'inlineFlags'
              ? `(?${node.flags ?? ''})`
              : node.kind
      return { label, sublabel: 'Group' }
    }
    case 'quantifier': {
      const range =
        node.kind === 'range' ? `{${node.min},${node.max === null ? '' : node.max}}` : node.kind
      const suffix = node.mode === 'lazy' ? '?' : node.mode === 'possessive' ? '+' : ''
      return { label: `${range}${suffix}`, sublabel: `Quantifier (${node.mode})` }
    }
    case 'sequence':
      return { label: 'Sequence', sublabel: `${node.nodes.length} items` }
  }
}

function RegexFlowNode({ data }: NodeProps<RegexFlowNodeType>): React.JSX.Element {
  const borderColor = data.isActive
    ? 'var(--primary)'
    : data.isSelected
      ? 'var(--primary)'
      : data.isHovered
        ? data.accent
        : data.accent

  const bg = data.isActive
    ? 'color-mix(in oklab, var(--primary) 16%, var(--card))'
    : data.isSelected
      ? 'color-mix(in oklab, var(--primary) 10%, var(--card))'
      : data.isHovered
        ? `color-mix(in oklab, ${data.accent} 14%, var(--card))`
        : 'var(--card)'

  return (
    <div
      className="min-w-[124px] max-w-[180px] rounded-lg px-2.5 py-1.5 text-left transition-colors"
      style={{
        backgroundColor: bg,
        border: `${data.isActive || data.isSelected || data.isHovered ? '2px' : '1.5px'} solid ${borderColor}`,
        boxShadow:
          data.isActive || data.isSelected
            ? '0 0 0 2px color-mix(in oklab, var(--primary) 24%, transparent)'
            : undefined
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: borderColor, border: 'none', width: 6, height: 6 }}
      />
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {data.sublabel}
      </div>
      <div className="truncate font-mono text-xs font-semibold text-foreground">{data.label}</div>
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: borderColor, border: 'none', width: 6, height: 6 }}
      />
    </div>
  )
}

const nodeTypes: NodeTypes = {
  regexNode: RegexFlowNode
}

interface LayoutResult {
  nodes: RegexFlowNodeType[]
  edges: Edge[]
  width: number
  height: number
  entryIds: string[]
  exitIds: string[]
}

const NODE_WIDTH = 140
const NODE_HEIGHT = 50
const GAP_X = 36
const GAP_Y = 20

function offsetNodes(nodes: RegexFlowNodeType[], dx: number, dy: number): RegexFlowNodeType[] {
  return nodes.map((n) => ({
    ...n,
    position: { x: n.position.x + dx, y: n.position.y + dy }
  }))
}

interface HighlightFlags {
  hoveredNodeId: string | null
  activeNodeId: string | null
  selectedNodeId: string | null
}

function makeFlowNode(
  astNode: RegexAstNode,
  x: number,
  y: number,
  flags: HighlightFlags
): RegexFlowNodeType {
  const { label, sublabel } = nodeLabelAndSublabel(astNode)
  return {
    id: astNode.id,
    type: 'regexNode',
    position: { x, y },
    data: {
      label,
      sublabel,
      accent: nodeAccentColor(astNode),
      span: astNode.span,
      isHovered: flags.hoveredNodeId === astNode.id,
      isActive: flags.activeNodeId === astNode.id,
      isSelected: flags.selectedNodeId === astNode.id
    }
  }
}

function makeEdge(source: string, target: string, color = 'var(--muted-foreground)'): Edge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    type: 'smoothstep',
    style: { stroke: color, strokeWidth: 1.5 }
  }
}

function layoutFlowAst(astNode: RegexAstNode, flags: HighlightFlags): LayoutResult {
  switch (astNode.type) {
    case 'literal':
    case 'charClass':
    case 'escape':
    case 'dot':
    case 'anchor': {
      return {
        nodes: [makeFlowNode(astNode, 0, 0, flags)],
        edges: [],
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        entryIds: [astNode.id],
        exitIds: [astNode.id]
      }
    }

    case 'sequence': {
      if (astNode.nodes.length === 0) {
        return {
          nodes: [],
          edges: [],
          width: 0,
          height: NODE_HEIGHT,
          entryIds: [],
          exitIds: []
        }
      }
      const childLayouts = astNode.nodes.map((n) => layoutFlowAst(n, flags))
      const maxHeight = Math.max(...childLayouts.map((c) => c.height), NODE_HEIGHT)
      const nodes: RegexFlowNodeType[] = []
      const edges: Edge[] = []
      let cursorX = 0

      childLayouts.forEach((child, idx) => {
        const offsetY = (maxHeight - child.height) / 2
        nodes.push(...offsetNodes(child.nodes, cursorX, offsetY))
        edges.push(...child.edges)

        if (idx > 0) {
          const prev = childLayouts[idx - 1]
          for (const src of prev.exitIds) {
            for (const dst of child.entryIds) {
              edges.push(makeEdge(src, dst))
            }
          }
        }
        cursorX += Math.max(child.width, NODE_WIDTH) + GAP_X
      })

      return {
        nodes,
        edges,
        width: Math.max(0, cursorX - GAP_X),
        height: maxHeight,
        entryIds: childLayouts[0].entryIds,
        exitIds: childLayouts[childLayouts.length - 1].exitIds
      }
    }

    case 'alternation': {
      const branchLayouts = astNode.branches.map((b) => layoutFlowAst(b, flags))
      const totalBranchHeight =
        branchLayouts.reduce((sum, b) => sum + b.height, 0) +
        GAP_Y * Math.max(0, branchLayouts.length - 1)
      const totalHeight = Math.max(NODE_HEIGHT, totalBranchHeight)
      const hubY = (totalHeight - NODE_HEIGHT) / 2
      const hubNode = makeFlowNode(astNode, 0, hubY, flags)

      const nodes: RegexFlowNodeType[] = [hubNode]
      const edges: Edge[] = []
      const branchX = NODE_WIDTH + GAP_X
      let cursorY = 0
      let maxBranchW = 0
      const exitIds: string[] = []

      for (const branch of branchLayouts) {
        nodes.push(...offsetNodes(branch.nodes, branchX, cursorY))
        edges.push(...branch.edges)
        for (const entry of branch.entryIds) {
          edges.push(makeEdge(astNode.id, entry, 'var(--dt-scheme-magenta)'))
        }
        if (branch.exitIds.length > 0) {
          exitIds.push(...branch.exitIds)
        } else {
          exitIds.push(astNode.id)
        }
        maxBranchW = Math.max(maxBranchW, branch.width)
        cursorY += branch.height + GAP_Y
      }

      return {
        nodes,
        edges,
        width: branchX + maxBranchW,
        height: totalHeight,
        entryIds: [astNode.id],
        exitIds
      }
    }

    case 'group': {
      const bodyLayout = layoutFlowAst(astNode.body, flags)
      const totalHeight = Math.max(NODE_HEIGHT, bodyLayout.height)
      const headY = (totalHeight - NODE_HEIGHT) / 2
      const bodyY = (totalHeight - bodyLayout.height) / 2
      const headNode = makeFlowNode(astNode, 0, headY, flags)
      const bodyX = NODE_WIDTH + GAP_X
      const accent = nodeAccentColor(astNode)

      const nodes: RegexFlowNodeType[] = [headNode, ...offsetNodes(bodyLayout.nodes, bodyX, bodyY)]
      const edges: Edge[] = [...bodyLayout.edges]
      for (const entry of bodyLayout.entryIds) {
        edges.push(makeEdge(astNode.id, entry, accent))
      }

      return {
        nodes,
        edges,
        width: bodyLayout.nodes.length > 0 ? bodyX + bodyLayout.width : NODE_WIDTH,
        height: totalHeight,
        entryIds: [astNode.id],
        exitIds: bodyLayout.exitIds.length > 0 ? bodyLayout.exitIds : [astNode.id]
      }
    }

    case 'quantifier': {
      const childLayout = layoutFlowAst(astNode.child, flags)
      const totalHeight = Math.max(NODE_HEIGHT, childLayout.height)
      const headY = (totalHeight - NODE_HEIGHT) / 2
      const childY = (totalHeight - childLayout.height) / 2
      const headNode = makeFlowNode(astNode, 0, headY, flags)
      const childX = NODE_WIDTH + GAP_X

      const nodes: RegexFlowNodeType[] = [
        headNode,
        ...offsetNodes(childLayout.nodes, childX, childY)
      ]
      const edges: Edge[] = [...childLayout.edges]
      for (const entry of childLayout.entryIds) {
        edges.push(makeEdge(astNode.id, entry, 'var(--dt-scheme-magenta)'))
      }

      return {
        nodes,
        edges,
        width: childLayout.nodes.length > 0 ? childX + childLayout.width : NODE_WIDTH,
        height: totalHeight,
        entryIds: [astNode.id],
        exitIds: childLayout.exitIds.length > 0 ? childLayout.exitIds : [astNode.id]
      }
    }
  }
}

type TokenPresetKind = 'literal' | 'digit' | 'charClass' | 'group'

function createPresetAstNode(kind: TokenPresetKind): RegexAstNode {
  const uid = `new-${Date.now()}`
  const span = { start: 0, end: 0 }
  switch (kind) {
    case 'literal':
      return { id: uid, span, type: 'literal', raw: 'abc', value: 'abc' }
    case 'digit':
      return { id: uid, span, type: 'escape', raw: '\\d', code: 'd' }
    case 'charClass':
      return { id: uid, span, type: 'charClass', raw: '[a-z]', negated: false, body: 'a-z' }
    case 'group':
      return {
        id: uid,
        span,
        type: 'group',
        raw: '(\\w+)',
        kind: 'capture',
        index: 1,
        body: {
          id: `${uid}-q`,
          span,
          type: 'quantifier',
          raw: '\\w+',
          kind: '+',
          min: 1,
          max: null,
          mode: 'greedy',
          child: { id: `${uid}-e`, span, type: 'escape', raw: '\\w', code: 'w' }
        }
      }
  }
}

export function RegexNodeEditor({
  pattern,
  onChangePattern,
  hoveredNodeId = null,
  activeNodeId = null,
  onHoverNode,
  onSelectNode
}: RegexNodeEditorProps): React.JSX.Element {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

  const ast = useMemo(() => parseRegexAst(pattern), [pattern])

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) return null
    return findAstNodeById(ast, selectedNodeId)
  }, [ast, selectedNodeId])

  const { nodes, edges } = useMemo(() => {
    if (!pattern.trim()) {
      return { nodes: [] as RegexFlowNodeType[], edges: [] as Edge[] }
    }
    const layout = layoutFlowAst(ast, {
      hoveredNodeId,
      activeNodeId,
      selectedNodeId: selectedNode?.id ?? null
    })
    return {
      nodes: offsetNodes(layout.nodes, 24, 24),
      edges: layout.edges
    }
  }, [ast, pattern, hoveredNodeId, activeNodeId, selectedNode?.id])

  const commitAst = (nextAst: RegexAstNode): void => {
    onChangePattern(serializeRegexAst(nextAst))
  }

  const handleInsertAfter = (preset: TokenPresetKind): void => {
    const newNode = createPresetAstNode(preset)
    if (selectedNode) {
      commitAst(insertAstSibling(ast, selectedNode.id, newNode, 'after'))
      return
    }
    if (ast.type === 'sequence') {
      commitAst({ ...ast, nodes: [...ast.nodes, newNode] })
      return
    }
    commitAst(insertAstSibling(ast, ast.id, newNode, 'after'))
  }

  const handleDeleteSelected = (): void => {
    if (!selectedNode) return
    commitAst(removeAstNode(ast, selectedNode.id))
    setSelectedNodeId(null)
  }

  return (
    <div className="w-full rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 bg-muted/30">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            NODE EDITOR
          </span>
          <span className="text-[11px] text-muted-foreground">
            · Click a node to edit or insert tokens
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => handleInsertAfter('literal')}
          >
            <PlusIcon className="size-3" />
            Literal
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => handleInsertAfter('digit')}
          >
            <PlusIcon className="size-3" />
            \d
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => handleInsertAfter('charClass')}
          >
            <PlusIcon className="size-3" />
            [a-z]
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => handleInsertAfter('group')}
          >
            <PlusIcon className="size-3" />
            (group)
          </Button>
        </div>
      </div>

      <div className="rd-flow-canvas h-[300px] w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          nodesDraggable={false}
          nodesConnectable={false}
          onNodeMouseEnter={(_e, node) => {
            onHoverNode?.(node.id, node.data.span)
          }}
          onNodeMouseLeave={() => {
            onHoverNode?.(null, null)
          }}
          onNodeClick={(_e, node) => {
            setSelectedNodeId(node.id)
            onSelectNode?.(node.id, node.data.span)
          }}
          onPaneClick={() => {
            setSelectedNodeId(null)
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={16} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      <div className="border-t border-border bg-muted/20 px-4 py-2.5">
        {!selectedNode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Select any node in the graph to inspect or edit its regex properties, or use{' '}
              <span className="font-mono text-foreground">+ Literal / \d / [a-z] / (group)</span>{' '}
              above to append tokens.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="outline" className="font-mono text-[11px]">
              {selectedNode.type}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">
              [{selectedNode.span.start}, {selectedNode.span.end})
            </span>

            {selectedNode.type === 'literal' ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Value:</span>
                <Input
                  value={selectedNode.value}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'literal' ? { ...n, value: nextVal, raw: nextVal } : n
                      )
                    )
                  }}
                  className="h-7 w-36 font-mono text-xs"
                />
              </div>
            ) : null}

            {selectedNode.type === 'charClass' ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Body:</span>
                <Input
                  value={selectedNode.body}
                  onChange={(e) => {
                    const nextBody = e.target.value
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'charClass' ? { ...n, body: nextBody } : n
                      )
                    )
                  }}
                  className="h-7 w-36 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant={selectedNode.negated ? 'default' : 'outline'}
                  size="xs"
                  onClick={() => {
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'charClass' ? { ...n, negated: !n.negated } : n
                      )
                    )
                  }}
                >
                  {selectedNode.negated ? '[^] Negated' : '[] Positive'}
                </Button>
              </div>
            ) : null}

            {selectedNode.type === 'escape' ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Escape \</span>
                <Input
                  value={selectedNode.code}
                  onChange={(e) => {
                    const nextCode = e.target.value
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'escape' ? { ...n, code: nextCode } : n
                      )
                    )
                  }}
                  className="h-7 w-24 font-mono text-xs"
                />
              </div>
            ) : null}

            {selectedNode.type === 'anchor' ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Anchor:</span>
                <Select
                  value={selectedNode.kind}
                  onValueChange={(val) => {
                    if (val !== 'start' && val !== 'end') return
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'anchor' ? { ...n, kind: val } : n
                      )
                    )
                  }}
                >
                  <SelectTrigger size="sm" className="w-28 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="start">^ Start</SelectItem>
                    <SelectItem value="end">$ End</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {selectedNode.type === 'group' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Kind:</span>
                <Select
                  value={selectedNode.kind}
                  onValueChange={(val) => {
                    if (!val) return
                    const nextKind = val as RegexGroupKind
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'group'
                          ? {
                              ...n,
                              kind: nextKind,
                              name: nextKind === 'named' ? (n.name ?? 'group') : n.name
                            }
                          : n
                      )
                    )
                  }}
                >
                  <SelectTrigger size="sm" className="w-40 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="capture">capture (...)</SelectItem>
                    <SelectItem value="named">named (?&lt;name&gt;...)</SelectItem>
                    <SelectItem value="nonCapture">nonCapture (?:...)</SelectItem>
                    <SelectItem value="lookahead">lookahead (?=...)</SelectItem>
                    <SelectItem value="negativeLookahead">negLookahead (?!...)</SelectItem>
                    <SelectItem value="lookbehind">lookbehind (?&lt;=...)</SelectItem>
                    <SelectItem value="negativeLookbehind">negLookbehind (?&lt;!...)</SelectItem>
                    <SelectItem value="atomic">atomic (?&gt;...)</SelectItem>
                  </SelectContent>
                </Select>
                {selectedNode.kind === 'named' ? (
                  <Input
                    value={selectedNode.name ?? ''}
                    placeholder="group_name"
                    onChange={(e) => {
                      const nextName = e.target.value
                      commitAst(
                        updateAstNode(ast, selectedNode.id, (n) =>
                          n.type === 'group' ? { ...n, name: nextName } : n
                        )
                      )
                    }}
                    className="h-7 w-28 font-mono text-xs"
                  />
                ) : null}
              </div>
            ) : null}

            {selectedNode.type === 'quantifier' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Select
                  value={selectedNode.kind}
                  onValueChange={(val) => {
                    if (!val) return
                    const nextKind = val as RegexQuantifierKind
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) => {
                        if (n.type !== 'quantifier') return n
                        if (nextKind === '*') return { ...n, kind: '*', min: 0, max: null }
                        if (nextKind === '+') return { ...n, kind: '+', min: 1, max: null }
                        if (nextKind === '?') return { ...n, kind: '?', min: 0, max: 1 }
                        return { ...n, kind: 'range', min: n.min, max: n.max }
                      })
                    )
                  }}
                >
                  <SelectTrigger size="sm" className="w-24 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="*">* (0+)</SelectItem>
                    <SelectItem value="+">+ (1+)</SelectItem>
                    <SelectItem value="?">? (0..1)</SelectItem>
                    <SelectItem value="range">{'{m,n}'}</SelectItem>
                  </SelectContent>
                </Select>

                {selectedNode.kind === 'range' ? (
                  <>
                    <Input
                      type="number"
                      min={0}
                      value={selectedNode.min}
                      onChange={(e) => {
                        const min = Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0)
                        commitAst(
                          updateAstNode(ast, selectedNode.id, (n) =>
                            n.type === 'quantifier' ? { ...n, min } : n
                          )
                        )
                      }}
                      className="h-7 w-16 font-mono text-xs"
                      aria-label="Minimum repetitions"
                    />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="∞"
                      value={selectedNode.max === null ? '' : selectedNode.max}
                      onChange={(e) => {
                        const rawMax = e.target.value.trim()
                        const max =
                          rawMax === '' ? null : Math.max(0, Number.parseInt(rawMax, 10) || 0)
                        commitAst(
                          updateAstNode(ast, selectedNode.id, (n) =>
                            n.type === 'quantifier' ? { ...n, max } : n
                          )
                        )
                      }}
                      className="h-7 w-16 font-mono text-xs"
                      aria-label="Maximum repetitions"
                    />
                  </>
                ) : null}

                <Select
                  value={selectedNode.mode}
                  onValueChange={(val) => {
                    if (!val) return
                    const nextMode = val as RegexQuantifierMode
                    commitAst(
                      updateAstNode(ast, selectedNode.id, (n) =>
                        n.type === 'quantifier' ? { ...n, mode: nextMode } : n
                      )
                    )
                  }}
                >
                  <SelectTrigger size="sm" className="w-28 font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="greedy">greedy</SelectItem>
                    <SelectItem value="lazy">lazy (?)</SelectItem>
                    <SelectItem value="possessive">possessive (+)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="ml-auto flex items-center gap-1.5">
              <Button type="button" variant="destructive" size="xs" onClick={handleDeleteSelected}>
                <Trash2Icon className="size-3" />
                Delete Node
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
