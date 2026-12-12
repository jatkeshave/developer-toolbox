export type ColorFormatGroup = 'css' | 'design' | 'mobile'

export type ColorFormatFilter = 'all' | ColorFormatGroup

export type ColorFormatId =
  | 'hex'
  | 'rgb'
  | 'hsl'
  | 'hwb'
  | 'oklch'
  | 'oklab'
  | 'lab'
  | 'lch'
  | 'srgb'
  | 'xyz50'
  | 'xyz65'
  | 'hsv'
  | 'cmyk'
  | 'swiftui'
  | 'compose'

export interface RgbaColor {
  r: number
  g: number
  b: number
  a: number
}

export interface HslaColor {
  h: number
  s: number
  l: number
  a: number
}

export interface ConvertedColorFormat {
  id: ColorFormatId
  label: string
  tag: 'CSS 3' | 'CSS 4' | 'Design' | 'Print' | 'iOS' | 'Android'
  group: ColorFormatGroup
  value: string
}

export interface ColorPreset {
  id: string
  label: string
  hex: string
}

export interface TintShadeStep {
  lightness: number
  hex: string
  rgb: RgbaColor
  isCurrent: boolean
}

export type WcagContrastLevel = 'AAA' | 'AA' | 'Large AA' | 'Fail AA'

export interface WcagContrastResult {
  ratio: number
  formattedRatio: string
  level: WcagContrastLevel
  passesAA: boolean
  passesAAA: boolean
  passesLargeAA: boolean
}

export type ColorWorkspaceTab = 'converter' | 'contrast' | 'gradient'

export type ColorPickerMode = 'spectrum' | 'swatches'

export type ColorSliderModel = 'hsl' | 'rgb' | 'hsv'

export interface HsvaColor {
  h: number
  s: number
  v: number
  a: number
}

export type ColorScaleStop = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950

export interface ColorScaleStep {
  stop: ColorScaleStop
  lightness: number
  hex: string
  rgb: RgbaColor
  isCurrent: boolean
}

export type ColorHarmonyId = 'complementary' | 'analogous' | 'triadic'

export interface ColorHarmonySwatch {
  hue: number
  hex: string
  rgb: RgbaColor
}

export interface ColorHarmonyGroup {
  id: ColorHarmonyId
  name: string
  swatches: readonly ColorHarmonySwatch[]
}

export interface SavedColorPreset {
  hex: string
  label: string
}

export type ApcaContrastTier = 'Body 14px+' | 'Content' | 'Large Text' | 'Spot / UI' | 'Low'

export interface ApcaContrastResult {
  lc: number
  absLc: number
  formattedLc: string
  tier: ApcaContrastTier
  passes: boolean
}

export interface WcagPairThreshold {
  id: 'aa-normal' | 'aaa-normal' | 'aa-large' | 'aaa-large'
  label: string
  requirement: string
  passes: boolean
}

export type CvdSimulationMode = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia'

export type ContrastTargetFilter = 'all' | 'pass' | 'fail'

export interface ContrastTarget {
  id: string
  label: string
  hex: string
  r: number
  g: number
  b: number
  locked?: boolean
}

export type GradientType = 'linear' | 'radial'

export type GradientColorSpace = 'oklch' | 'srgb' | 'hsl'

export interface GradientState {
  type: GradientType
  space: GradientColorSpace
  angle: number
  startHex: string
  endHex: string
}
