import { useEffect, useRef, useState } from 'react'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import {
  Annotation,
  EditorState,
  type Range,
  StateEffect,
  StateField,
  type Extension
} from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  keymap,
  placeholder as cmPlaceholder
} from '@codemirror/view'
import { CheckIcon, ClipboardPasteIcon, CopyIcon } from 'lucide-react'
import { Button } from '@renderer/shadcn/ui/button'
import { createRegexCmTheme } from '../cm-theme'
import type { DebugStep, RegexGroupDef, RegexMatch } from '../types'

export interface HighlightedTestStringProps {
  input: string
  matches: RegexMatch[]
  groupDefs: RegexGroupDef[]
  activeStep?: DebugStep | null
  selectedMatchIndex?: number | null
  onChange: (next: string) => void
  onResetSample: () => void
  onClear: () => void
}

interface TestOverlayState {
  matches: RegexMatch[]
  activeStep: DebugStep | null
  selectedMatchIndex: number | null
}

const LEGEND_COLORS = [
  'var(--dt-scheme-green)',
  'var(--dt-scheme-blue)',
  'var(--dt-scheme-yellow)',
  'var(--dt-scheme-magenta)',
  'var(--dt-scheme-red)'
] as const

const externalSyncAnnotation = Annotation.define<boolean>()
const setOverlayEffect = StateEffect.define<TestOverlayState>()

class DebugCursorWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'rd-debug-cursor'
    span.setAttribute('aria-hidden', 'true')
    return span
  }

  eq(): boolean {
    return true
  }

  ignoreEvent(): boolean {
    return true
  }
}

const debugCursorWidget = new DebugCursorWidget()

function groupClassName(index: number): string {
  const slot = ((Math.max(1, index) - 1) % 5) + 1
  return `rd-g${slot}`
}

function buildTestDecorations(docLen: number, overlay: TestOverlayState): DecorationSet {
  const ranges: Range<Decoration>[] = []

  for (const match of overlay.matches) {
    const from = Math.max(0, Math.min(docLen, match.start))
    const to = Math.max(0, Math.min(docLen, match.end))
    if (to > from) {
      const cls =
        overlay.selectedMatchIndex !== null && match.index === overlay.selectedMatchIndex
          ? 'rd-match-span rd-match-selected'
          : 'rd-match-span'
      ranges.push(Decoration.mark({ class: cls }).range(from, to))
    }

    for (const group of match.groups) {
      if (group.start >= 0 && group.end > group.start) {
        const gFrom = Math.max(0, Math.min(docLen, group.start))
        const gTo = Math.max(0, Math.min(docLen, group.end))
        if (gTo > gFrom) {
          ranges.push(Decoration.mark({ class: groupClassName(group.index) }).range(gFrom, gTo))
        }
      }
    }
  }

  if (overlay.activeStep) {
    const stepFrom = Math.max(0, Math.min(docLen, overlay.activeStep.start))
    const stepTo = Math.max(0, Math.min(docLen, overlay.activeStep.end))
    if (stepTo > stepFrom) {
      ranges.push(Decoration.mark({ class: 'rd-debug-span' }).range(stepFrom, stepTo))
    }
    ranges.push(Decoration.widget({ widget: debugCursorWidget, side: 1 }).range(stepTo))
  }

  return Decoration.set(ranges, true)
}

function createTestDecorationsExtension(initialOverlay: TestOverlayState): Extension {
  const overlayField = StateField.define<TestOverlayState>({
    create: () => initialOverlay,
    update: (value, tr) => {
      for (const effect of tr.effects) {
        if (effect.is(setOverlayEffect)) {
          return effect.value
        }
      }
      return value
    }
  })

  const decorationField = StateField.define<DecorationSet>({
    create: (state) => buildTestDecorations(state.doc.length, initialOverlay),
    update: (decorations, tr) => {
      const overlayChanged = tr.effects.some((e) => e.is(setOverlayEffect))
      if (!tr.docChanged && !overlayChanged) {
        return decorations
      }
      const nextOverlay = tr.state.field(overlayField)
      return buildTestDecorations(tr.state.doc.length, nextOverlay)
    },
    provide: (field) => EditorView.decorations.from(field)
  })

  return [overlayField, decorationField]
}

export function HighlightedTestString({
  input,
  matches,
  groupDefs,
  activeStep = null,
  selectedMatchIndex = null,
  onChange,
  onResetSample,
  onClear
}: HighlightedTestStringProps): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const onChangeRef = useRef(onChange)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const initialPropsRef = useRef({
    input,
    matches,
    activeStep,
    selectedMatchIndex
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const initial = initialPropsRef.current
    const state = EditorState.create({
      doc: initial.input,
      extensions: [
        createRegexCmTheme({ singleLine: false }),
        cmPlaceholder('Enter or paste test string...'),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': 'Test string input',
          spellcheck: 'false'
        }),
        createTestDecorationsExtension({
          matches: initial.matches,
          activeStep: initial.activeStep ?? null,
          selectedMatchIndex: initial.selectedMatchIndex ?? null
        }),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return
          const isExternal = update.transactions.some((t) => t.annotation(externalSyncAnnotation))
          if (!isExternal) {
            onChangeRef.current(update.state.doc.toString())
          }
        })
      ]
    })

    const view = new EditorView({ state, parent: host })
    viewRef.current = view

    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (currentDoc !== input) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: input },
        annotations: externalSyncAnnotation.of(true)
      })
    }
  }, [input])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: setOverlayEffect.of({
        matches,
        activeStep: activeStep ?? null,
        selectedMatchIndex: selectedMatchIndex ?? null
      })
    })
  }, [matches, activeStep, selectedMatchIndex])

  const handlePaste = async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        onChange(text)
      }
    } catch {
      // Clipboard read may be denied by permissions
    }
  }

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(input)
      setCopied(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
      }, 1500)
    } catch {
      // Clipboard write may be denied
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5 bg-muted/30">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            TEST STRING
          </span>
          <span className="text-xs text-muted-foreground">· {input.length} chars</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="xs" onClick={handlePaste}>
            <ClipboardPasteIcon className="size-3" />
            Paste
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={handleCopy}>
            {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={onResetSample}>
            Sample
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={onClear}>
            Clear
          </Button>
        </div>
      </div>

      <div className="px-3 py-2">
        <div ref={hostRef} className="w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-2 text-[11px] text-muted-foreground bg-muted/20">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: 'var(--primary)' }} />
          Full Match
        </span>
        {groupDefs.map((group) => {
          const color = LEGEND_COLORS[(group.index - 1) % LEGEND_COLORS.length]
          return (
            <span key={group.index} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: color }} />
              Group {group.index}
              {group.name ? `: ${group.name}` : ''}
            </span>
          )
        })}
        {activeStep ? (
          <span className="inline-flex items-center gap-1.5 ml-auto">
            <span
              className="size-2 rounded-full"
              style={{ background: 'var(--dt-scheme-yellow)' }}
            />
            Step #{activeStep.step} (pos {activeStep.end})
          </span>
        ) : null}
      </div>
    </div>
  )
}
