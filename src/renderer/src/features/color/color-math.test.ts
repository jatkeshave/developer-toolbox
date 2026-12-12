import { describe, expect, it } from 'vitest'
import {
  COLOR_FORMAT_TABS,
  COLOR_PRESETS,
  DEFAULT_COLOR_HEX,
  DEFAULT_PINNED_CONTRAST_TARGETS,
  DEFAULT_SAVED_PRESETS,
  OBSIDIAN_REFERENCE_RGB,
  SAVED_PRESETS_STORAGE_KEY,
  SWATCH_PALETTE,
  WHITE_REFERENCE_RGB,
  autoFixForegroundForContrast,
  buildColorHarmonies,
  buildColorScale,
  buildTintsAndShades,
  computeAllColorFormats,
  evaluateApcaContrast,
  evaluateWcagContrast,
  evaluateWcagPairThresholds,
  findClosestColorName,
  formatAllFormatsJson,
  formatColorScaleCss,
  formatColorScaleTailwindTheme,
  formatGradientCssValue,
  formatGradientDeclaration,
  formatGradientSummary,
  formatGradientTailwindClass,
  hslaToRgba,
  hsvaToRgba,
  parseColorInput,
  pickReadableSampleTextColor,
  rgbaToHex,
  rgbaToHsla,
  rgbaToHsva
} from './color-math'
import { CSS_NAMED_COLORS } from './named-colors'
import type { RgbaColor } from './types'

function expectRgbClose(actual: RgbaColor | null, expected: RgbaColor, tolerance = 2): void {
  expect(actual).not.toBeNull()
  if (!actual) return
  expect(Math.abs(actual.r - expected.r)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.g - expected.g)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.b - expected.b)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.a - expected.a)).toBeLessThanOrEqual(0.02)
}

describe('color presets, named colors, and format catalog', () => {
  it('exposes 148 standard CSS named colors, 4 presets, and 4 format tabs', () => {
    expect(Object.keys(CSS_NAMED_COLORS)).toHaveLength(148)
    expect(CSS_NAMED_COLORS.rebeccapurple).toBe('#663399')
    expect(CSS_NAMED_COLORS.gray).toBe('#808080')
    expect(CSS_NAMED_COLORS.grey).toBe('#808080')
    expect(DEFAULT_COLOR_HEX).toBe('#432dd7')
    expect(COLOR_PRESETS.map((preset) => preset.hex)).toEqual([
      '#432dd7',
      '#0ea5e9',
      '#10b981',
      '#e7000b'
    ])
    expect(COLOR_FORMAT_TABS.map((tab) => tab.id)).toEqual(['all', 'css', 'design', 'mobile'])
  })

  it('produces all 15 notations in exact order with expected groups and tags', () => {
    const formats = computeAllColorFormats({ r: 67, g: 45, b: 215, a: 1 })
    expect(formats).toHaveLength(15)
    expect(formats.map((format) => format.id)).toEqual([
      'hex',
      'rgb',
      'hsl',
      'hwb',
      'oklch',
      'oklab',
      'lab',
      'lch',
      'srgb',
      'xyz50',
      'xyz65',
      'hsv',
      'cmyk',
      'swiftui',
      'compose'
    ])
    expect(formats.filter((f) => f.group === 'css')).toHaveLength(11)
    expect(formats.filter((f) => f.group === 'design')).toHaveLength(2)
    expect(formats.filter((f) => f.group === 'mobile')).toHaveLength(2)
  })
})

describe('reference color conversions', () => {
  it('converts Electric Indigo (#432dd7) accurately across all 15 formats', () => {
    const indigo = parseColorInput('#432dd7')
    expect(indigo).toEqual({ r: 67, g: 45, b: 215, a: 1 })

    const byId = Object.fromEntries(
      computeAllColorFormats(indigo!).map((entry) => [entry.id, entry.value])
    )

    expect(byId.hex).toBe('#432dd7')
    expect(byId.rgb).toBe('rgb(67 45 215)')
    expect(byId.hsl).toBe('hsl(248 68% 51%)')
    expect(byId.hwb).toBe('hwb(248 18% 16%)')
    expect(byId.oklch).toBe('oklch(0.456 0.240 276.9)')
    expect(byId.srgb).toBe('color(srgb 0.263 0.176 0.843)')
    expect(byId.hsv).toBe('hsv(248 79% 84%)')
    expect(byId.cmyk).toBe('device-cmyk(69% 79% 0% 16%)')
    expect(byId.swiftui).toBe('Color(red: 0.263, green: 0.176, blue: 0.843)')
    expect(byId.compose).toBe('Color(0xFF432DD7)')
  })

  it('keeps zero hue/chroma drift and exact Lab D50 values on #000000, #ffffff, and grays', () => {
    const blackById = Object.fromEntries(
      computeAllColorFormats({ r: 0, g: 0, b: 0, a: 1 }).map((entry) => [entry.id, entry.value])
    )
    expect(blackById.hex).toBe('#000000')
    expect(blackById.lab).toBe('lab(0.0 0.0 0.0)')
    expect(blackById.lch).toBe('lch(0.0 0.0 0.0)')
    expect(blackById.oklab).toBe('oklab(0.000 0.000 0.000)')
    expect(blackById.oklch).toBe('oklch(0.000 0.000 0.0)')
    expect(blackById.cmyk).toBe('device-cmyk(0% 0% 0% 100%)')

    const whiteById = Object.fromEntries(
      computeAllColorFormats({ r: 255, g: 255, b: 255, a: 1 }).map((entry) => [
        entry.id,
        entry.value
      ])
    )
    expect(whiteById.hex).toBe('#ffffff')
    expect(whiteById.lab).toBe('lab(100.0 0.0 0.0)')
    expect(whiteById.lch).toBe('lch(100.0 0.0 0.0)')
    expect(whiteById.oklab).toBe('oklab(1.000 0.000 0.000)')
    expect(whiteById.oklch).toBe('oklch(1.000 0.000 0.0)')
    expect(whiteById.cmyk).toBe('device-cmyk(0% 0% 0% 0%)')

    const grayById = Object.fromEntries(
      computeAllColorFormats({ r: 128, g: 128, b: 128, a: 1 }).map((entry) => [
        entry.id,
        entry.value
      ])
    )
    expect(grayById.oklch).toMatch(/^oklch\(0\.600 0\.000 0\.0\)$/)
    expect(grayById.lch).toMatch(/^lch\(53\.6 0\.0 0\.0\)$/)
  })

  it('formats alpha < 1 consistently across HEX, CSS, SwiftUI, and Jetpack Compose', () => {
    const translucent: RgbaColor = { r: 67, g: 45, b: 215, a: 0.8 }
    const byId = Object.fromEntries(
      computeAllColorFormats(translucent).map((entry) => [entry.id, entry.value])
    )

    expect(byId.hex).toBe('#432dd7cc')
    expect(byId.rgb).toBe('rgb(67 45 215 / 0.80)')
    expect(byId.hsl).toBe('hsl(248 68% 51% / 0.80)')
    expect(byId.hwb).toBe('hwb(248 18% 16% / 0.80)')
    expect(byId.oklch).toContain('/ 0.80)')
    expect(byId.swiftui).toBe('Color(red: 0.263, green: 0.176, blue: 0.843, opacity: 0.80)')
    expect(byId.compose).toBe('Color(0xCC432DD7)')
    expect(rgbaToHex(translucent, true)).toBe('#432dd7')
  })
})

describe('universal color parsing and round-trips', () => {
  it('round-trips all 15 generated formats back through parseColorInput', () => {
    const opaqueSamples: RgbaColor[] = [
      { r: 67, g: 45, b: 215, a: 1 },
      { r: 14, g: 165, b: 233, a: 1 },
      { r: 16, g: 185, b: 129, a: 1 },
      { r: 231, g: 0, b: 11, a: 1 },
      { r: 0, g: 0, b: 0, a: 1 },
      { r: 255, g: 255, b: 255, a: 1 }
    ]

    for (const sample of opaqueSamples) {
      for (const format of computeAllColorFormats(sample)) {
        const parsed = parseColorInput(format.value)
        // Integer percentage formats (HSL/HWB/HSV/CMYK) can shift up to +-3 RGB steps on round-trip
        expectRgbClose(parsed, sample, 4)
      }
    }

    const translucent: RgbaColor = { r: 67, g: 45, b: 215, a: 0.8 }
    for (const format of computeAllColorFormats(translucent)) {
      if (format.id === 'cmyk') continue
      const parsed = parseColorInput(format.value)
      expectRgbClose(parsed, translucent, 4)
    }
  })

  it('parses HEX variants, CSS named colors, legacy syntaxes, and angle units', () => {
    expect(parseColorInput('#f0a')).toEqual({ r: 255, g: 0, b: 170, a: 1 })
    expect(parseColorInput('f0a')).toEqual({ r: 255, g: 0, b: 170, a: 1 })
    expect(parseColorInput('#f0a8')).toEqual({ r: 255, g: 0, b: 170, a: 0x88 / 255 })
    expect(parseColorInput('432dd7')).toEqual({ r: 67, g: 45, b: 215, a: 1 })
    expect(parseColorInput('RebeccaPurple')).toEqual({ r: 102, g: 51, b: 153, a: 1 })
    expect(parseColorInput('lightgrey')).toEqual({ r: 211, g: 211, b: 211, a: 1 })
    expect(parseColorInput('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 })

    expect(parseColorInput('rgba(67, 45, 215, 50%)')).toEqual({ r: 67, g: 45, b: 215, a: 0.5 })
    expect(parseColorInput('rgb(100% 0% 50% / 0.25)')).toEqual({ r: 255, g: 0, b: 128, a: 0.25 })
    expect(parseColorInput('hsla(0.5turn, 100%, 50%, 0.75)')).toEqual({
      r: 0,
      g: 255,
      b: 255,
      a: 0.75
    })
    expect(parseColorInput('hsl(200grad 100% 50%)')).toEqual({ r: 0, g: 255, b: 255, a: 1 })
    expect(parseColorInput('hsl(3.14159265rad 100% 50%)')).toEqual({
      r: 0,
      g: 255,
      b: 255,
      a: 1
    })
    expect(parseColorInput('oklch(60% 50% 180deg / 90%)')).not.toBeNull()
    expect(parseColorInput('color(display-p3 1 0 0)')).toEqual({ r: 255, g: 0, b: 0, a: 1 })
    expect(parseColorInput('0x80432DD7')).toEqual({
      r: 67,
      g: 45,
      b: 215,
      a: 0x80 / 255
    })
  })

  it('rejects empty and malformed color inputs cleanly', () => {
    expect(parseColorInput('')).toBeNull()
    expect(parseColorInput('   ')).toBeNull()
    expect(parseColorInput('not-a-color')).toBeNull()
    expect(parseColorInput('#12')).toBeNull()
    expect(parseColorInput('#12345')).toBeNull()
    expect(parseColorInput('#1234567')).toBeNull()
    expect(parseColorInput('rgb(10 20)')).toBeNull()
    expect(parseColorInput('rgb(10, 20, 30 / 0.5)')).toBeNull()
    expect(parseColorInput('color(unknown-space 1 0 0)')).toBeNull()
    expect(parseColorInput('hsl(50% 50% 50%)')).toBeNull()
  })
})

describe('channel sliders, tints & shades, WCAG contrast, and JSON export', () => {
  it('preserves hue when lightness or saturation collapses to 0 or 100', () => {
    const blackFromIndigo = hslaToRgba({ h: 248, s: 68, l: 0, a: 1 })
    expect(blackFromIndigo).toEqual({ r: 0, g: 0, b: 0, a: 1 })
    expect(rgbaToHsla(blackFromIndigo, 248)).toEqual({ h: 248, s: 0, l: 0, a: 1 })

    const whiteFromIndigo = hslaToRgba({ h: 248, s: 68, l: 100, a: 1 })
    expect(whiteFromIndigo).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(rgbaToHsla(whiteFromIndigo, 248)).toEqual({ h: 248, s: 0, l: 100, a: 1 })
  })

  it('builds a 7-step tints & shades scale centered on the current lightness', () => {
    const steps = buildTintsAndShades(248, 68, 51)
    expect(steps).toHaveLength(7)
    expect(steps.map((step) => step.lightness)).toEqual([92, 78, 64, 51, 38, 26, 15])
    expect(steps[3].isCurrent).toBe(true)
    expect(steps[3].hex).toBe('#442dd7')
    expect(steps.filter((step) => step.isCurrent)).toHaveLength(1)
  })

  it('evaluates WCAG 2.1 contrast levels including alpha compositing', () => {
    const indigo = { r: 67, g: 45, b: 215, a: 1 }
    const vsWhite = evaluateWcagContrast(indigo, WHITE_REFERENCE_RGB)
    const vsObsidian = evaluateWcagContrast(indigo, OBSIDIAN_REFERENCE_RGB)

    expect(vsWhite.passesAAA).toBe(true)
    expect(vsWhite.passesAA).toBe(true)
    expect(vsWhite.level).toBe('AAA')
    expect(vsWhite.ratio).toBeGreaterThan(7)

    expect(vsObsidian.passesAA).toBe(false)
    expect(vsObsidian.level).toBe('Fail AA')
    expect(vsObsidian.ratio).toBeLessThan(3)

    // Semi-transparent white over white has 1.00:1 contrast; over obsidian has higher contrast
    const translucentBlack = { r: 0, g: 0, b: 0, a: 0.5 }
    const halfOverWhite = evaluateWcagContrast(translucentBlack, WHITE_REFERENCE_RGB)
    expect(halfOverWhite.ratio).toBeGreaterThan(3)
    expect(halfOverWhite.level).toBe('Large AA')

    // Large AA / AA boundary checks
    const midSky = { r: 14, g: 165, b: 233, a: 1 }
    const skyVsObsidian = evaluateWcagContrast(midSky, OBSIDIAN_REFERENCE_RGB)
    expect(skyVsObsidian.passesAAA).toBe(true)

    expect(pickReadableSampleTextColor(indigo, false)).toBe('#ffffff')
    expect(pickReadableSampleTextColor({ r: 245, g: 245, b: 245, a: 1 }, false)).toBe('#090b0c')
    expect(pickReadableSampleTextColor({ r: 0, g: 0, b: 0, a: 0 }, true)).toBe('#ffffff')
    expect(pickReadableSampleTextColor({ r: 0, g: 0, b: 0, a: 0 }, false)).toBe('#090b0c')
  })

  it('serializes all 15 converted formats as clean JSON', () => {
    const formats = computeAllColorFormats({ r: 67, g: 45, b: 215, a: 1 })
    const json = formatAllFormatsJson(formats)
    const parsed = JSON.parse(json) as Record<string, string>
    expect(Object.keys(parsed)).toHaveLength(15)
    expect(parsed.hex).toBe('#432dd7')
    expect(parsed.compose).toBe('Color(0xFF432DD7)')
  })
})

describe('Stitch workbench palette, hue-preserving HSVA, 50-950 scale, and harmonies', () => {
  it('exports the curated 16-swatch palette, default saved presets, and pinned contrast targets', () => {
    expect(SWATCH_PALETTE).toHaveLength(16)
    expect(SWATCH_PALETTE[0]).toBe('#090b0c')
    expect(SWATCH_PALETTE[7]).toBe('#ffffff')
    expect(SWATCH_PALETTE[8]).toBe('#432dd7')
    expect(SAVED_PRESETS_STORAGE_KEY).toBe('developer-toolbox-color-presets')
    expect(DEFAULT_SAVED_PRESETS).toEqual([{ hex: '#432dd7', label: '#432dd7' }])
    expect(DEFAULT_PINNED_CONTRAST_TARGETS.map((t) => t.hex)).toEqual(['#ffffff', '#000000'])
  })

  it('finds exact and approximate closest color names', () => {
    expect(findClosestColorName(67, 45, 215)).toBe('~indigo-700')
    expect(findClosestColorName(255, 255, 255)).toBe('white')
    expect(findClosestColorName(0, 0, 0)).toBe('black')
    expect(findClosestColorName(14, 165, 233)).toBe('sky-500')
  })

  it('preserves hue across rgbaToHsva and hsvaToRgba at black, white, and gray boundaries', () => {
    const blackFromIndigo = hsvaToRgba({ h: 248, s: 79, v: 0, a: 0.5 })
    expect(blackFromIndigo).toEqual({ r: 0, g: 0, b: 0, a: 0.5 })
    expect(rgbaToHsva(blackFromIndigo, 248)).toEqual({ h: 248, s: 0, v: 0, a: 0.5 })

    const whiteFromIndigo = hsvaToRgba({ h: 248, s: 0, v: 100, a: 1 })
    expect(whiteFromIndigo).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(rgbaToHsva(whiteFromIndigo, 248)).toEqual({ h: 248, s: 0, v: 100, a: 1 })

    const gray = { r: 128, g: 128, b: 128, a: 1 }
    expect(rgbaToHsva(gray, 199)).toEqual({ h: 199, s: 0, v: 50, a: 1 })

    const indigo = { r: 67, g: 45, b: 215, a: 1 }
    expect(rgbaToHsva(indigo, 0)).toEqual({ h: 248, s: 79, v: 84, a: 1 })
  })

  it('generates an 11-stop 50-950 scale and formats CSS and Tailwind @theme exports', () => {
    const scale = buildColorScale(248, 68, 51)
    expect(scale).toHaveLength(11)
    expect(scale.map((step) => step.stop)).toEqual([
      50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950
    ])
    expect(scale.map((step) => step.lightness)).toEqual([
      96, 91, 82, 71, 59, 51, 42, 33, 24, 17, 10
    ])
    expect(scale.filter((step) => step.isCurrent).map((step) => step.stop)).toEqual([500])

    const css = formatColorScaleCss(scale)
    expect(css).toContain(':root {')
    expect(css).toContain(`  --color-50: ${scale[0].hex};`)
    expect(css).toContain(`  --color-950: ${scale[10].hex};`)

    const theme = formatColorScaleTailwindTheme(scale)
    expect(theme).toContain('@theme {')
    expect(theme).toContain(`  --color-brand-50: ${scale[0].hex};`)
    expect(theme).toContain(`  --color-brand-950: ${scale[10].hex};`)
  })

  it('computes Complementary, Analogous, and Triadic harmonies with proper hue wrapping', () => {
    const harmonies = buildColorHarmonies(248, 68, 51)
    expect(harmonies.map((group) => group.id)).toEqual(['complementary', 'analogous', 'triadic'])
    expect(harmonies[0].swatches.map((s) => s.hue)).toEqual([68])
    expect(harmonies[1].swatches.map((s) => s.hue)).toEqual([218, 278])
    expect(harmonies[2].swatches.map((s) => s.hue)).toEqual([8, 128])

    const wrapped = buildColorHarmonies(-30, 80, 50)
    expect(wrapped[0].swatches.map((s) => s.hue)).toEqual([150])
    expect(wrapped[1].swatches.map((s) => s.hue)).toEqual([300, 0])
  })
})

describe('APCA contrast, WCAG pair thresholds, auto-fix, and gradient formatting', () => {
  it('evaluates APCA polarity and tiers across light/dark pairs and low-contrast pairs', () => {
    const indigoOnWhite = evaluateApcaContrast({ r: 67, g: 45, b: 215, a: 1 }, WHITE_REFERENCE_RGB)
    expect(indigoOnWhite.lc).toBeGreaterThan(80)
    expect(indigoOnWhite.absLc).toBeGreaterThan(80)
    expect(indigoOnWhite.formattedLc).toMatch(/^Lc \d+\.\d$/)
    expect(indigoOnWhite.tier).toBe('Body 14px+')
    expect(indigoOnWhite.passes).toBe(true)

    const whiteOnObsidian = evaluateApcaContrast(WHITE_REFERENCE_RGB, OBSIDIAN_REFERENCE_RGB)
    expect(whiteOnObsidian.lc).toBeLessThan(-90)
    expect(whiteOnObsidian.absLc).toBeGreaterThan(90)
    expect(whiteOnObsidian.tier).toBe('Body 14px+')
    expect(whiteOnObsidian.passes).toBe(true)

    const contentContrast = evaluateApcaContrast(
      { r: 125, g: 125, b: 125, a: 1 },
      WHITE_REFERENCE_RGB
    )
    expect(contentContrast.tier).toBe('Content')
    expect(contentContrast.passes).toBe(true)

    const largeContrast = evaluateApcaContrast(
      { r: 150, g: 150, b: 150, a: 1 },
      WHITE_REFERENCE_RGB
    )
    expect(largeContrast.tier).toBe('Large Text')
    expect(largeContrast.passes).toBe(true)

    const spotContrast = evaluateApcaContrast({ r: 185, g: 185, b: 185, a: 1 }, WHITE_REFERENCE_RGB)
    expect(spotContrast.tier).toBe('Spot / UI')
    expect(spotContrast.passes).toBe(false)

    const lowContrast = evaluateApcaContrast({ r: 220, g: 220, b: 220, a: 1 }, WHITE_REFERENCE_RGB)
    expect(lowContrast.tier).toBe('Low')
    expect(lowContrast.passes).toBe(false)
  })

  it('evaluates the 4 WCAG pair thresholds and auto-fixes reachable/unreachable targets', () => {
    const thresholdsPass = evaluateWcagPairThresholds(8.09)
    expect(thresholdsPass.map((t) => t.id)).toEqual([
      'aa-normal',
      'aaa-normal',
      'aa-large',
      'aaa-large'
    ])
    expect(thresholdsPass.every((t) => t.passes)).toBe(true)

    const thresholdsPartial = evaluateWcagPairThresholds(3.5)
    expect(thresholdsPartial.map((t) => t.passes)).toEqual([false, false, true, false])

    const skyOnWhite: RgbaColor = { r: 14, g: 165, b: 233, a: 1 }
    const fixedAA = autoFixForegroundForContrast(skyOnWhite, WHITE_REFERENCE_RGB, 4.5)
    expect(fixedAA).not.toBeNull()
    expect(evaluateWcagContrast(fixedAA!, WHITE_REFERENCE_RGB).ratio).toBeGreaterThanOrEqual(4.5)

    const fixedAAA = autoFixForegroundForContrast(skyOnWhite, WHITE_REFERENCE_RGB, 7.0)
    expect(fixedAAA).not.toBeNull()
    expect(evaluateWcagContrast(fixedAAA!, WHITE_REFERENCE_RGB).ratio).toBeGreaterThanOrEqual(7.0)

    // Mid-gray (#808080) reaches AA (5.32:1 with black) but can never reach AAA (7.0:1)
    const midGray = { r: 128, g: 128, b: 128 }
    const midGrayAA = autoFixForegroundForContrast({ r: 160, g: 160, b: 220, a: 1 }, midGray, 4.5)
    expect(midGrayAA).not.toBeNull()
    expect(evaluateWcagContrast(midGrayAA!, midGray).ratio).toBeGreaterThanOrEqual(4.5)

    const midGrayAAA = autoFixForegroundForContrast({ r: 160, g: 160, b: 220, a: 1 }, midGray, 7.0)
    expect(midGrayAAA).toBeNull()
  })

  it('formats linear and radial gradients across oklch, srgb, and hsl color spaces', () => {
    const linearOklch = {
      type: 'linear' as const,
      space: 'oklch' as const,
      angle: 135,
      startHex: '#432dd7',
      endHex: '#0ea5e9'
    }
    expect(formatGradientCssValue(linearOklch)).toBe(
      'linear-gradient(135deg in oklch, #432dd7, #0ea5e9)'
    )
    expect(formatGradientDeclaration(linearOklch)).toBe(
      'background: linear-gradient(135deg in oklch, #432dd7, #0ea5e9);'
    )
    expect(formatGradientTailwindClass(linearOklch)).toBe(
      'bg-[linear-gradient(135deg_in_oklch,_#432dd7,_#0ea5e9)]'
    )
    expect(formatGradientSummary(linearOklch)).toBe('linear · 135° · in oklch')

    const linearSrgb = { ...linearOklch, space: 'srgb' as const }
    expect(formatGradientCssValue(linearSrgb)).toBe('linear-gradient(135deg, #432dd7, #0ea5e9)')
    expect(formatGradientSummary(linearSrgb)).toBe('linear · 135° · srgb')

    const radialHsl = {
      type: 'radial' as const,
      space: 'hsl' as const,
      angle: 90,
      startHex: '#432dd7',
      endHex: '#0ea5e9'
    }
    expect(formatGradientCssValue(radialHsl)).toBe(
      'radial-gradient(circle in hsl, #432dd7, #0ea5e9)'
    )
    expect(formatGradientTailwindClass(radialHsl)).toBe(
      'bg-[radial-gradient(circle_in_hsl,_#432dd7,_#0ea5e9)]'
    )
    expect(formatGradientSummary(radialHsl)).toBe('radial · circle · in hsl')
  })
})
