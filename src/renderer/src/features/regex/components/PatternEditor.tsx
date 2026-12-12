import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { Annotation, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  placeholder as cmPlaceholder
} from '@codemirror/view'
import { createRegexCmTheme } from '../cm-theme'
import { tokenizeRegexPattern } from '../parser'
import type { RegexToken, SourceSpan } from '../types'

export interface PatternEditorHandle {
  insertAtCursor: (snippet: string) => void
  focus: () => void
}

export interface PatternEditorProps {
  value: string
  onChange: (next: string) => void
  hoveredSpan?: SourceSpan | null
  activeStepSpan?: SourceSpan | null
  errorOffset?: number
  placeholder?: string
  id?: string
}

interface HighlightState {
  hoveredSpan: SourceSpan | null
  activeStepSpan: SourceSpan | null
  errorOffset: number | undefined
}

const externalSyncAnnotation = Annotation.define<boolean>()
const setHighlightEffect = StateEffect.define<HighlightState>()

function tokenClassName(token: RegexToken): string | null {
  switch (token.kind) {
    case 'charClass':
      return 'rd-tok-charclass'
    case 'escape':
      return 'rd-tok-escape'
    case 'quantifier':
      return 'rd-tok-quantifier'
    case 'anchor':
      return 'rd-tok-anchor'
    case 'alternation':
      return 'rd-tok-alternation'
    case 'dot':
      return 'rd-tok-dot'
    case 'error':
      return 'rd-tok-error'
    case 'group': {
      if (token.groupIndex !== undefined && token.groupIndex >= 1) {
        const slot = ((token.groupIndex - 1) % 5) + 1
        return `rd-g${slot}`
      }
      return 'rd-tok-group'
    }
    case 'literal':
      return null
  }
}

function buildPatternDecorations(pattern: string, highlight: HighlightState): DecorationSet {
  const docLen = pattern.length
  if (docLen === 0) {
    return Decoration.none
  }

  const ranges: ReturnType<ReturnType<typeof Decoration.mark>['range']>[] = []
  const tokens = tokenizeRegexPattern(pattern)

  for (const token of tokens) {
    const from = Math.max(0, Math.min(docLen, token.start))
    const to = Math.max(0, Math.min(docLen, token.end))
    if (to <= from) continue
    const cls = tokenClassName(token)
    if (cls) {
      ranges.push(Decoration.mark({ class: cls }).range(from, to))
    }
  }

  if (highlight.hoveredSpan) {
    const from = Math.max(0, Math.min(docLen, highlight.hoveredSpan.start))
    const to = Math.max(0, Math.min(docLen, highlight.hoveredSpan.end))
    if (to > from) {
      ranges.push(Decoration.mark({ class: 'rd-tok-hover' }).range(from, to))
    }
  }

  if (highlight.activeStepSpan) {
    const from = Math.max(0, Math.min(docLen, highlight.activeStepSpan.start))
    const to = Math.max(0, Math.min(docLen, highlight.activeStepSpan.end))
    if (to > from) {
      ranges.push(Decoration.mark({ class: 'rd-tok-active-step' }).range(from, to))
    }
  }

  if (
    highlight.errorOffset !== undefined &&
    highlight.errorOffset >= 0 &&
    highlight.errorOffset < docLen
  ) {
    const from = highlight.errorOffset
    const to = Math.min(docLen, from + 1)
    if (to > from) {
      ranges.push(Decoration.mark({ class: 'rd-tok-error' }).range(from, to))
    }
  }

  return Decoration.set(ranges, true)
}

function createPatternDecorationsExtension(initialHighlight: HighlightState): Extension {
  const highlightStateField = StateField.define<HighlightState>({
    create: () => initialHighlight,
    update: (value, tr) => {
      for (const effect of tr.effects) {
        if (effect.is(setHighlightEffect)) {
          return effect.value
        }
      }
      return value
    }
  })

  const decorationField = StateField.define<DecorationSet>({
    create: (state) => buildPatternDecorations(state.doc.toString(), initialHighlight),
    update: (decorations, tr) => {
      const highlightChanged = tr.effects.some((e) => e.is(setHighlightEffect))
      if (!tr.docChanged && !highlightChanged) {
        return decorations
      }
      const nextHighlight = tr.state.field(highlightStateField)
      return buildPatternDecorations(tr.state.doc.toString(), nextHighlight)
    },
    provide: (field) => EditorView.decorations.from(field)
  })

  return [highlightStateField, decorationField]
}

const singleLineFilter = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged) return tr
  let hasNewline = false
  const sanitizedChanges: { from: number; to: number; insert: string }[] = []
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const text = inserted.toString()
    if (/[\r\n]/.test(text)) {
      hasNewline = true
    }
    sanitizedChanges.push({
      from: fromA,
      to: toA,
      insert: text.replace(/[\r\n]+/g, '')
    })
  })
  if (!hasNewline) return tr
  return {
    changes: sanitizedChanges,
    scrollIntoView: tr.scrollIntoView
  }
})

export const PatternEditor = forwardRef<PatternEditorHandle, PatternEditorProps>(
  function PatternEditor(
    {
      value,
      onChange,
      hoveredSpan = null,
      activeStepSpan = null,
      errorOffset,
      placeholder = 'Enter regular expression...',
      id
    },
    ref
  ): React.JSX.Element {
    const hostRef = useRef<HTMLDivElement | null>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    const initialPropsRef = useRef({
      value,
      hoveredSpan,
      activeStepSpan,
      errorOffset,
      placeholder,
      id
    })

    useEffect(() => {
      const host = hostRef.current
      if (!host) return

      const initial = initialPropsRef.current
      const state = EditorState.create({
        doc: initial.value,
        extensions: [
          createRegexCmTheme({ singleLine: true }),
          cmPlaceholder(initial.placeholder),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          singleLineFilter,
          EditorView.contentAttributes.of({
            'aria-label': 'Regular expression pattern',
            spellcheck: 'false',
            autocorrect: 'off',
            autocapitalize: 'off',
            ...(initial.id ? { id: initial.id } : {})
          }),
          createPatternDecorationsExtension({
            hoveredSpan: initial.hoveredSpan ?? null,
            activeStepSpan: initial.activeStepSpan ?? null,
            errorOffset: initial.errorOffset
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
        view.destroy()
        viewRef.current = null
      }
    }, [])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      const currentDoc = view.state.doc.toString()
      if (currentDoc !== value) {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: value },
          annotations: externalSyncAnnotation.of(true)
        })
      }
    }, [value])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: setHighlightEffect.of({
          hoveredSpan: hoveredSpan ?? null,
          activeStepSpan: activeStepSpan ?? null,
          errorOffset
        })
      })
    }, [hoveredSpan, activeStepSpan, errorOffset])

    useImperativeHandle(
      ref,
      () => ({
        insertAtCursor: (snippet: string): void => {
          const view = viewRef.current
          if (!view) return
          const clean = snippet.replace(/[\r\n]+/g, '')
          const { from, to } = view.state.selection.main
          view.dispatch({
            changes: { from, to, insert: clean },
            selection: { anchor: from + clean.length }
          })
          view.focus()
        },
        focus: (): void => {
          viewRef.current?.focus()
        }
      }),
      []
    )

    return <div ref={hostRef} className="min-w-0 flex-1" />
  }
)
