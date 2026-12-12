export type ColorSchemeMode = 'light' | 'dark'

export type ColorSchemeFilter = 'all' | ColorSchemeMode

export type EditorFontSize = 12 | 13 | 14 | 16

export type EditorTabWidth = 2 | 4

export interface ColorSchemePalette {
  background: string
  foreground: string
  red: string
  green: string
  yellow: string
  blue: string
  magenta: string
  cyan: string
}

export interface ColorScheme {
  id: string
  name: string
  mode: ColorSchemeMode
  palette: ColorSchemePalette
}

export interface AppSettings {
  colorSchemeId: string
  editorFontSize: EditorFontSize
  tabWidth: EditorTabWidth
  lastLightSchemeId?: string
  lastDarkSchemeId?: string
}
