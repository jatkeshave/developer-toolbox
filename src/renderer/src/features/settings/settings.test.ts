import { describe, expect, it } from 'vitest'
import {
  COLOR_SCHEMES,
  DEFAULT_DARK_SCHEME_ID,
  DEFAULT_LIGHT_SCHEME_ID,
  computeRelativeLuminance,
  filterColorSchemes,
  getColorSchemeById,
  getContrastForeground
} from './color-schemes'
import { parseStoredSettings } from './settings-context'

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/

const STITCH_SHOWCASE_NAMES = [
  'Catppuccin Latte',
  'GitHub Light',
  'Solarized Light',
  'One Half Light',
  'Atom One Light',
  'Rose Pine Dawn',
  'Dracula',
  'Tokyo Night',
  'Catppuccin Mocha'
]

describe('COLOR_SCHEMES catalog integrity', () => {
  it('contains a large catalog of schemes with unique kebab-case IDs and valid 7-char hex colors', () => {
    expect(COLOR_SCHEMES.length).toBeGreaterThan(400)

    const ids = new Set<string>()
    for (const scheme of COLOR_SCHEMES) {
      expect(scheme.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(ids.has(scheme.id)).toBe(false)
      ids.add(scheme.id)

      expect(scheme.name.trim().length).toBeGreaterThan(0)
      expect(scheme.mode === 'light' || scheme.mode === 'dark').toBe(true)

      for (const value of Object.values(scheme.palette)) {
        expect(value).toMatch(HEX_COLOR_RE)
      }
    }
  })

  it('includes all Stitch showcase schemes and exact Catppuccin Latte palette', () => {
    const names = new Set(COLOR_SCHEMES.map((s) => s.name))
    for (const showcaseName of STITCH_SHOWCASE_NAMES) {
      expect(names.has(showcaseName)).toBe(true)
    }

    const latte = getColorSchemeById(DEFAULT_LIGHT_SCHEME_ID)
    expect(latte.name).toBe('Catppuccin Latte')
    expect(latte.mode).toBe('light')
    expect(latte.palette).toEqual({
      background: '#eff1f5',
      foreground: '#4c4f69',
      red: '#d20f39',
      green: '#40a02b',
      yellow: '#df8e1d',
      blue: '#1e66f5',
      magenta: '#ea76cb',
      cyan: '#179299'
    })
  })
})

describe('luminance and contrast helpers', () => {
  it('computes relative luminance accurately for black, white, and mid-tones', () => {
    expect(computeRelativeLuminance('#000000')).toBeCloseTo(0, 5)
    expect(computeRelativeLuminance('#ffffff')).toBeCloseTo(1, 5)
    expect(computeRelativeLuminance('#eff1f5')).toBeGreaterThan(0.5)
    expect(computeRelativeLuminance('#1a1b26')).toBeLessThan(0.1)
  })

  it('returns accessible contrast foregrounds', () => {
    expect(getContrastForeground('#ffffff')).toBe('#090b0c')
    expect(getContrastForeground('#eff1f5')).toBe('#090b0c')
    expect(getContrastForeground('#000000')).toBe('#ffffff')
    expect(getContrastForeground('#1e66f5')).toBe('#ffffff')
  })

  it('falls back to Catppuccin Latte for unknown scheme IDs', () => {
    const fallback = getColorSchemeById('does-not-exist-123')
    expect(fallback.id).toBe(DEFAULT_LIGHT_SCHEME_ID)
  })
})

describe('filterColorSchemes', () => {
  it('filters by mode and search query case-insensitively', () => {
    const lightOnly = filterColorSchemes(COLOR_SCHEMES, '', 'light')
    expect(lightOnly.length).toBeGreaterThan(0)
    expect(lightOnly.every((s) => s.mode === 'light')).toBe(true)

    const darkOnly = filterColorSchemes(COLOR_SCHEMES, '', 'dark')
    expect(darkOnly.length).toBeGreaterThan(0)
    expect(darkOnly.every((s) => s.mode === 'dark')).toBe(true)

    const catppuccin = filterColorSchemes(COLOR_SCHEMES, '  catppuccin  ', 'all')
    expect(catppuccin.some((s) => s.name === 'Catppuccin Latte')).toBe(true)
    expect(catppuccin.some((s) => s.name === 'Catppuccin Mocha')).toBe(true)
  })
})

describe('parseStoredSettings', () => {
  it('returns safe defaults when raw is null or malformed JSON', () => {
    expect(parseStoredSettings(null, false)).toEqual({
      colorSchemeId: DEFAULT_LIGHT_SCHEME_ID,
      editorFontSize: 13,
      tabWidth: 2,
      lastLightSchemeId: DEFAULT_LIGHT_SCHEME_ID,
      lastDarkSchemeId: DEFAULT_DARK_SCHEME_ID
    })

    expect(parseStoredSettings('{not valid json', true)).toEqual({
      colorSchemeId: DEFAULT_DARK_SCHEME_ID,
      editorFontSize: 13,
      tabWidth: 2,
      lastLightSchemeId: DEFAULT_LIGHT_SCHEME_ID,
      lastDarkSchemeId: DEFAULT_DARK_SCHEME_ID
    })
  })

  it('sanitizes invalid field values while preserving valid ones', () => {
    const parsed = parseStoredSettings(
      JSON.stringify({
        colorSchemeId: 'dracula',
        editorFontSize: 99,
        tabWidth: 8,
        lastLightSchemeId: 'github-light',
        lastDarkSchemeId: 'invalid-id'
      }),
      false
    )

    expect(parsed).toEqual({
      colorSchemeId: 'dracula',
      editorFontSize: 13,
      tabWidth: 2,
      lastLightSchemeId: 'github-light',
      lastDarkSchemeId: 'dracula'
    })
  })

  it('accepts valid stored values', () => {
    const parsed = parseStoredSettings(
      JSON.stringify({
        colorSchemeId: 'tokyo-night',
        editorFontSize: 16,
        tabWidth: 4,
        lastLightSchemeId: 'catppuccin-latte',
        lastDarkSchemeId: 'tokyo-night'
      }),
      false
    )

    expect(parsed).toEqual({
      colorSchemeId: 'tokyo-night',
      editorFontSize: 16,
      tabWidth: 4,
      lastLightSchemeId: 'catppuccin-latte',
      lastDarkSchemeId: 'tokyo-night'
    })
  })
})
