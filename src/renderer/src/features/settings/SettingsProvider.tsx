import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTheme } from '@renderer/components/theme-context'
import {
  DEFAULT_DARK_SCHEME_ID,
  DEFAULT_LIGHT_SCHEME_ID,
  getColorSchemeById
} from './color-schemes'
import {
  applySettingsCssVariables,
  parseStoredSettings,
  SETTINGS_STORAGE_KEY,
  SettingsProviderContext
} from './settings-context'
import type { AppSettings, EditorFontSize, EditorTabWidth } from './types'

interface SettingsProviderProps {
  children: React.ReactNode
}

function getInitialSettings(): AppSettings {
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  const raw =
    typeof window !== 'undefined' ? window.localStorage.getItem(SETTINGS_STORAGE_KEY) : null
  return parseStoredSettings(raw, prefersDark)
}

export function SettingsProvider({ children }: SettingsProviderProps): React.JSX.Element {
  const { setTheme } = useTheme()
  const [settings, setSettings] = useState<AppSettings>(getInitialSettings)

  const colorScheme = useMemo(
    () => getColorSchemeById(settings.colorSchemeId),
    [settings.colorSchemeId]
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    if (typeof window === 'undefined') return
    applySettingsCssVariables(
      window.document.documentElement,
      colorScheme,
      settings.editorFontSize,
      settings.tabWidth
    )
    setTheme(colorScheme.mode)
  }, [colorScheme, settings.editorFontSize, settings.tabWidth, setTheme])

  const setColorSchemeId = useCallback(
    (id: string): void => {
      const nextScheme = getColorSchemeById(id)
      setSettings((prev) => ({
        ...prev,
        colorSchemeId: nextScheme.id,
        lastLightSchemeId:
          nextScheme.mode === 'light'
            ? nextScheme.id
            : (prev.lastLightSchemeId ?? DEFAULT_LIGHT_SCHEME_ID),
        lastDarkSchemeId:
          nextScheme.mode === 'dark'
            ? nextScheme.id
            : (prev.lastDarkSchemeId ?? DEFAULT_DARK_SCHEME_ID)
      }))
      setTheme(nextScheme.mode)
    },
    [setTheme]
  )

  const setEditorFontSize = useCallback((size: EditorFontSize): void => {
    setSettings((prev) => ({ ...prev, editorFontSize: size }))
  }, [])

  const setTabWidth = useCallback((width: EditorTabWidth): void => {
    setSettings((prev) => ({ ...prev, tabWidth: width }))
  }, [])

  const toggleColorSchemeMode = useCallback((): void => {
    const targetId =
      colorScheme.mode === 'dark'
        ? (settings.lastLightSchemeId ?? DEFAULT_LIGHT_SCHEME_ID)
        : (settings.lastDarkSchemeId ?? DEFAULT_DARK_SCHEME_ID)
    const nextScheme = getColorSchemeById(targetId)
    setSettings((prev) => ({
      ...prev,
      colorSchemeId: nextScheme.id,
      lastLightSchemeId:
        nextScheme.mode === 'light'
          ? nextScheme.id
          : (prev.lastLightSchemeId ?? DEFAULT_LIGHT_SCHEME_ID),
      lastDarkSchemeId:
        nextScheme.mode === 'dark'
          ? nextScheme.id
          : (prev.lastDarkSchemeId ?? DEFAULT_DARK_SCHEME_ID)
    }))
    setTheme(nextScheme.mode)
  }, [colorScheme.mode, settings.lastDarkSchemeId, settings.lastLightSchemeId, setTheme])

  const value = useMemo(
    () => ({
      colorSchemeId: colorScheme.id,
      colorScheme,
      editorFontSize: settings.editorFontSize,
      tabWidth: settings.tabWidth,
      setColorSchemeId,
      setEditorFontSize,
      setTabWidth,
      toggleColorSchemeMode
    }),
    [
      colorScheme,
      settings.editorFontSize,
      settings.tabWidth,
      setColorSchemeId,
      setEditorFontSize,
      setTabWidth,
      toggleColorSchemeMode
    ]
  )

  return (
    <SettingsProviderContext.Provider value={value}>{children}</SettingsProviderContext.Provider>
  )
}
