import rawSchemes from './color-schemes.json'
import type { ColorScheme, ColorSchemeFilter } from './types'

export const DEFAULT_LIGHT_SCHEME_ID = 'catppuccin-latte'
export const DEFAULT_DARK_SCHEME_ID = 'tokyo-night'

export const COLOR_SCHEMES: readonly ColorScheme[] = rawSchemes as readonly ColorScheme[]

const SCHEME_MAP = new Map<string, ColorScheme>(COLOR_SCHEMES.map((scheme) => [scheme.id, scheme]))

export function computeRelativeLuminance(hex: string): number {
  const normalized = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return 0
  }
  const r = parseInt(normalized.slice(0, 2), 16) / 255
  const g = parseInt(normalized.slice(2, 4), 16) / 255
  const b = parseInt(normalized.slice(4, 6), 16) / 255

  const toLinear = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

export function getContrastForeground(hex: string): string {
  return computeRelativeLuminance(hex) > 0.179 ? '#090b0c' : '#ffffff'
}

export function getColorSchemeById(id: string): ColorScheme {
  const found = SCHEME_MAP.get(id)
  if (found) return found
  const fallback = SCHEME_MAP.get(DEFAULT_LIGHT_SCHEME_ID)
  if (fallback) return fallback
  return COLOR_SCHEMES[0]
}

export function filterColorSchemes(
  schemes: readonly ColorScheme[],
  query: string,
  filter: ColorSchemeFilter
): ColorScheme[] {
  const trimmedQuery = query.trim().toLowerCase()
  return schemes.filter((scheme) => {
    if (filter !== 'all' && scheme.mode !== filter) {
      return false
    }
    if (!trimmedQuery) {
      return true
    }
    return (
      scheme.name.toLowerCase().includes(trimmedQuery) ||
      scheme.id.toLowerCase().includes(trimmedQuery)
    )
  })
}
