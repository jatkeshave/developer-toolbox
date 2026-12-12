import { createContext, useContext } from 'react'
import {
  COLOR_SCHEMES,
  DEFAULT_DARK_SCHEME_ID,
  DEFAULT_LIGHT_SCHEME_ID,
  getColorSchemeById,
  getContrastForeground
} from './color-schemes'
import type { AppSettings, ColorScheme, EditorFontSize, EditorTabWidth } from './types'

export const SETTINGS_STORAGE_KEY = 'developer-toolbox-settings'

const VALID_FONT_SIZES = new Set<EditorFontSize>([12, 13, 14, 16])
const VALID_TAB_WIDTHS = new Set<EditorTabWidth>([2, 4])
const VALID_SCHEME_IDS = new Set<string>(COLOR_SCHEMES.map((s) => s.id))

export interface SettingsContextValue {
  colorSchemeId: string
  colorScheme: ColorScheme
  editorFontSize: EditorFontSize
  tabWidth: EditorTabWidth
  setColorSchemeId: (id: string) => void
  setEditorFontSize: (size: EditorFontSize) => void
  setTabWidth: (width: EditorTabWidth) => void
  toggleColorSchemeMode: () => void
}

const defaultColorScheme = getColorSchemeById(DEFAULT_LIGHT_SCHEME_ID)

const defaultContextValue: SettingsContextValue = {
  colorSchemeId: defaultColorScheme.id,
  colorScheme: defaultColorScheme,
  editorFontSize: 13,
  tabWidth: 2,
  setColorSchemeId: () => undefined,
  setEditorFontSize: () => undefined,
  setTabWidth: () => undefined,
  toggleColorSchemeMode: () => undefined
}

export const SettingsProviderContext = createContext<SettingsContextValue>(defaultContextValue)

export function useSettings(): SettingsContextValue {
  return useContext(SettingsProviderContext)
}

export function parseStoredSettings(raw: string | null, prefersDark = false): AppSettings {
  const fallbackSchemeId = prefersDark ? DEFAULT_DARK_SCHEME_ID : DEFAULT_LIGHT_SCHEME_ID
  const defaults: AppSettings = {
    colorSchemeId: fallbackSchemeId,
    editorFontSize: 13,
    tabWidth: 2,
    lastLightSchemeId: DEFAULT_LIGHT_SCHEME_ID,
    lastDarkSchemeId: DEFAULT_DARK_SCHEME_ID
  }

  if (!raw) {
    return defaults
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      return defaults
    }

    const record = parsed as Record<string, unknown>

    const colorSchemeId =
      typeof record.colorSchemeId === 'string' && VALID_SCHEME_IDS.has(record.colorSchemeId)
        ? record.colorSchemeId
        : defaults.colorSchemeId

    const editorFontSize =
      typeof record.editorFontSize === 'number' &&
      VALID_FONT_SIZES.has(record.editorFontSize as EditorFontSize)
        ? (record.editorFontSize as EditorFontSize)
        : defaults.editorFontSize

    const tabWidth =
      typeof record.tabWidth === 'number' && VALID_TAB_WIDTHS.has(record.tabWidth as EditorTabWidth)
        ? (record.tabWidth as EditorTabWidth)
        : defaults.tabWidth

    const activeScheme = getColorSchemeById(colorSchemeId)

    const lastLightSchemeId =
      typeof record.lastLightSchemeId === 'string' && VALID_SCHEME_IDS.has(record.lastLightSchemeId)
        ? record.lastLightSchemeId
        : activeScheme.mode === 'light'
          ? activeScheme.id
          : defaults.lastLightSchemeId

    const lastDarkSchemeId =
      typeof record.lastDarkSchemeId === 'string' && VALID_SCHEME_IDS.has(record.lastDarkSchemeId)
        ? record.lastDarkSchemeId
        : activeScheme.mode === 'dark'
          ? activeScheme.id
          : defaults.lastDarkSchemeId

    return {
      colorSchemeId: activeScheme.id,
      editorFontSize,
      tabWidth,
      lastLightSchemeId,
      lastDarkSchemeId
    }
  } catch {
    return defaults
  }
}

export function applySettingsCssVariables(
  root: HTMLElement,
  scheme: ColorScheme,
  editorFontSize: EditorFontSize,
  tabWidth: EditorTabWidth
): void {
  const p = scheme.palette
  const style = root.style

  style.setProperty('--dt-scheme-bg', p.background)
  style.setProperty('--dt-scheme-fg', p.foreground)
  style.setProperty('--dt-scheme-red', p.red)
  style.setProperty('--dt-scheme-green', p.green)
  style.setProperty('--dt-scheme-yellow', p.yellow)
  style.setProperty('--dt-scheme-blue', p.blue)
  style.setProperty('--dt-scheme-magenta', p.magenta)
  style.setProperty('--dt-scheme-cyan', p.cyan)

  style.setProperty('--dt-editor-font-size', `${editorFontSize}px`)
  style.setProperty('--dt-tab-width', `${tabWidth}`)

  const cardSurface = `color-mix(in oklab, ${p.background} 96%, ${p.foreground} 4%)`
  const mutedSurface = `color-mix(in oklab, ${p.background} 91%, ${p.foreground} 9%)`
  const borderColor = `color-mix(in oklab, ${p.foreground} 14%, ${p.background} 86%)`
  const ringColor = `color-mix(in oklab, ${p.blue} 55%, ${p.foreground} 45%)`
  const primaryFg = getContrastForeground(p.blue)

  style.setProperty('--background', p.background)
  style.setProperty('--foreground', p.foreground)
  style.setProperty('--card', cardSurface)
  style.setProperty('--popover', cardSurface)
  style.setProperty('--card-foreground', p.foreground)
  style.setProperty('--popover-foreground', p.foreground)

  style.setProperty('--sidebar', `color-mix(in oklab, ${p.background} 95%, ${p.foreground} 5%)`)
  style.setProperty('--sidebar-foreground', p.foreground)
  style.setProperty('--sidebar-accent', `color-mix(in oklab, ${p.background} 89%, ${p.blue} 11%)`)
  style.setProperty('--sidebar-accent-foreground', p.foreground)
  style.setProperty('--sidebar-border', borderColor)
  style.setProperty('--sidebar-primary', p.blue)
  style.setProperty('--sidebar-primary-foreground', primaryFg)
  style.setProperty('--sidebar-ring', ringColor)

  style.setProperty('--muted', mutedSurface)
  style.setProperty('--accent', mutedSurface)
  style.setProperty(
    '--muted-foreground',
    `color-mix(in oklab, ${p.foreground} 66%, ${p.background} 34%)`
  )
  style.setProperty('--accent-foreground', p.foreground)
  style.setProperty('--secondary', `color-mix(in oklab, ${p.background} 88%, ${p.foreground} 12%)`)
  style.setProperty('--secondary-foreground', p.foreground)

  style.setProperty('--border', borderColor)
  style.setProperty('--input', `color-mix(in oklab, ${p.foreground} 16%, ${p.background} 84%)`)
  style.setProperty('--primary', p.blue)
  style.setProperty('--primary-foreground', primaryFg)
  style.setProperty('--ring', ringColor)
  style.setProperty('--destructive', p.red)
  style.setProperty('--destructive-foreground', getContrastForeground(p.red))
}
