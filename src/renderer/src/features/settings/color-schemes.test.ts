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
import type { ColorScheme } from './types'

describe('computeRelativeLuminance', () => {
  it('computes luminance for black, white, primary channels, whitespace, and no-# hex', () => {
    expect(computeRelativeLuminance('#000000')).toBe(0)
    expect(computeRelativeLuminance('ffffff')).toBeCloseTo(1, 5)
    expect(computeRelativeLuminance('  #FF0000  ')).toBeCloseTo(0.2126, 4)
    expect(computeRelativeLuminance('#00ff00')).toBeCloseTo(0.7152, 4)
    expect(computeRelativeLuminance('#0000ff')).toBeCloseTo(0.0722, 4)
    // Exercises linear low-channel branch (c <= 0.03928, e.g. 5/255 = 0.0196)
    expect(computeRelativeLuminance('#050505')).toBeCloseTo(5 / 255 / 12.92, 6)
  })

  it('returns 0 for malformed or non-6-digit hex strings', () => {
    expect(computeRelativeLuminance('')).toBe(0)
    expect(computeRelativeLuminance('#fff')).toBe(0)
    expect(computeRelativeLuminance('#1234567')).toBe(0)
    expect(computeRelativeLuminance('#gggggg')).toBe(0)
    expect(computeRelativeLuminance('rgb(0,0,0)')).toBe(0)
  })
})

describe('getContrastForeground', () => {
  it('returns dark text on light backgrounds and white text on dark or invalid backgrounds', () => {
    expect(getContrastForeground('#ffffff')).toBe('#090b0c')
    expect(getContrastForeground('#00ff00')).toBe('#090b0c')
    expect(getContrastForeground('#000000')).toBe('#ffffff')
    expect(getContrastForeground('#0000ff')).toBe('#ffffff')
    expect(getContrastForeground('invalid')).toBe('#ffffff')
  })
})

describe('getColorSchemeById', () => {
  it('returns matching light and dark schemes by ID', () => {
    const light = getColorSchemeById(DEFAULT_LIGHT_SCHEME_ID)
    expect(light.id).toBe(DEFAULT_LIGHT_SCHEME_ID)
    expect(light.mode).toBe('light')

    const dark = getColorSchemeById(DEFAULT_DARK_SCHEME_ID)
    expect(dark.id).toBe(DEFAULT_DARK_SCHEME_ID)
    expect(dark.mode).toBe('dark')
  })

  it('falls back to DEFAULT_LIGHT_SCHEME_ID when ID is unknown', () => {
    const fallback = getColorSchemeById('nonexistent-scheme-xyz')
    expect(fallback.id).toBe(DEFAULT_LIGHT_SCHEME_ID)
  })
})

describe('filterColorSchemes', () => {
  const sampleSchemes: readonly ColorScheme[] = [
    {
      id: 'nord-light',
      name: 'Snowy Frost',
      mode: 'light',
      palette: {
        background: '#ffffff',
        foreground: '#111111',
        red: '#cc0000',
        green: '#00cc00',
        yellow: '#cccc00',
        blue: '#0000cc',
        magenta: '#cc00cc',
        cyan: '#00cccc'
      }
    },
    {
      id: 'midnight-ink',
      name: 'Deep Ocean',
      mode: 'dark',
      palette: {
        background: '#111111',
        foreground: '#eeeeee',
        red: '#ff5555',
        green: '#55ff55',
        yellow: '#ffff55',
        blue: '#5555ff',
        magenta: '#ff55ff',
        cyan: '#55ffff'
      }
    }
  ]

  it('filters by mode and matches against either scheme name or scheme id', () => {
    expect(filterColorSchemes(sampleSchemes, '', 'all')).toHaveLength(2)
    expect(filterColorSchemes(sampleSchemes, '   ', 'light').map((s) => s.id)).toEqual([
      'nord-light'
    ])
    expect(filterColorSchemes(sampleSchemes, '', 'dark').map((s) => s.id)).toEqual(['midnight-ink'])

    // Match by name (case-insensitive)
    expect(filterColorSchemes(sampleSchemes, '  SNOWY ', 'all').map((s) => s.id)).toEqual([
      'nord-light'
    ])
    // Match by id when name does not contain query
    expect(filterColorSchemes(sampleSchemes, 'MIDNIGHT', 'all').map((s) => s.id)).toEqual([
      'midnight-ink'
    ])
    // Mode filter excludes matching name in another mode
    expect(filterColorSchemes(sampleSchemes, 'ocean', 'light')).toEqual([])
    expect(filterColorSchemes(COLOR_SCHEMES, 'no-such-theme-zzzz', 'all')).toEqual([])
  })
})
