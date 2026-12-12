import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

const MONO_FONT_FAMILY =
  'ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace'

export function createRegexCmTheme(options?: { singleLine?: boolean }): Extension {
  const singleLine = options?.singleLine ?? false

  return EditorView.theme({
    '&': {
      color: 'var(--foreground)',
      backgroundColor: 'transparent',
      fontSize: 'var(--dt-editor-font-size, 13px)',
      fontFamily: MONO_FONT_FAMILY,
      tabSize: 'var(--dt-tab-width, 2)',
      ...(singleLine ? { flex: '1 1 auto', minWidth: 0 } : {})
    },
    '&.cm-focused': {
      outline: 'none'
    },
    '.cm-scroller': {
      fontFamily: MONO_FONT_FAMILY,
      lineHeight: singleLine ? '1.5' : '1.7',
      ...(singleLine
        ? {
            overflowX: 'auto',
            overflowY: 'hidden'
          }
        : {
            minHeight: '9rem',
            maxHeight: '20rem',
            overflow: 'auto'
          })
    },
    '.cm-content': {
      caretColor: 'var(--primary)',
      fontFamily: MONO_FONT_FAMILY,
      padding: singleLine ? '0' : '0.5rem 0',
      ...(singleLine ? { minHeight: 'auto' } : { minHeight: '9rem' })
    },
    '.cm-line': {
      padding: singleLine ? '0' : '0 0.25rem'
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--primary)',
      borderLeftWidth: '2px'
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'color-mix(in oklab, var(--primary) 22%, transparent)'
    },
    '.cm-placeholder': {
      color: 'var(--muted-foreground)',
      fontStyle: 'normal'
    }
  })
}
