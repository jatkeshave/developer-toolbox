import { CSS_NAMED_COLORS } from './named-colors'
import type {
  ApcaContrastResult,
  ApcaContrastTier,
  ColorFormatFilter,
  ColorHarmonyGroup,
  ColorHarmonyId,
  ColorPreset,
  ColorScaleStep,
  ColorScaleStop,
  ContrastTarget,
  ConvertedColorFormat,
  GradientState,
  HslaColor,
  HsvaColor,
  RgbaColor,
  SavedColorPreset,
  TintShadeStep,
  WcagContrastLevel,
  WcagContrastResult,
  WcagPairThreshold
} from './types'

export const DEFAULT_COLOR_HEX = '#432dd7'

export const WHITE_REFERENCE_RGB = { r: 255, g: 255, b: 255 } as const
export const OBSIDIAN_REFERENCE_RGB = { r: 9, g: 11, b: 12 } as const

export const SAVED_PRESETS_STORAGE_KEY = 'developer-toolbox-color-presets'

export const DEFAULT_SAVED_PRESETS: readonly SavedColorPreset[] = [
  { hex: '#432dd7', label: '#432dd7' }
]

export const DEFAULT_PINNED_CONTRAST_TARGETS: readonly ContrastTarget[] = [
  { id: 'white', label: 'White', hex: '#ffffff', r: 255, g: 255, b: 255, locked: true },
  { id: 'black', label: 'Black', hex: '#000000', r: 0, g: 0, b: 0, locked: true }
]

export const SWATCH_PALETTE: readonly string[] = [
  '#090b0c',
  '#161b1d',
  '#627276',
  '#9ca8ab',
  '#e3e7e8',
  '#f1f3f3',
  '#f9fbfb',
  '#ffffff',
  '#432dd7',
  '#4f39f6',
  '#615fff',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#e7000b',
  '#ec4899'
]

const KNOWN_COLOR_NAMES: ReadonlyArray<readonly [string, number, number, number]> = [
  ['slate-900', 15, 23, 42],
  ['slate-500', 100, 116, 139],
  ['slate-200', 226, 232, 240],
  ['red-500', 239, 68, 68],
  ['red-600', 220, 38, 38],
  ['orange-500', 249, 115, 22],
  ['amber-500', 245, 158, 11],
  ['yellow-400', 250, 204, 21],
  ['lime-500', 132, 204, 22],
  ['emerald-500', 16, 185, 129],
  ['teal-500', 20, 184, 166],
  ['cyan-500', 6, 182, 212],
  ['sky-500', 14, 165, 233],
  ['blue-600', 37, 99, 235],
  ['indigo-500', 99, 102, 241],
  ['indigo-600', 79, 70, 229],
  ['indigo-700', 67, 56, 202],
  ['violet-600', 124, 58, 237],
  ['purple-600', 147, 51, 234],
  ['fuchsia-500', 217, 70, 239],
  ['pink-500', 236, 72, 153],
  ['rose-500', 244, 63, 94],
  ['white', 255, 255, 255],
  ['black', 0, 0, 0]
]

export const COLOR_PRESETS: readonly ColorPreset[] = [
  { id: 'electric-indigo', label: 'Electric Indigo', hex: '#432dd7' },
  { id: 'sky-cyan', label: 'Sky Cyan', hex: '#0ea5e9' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'crimson', label: 'Crimson', hex: '#e7000b' }
]

export const COLOR_FORMAT_TABS: ReadonlyArray<{ id: ColorFormatFilter; label: string }> = [
  { id: 'all', label: 'All (15)' },
  { id: 'css', label: 'CSS & Wide Gamut' },
  { id: 'design', label: 'Design & Print' },
  { id: 'mobile', label: 'iOS & Android' }
]

type Mat3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number]
]
type Vec3 = readonly [number, number, number]

// CSS Color Module Level 4 matrices
const LRGB_TO_LMS: Mat3 = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005]
]

const LMS_TO_OKLAB: Mat3 = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766]
]

const OKLAB_TO_LMS: Mat3 = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548]
]

const LMS_TO_LRGB: Mat3 = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701]
]

const LRGB_TO_XYZ_D65: Mat3 = [
  [0.4123907992659595, 0.357584339383878, 0.1804807884018343],
  [0.21263900587151036, 0.715168678767756, 0.07219231536073371],
  [0.01933081871559185, 0.11919477979462599, 0.9505321522496607]
]

const XYZ_D65_TO_LRGB: Mat3 = [
  [3.2409699419045213, -1.5373831775700935, -0.4986107602930033],
  [-0.9692436362808798, 1.8759675015077206, 0.04155505740717561],
  [0.05563007969699361, -0.20397695888897657, 1.0569715142428786]
]

const XYZ_D65_TO_D50: Mat3 = [
  [1.0479298208405488, 0.022946793341019088, -0.05019222954313557],
  [0.029627815688159344, 0.990434484573249, -0.01707382502938514],
  [-0.009243058152591178, 0.015055144896577895, 0.7518742899580008]
]

const XYZ_D50_TO_D65: Mat3 = [
  [0.9554734527042182, -0.023098536874261423, 0.0632593086610217],
  [-0.028369706963208136, 1.0099954580058226, 0.021041398966943008],
  [0.012314001688319899, -0.020507696433477912, 1.3303659366080753]
]

const DISPLAY_P3_LINEAR_TO_XYZ_D65: Mat3 = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0.0, 0.04511338185890264, 1.043944368900976]
]

const D50_WHITE: Vec3 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585]
const LAB_EPSILON = 216 / 24389
const LAB_KAPPA = 24389 / 27

const TINTS_LIGHTNESS_TEMPLATE = [92, 78, 64, null, 38, 26, 15] as const

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function clampByte(value: number): number {
  return clamp(Math.round(value), 0, 255)
}

function clampAlpha(value: number): number {
  return clamp(value, 0, 1)
}

function normalizeHue(deg: number): number {
  const mod = deg % 360
  return mod < 0 ? mod + 360 : mod
}

function matMul(matrix: Mat3, vector: Vec3): [number, number, number] {
  return [
    matrix[0][0] * vector[0] + matrix[0][1] * vector[1] + matrix[0][2] * vector[2],
    matrix[1][0] * vector[0] + matrix[1][1] * vector[1] + matrix[1][2] * vector[2],
    matrix[2][0] * vector[0] + matrix[2][1] * vector[1] + matrix[2][2] * vector[2]
  ]
}

function formatFixed(value: number, decimals: number): string {
  const rounded = Number(value.toFixed(decimals))
  return (Object.is(rounded, -0) || rounded === 0 ? 0 : rounded).toFixed(decimals)
}

function hexByte(value: number): string {
  return clampByte(value).toString(16).padStart(2, '0')
}

export function srgbToLinear(channel: number): number {
  const abs = Math.abs(channel)
  if (abs <= 0.04045) {
    return channel / 12.92
  }
  return Math.sign(channel) * Math.pow((abs + 0.055) / 1.055, 2.4)
}

export function linearToSrgb(channel: number): number {
  const abs = Math.abs(channel)
  if (abs <= 0.0031308) {
    return channel * 12.92
  }
  return Math.sign(channel) * (1.055 * Math.pow(abs, 1 / 2.4) - 0.055)
}

function linearVecToRgba(linear: Vec3, alpha: number): RgbaColor {
  return {
    r: clampByte(linearToSrgb(linear[0]) * 255),
    g: clampByte(linearToSrgb(linear[1]) * 255),
    b: clampByte(linearToSrgb(linear[2]) * 255),
    a: clampAlpha(alpha)
  }
}

export function rgbaToHex(color: RgbaColor, forceOpaque = false): string {
  const base = `#${hexByte(color.r)}${hexByte(color.g)}${hexByte(color.b)}`
  if (forceOpaque) {
    return base
  }
  const alphaByte = clampByte(color.a * 255)
  return alphaByte < 255 ? `${base}${hexByte(alphaByte)}` : base
}

export function rgbaToHsla(color: RgbaColor, fallbackHue = 0): HslaColor {
  const r = clamp(color.r / 255, 0, 1)
  const g = clamp(color.g / 255, 0, 1)
  const b = clamp(color.b / 255, 0, 1)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2

  let h = normalizeHue(fallbackHue)
  let s = 0

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1))
    if (max === r) {
      h = ((g - b) / delta) % 6
    } else if (max === g) {
      h = (b - r) / delta + 2
    } else {
      h = (r - g) / delta + 4
    }
    h = normalizeHue(Math.round(h * 60))
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
    a: clampAlpha(color.a)
  }
}

export function hslaToRgba(hsla: HslaColor): RgbaColor {
  const h = normalizeHue(hsla.h)
  const s = clamp(hsla.s, 0, 100) / 100
  const l = clamp(hsla.l, 0, 100) / 100
  const a = clampAlpha(hsla.a)

  const k = (n: number): number => (n + h / 30) % 12
  const factor = s * Math.min(l, 1 - l)
  const channel = (n: number): number =>
    l - factor * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))

  return {
    r: clampByte(channel(0) * 255),
    g: clampByte(channel(8) * 255),
    b: clampByte(channel(4) * 255),
    a
  }
}

export function rgbaToHsva(color: RgbaColor, fallbackHue = 0): HsvaColor {
  const r = clamp(color.r / 255, 0, 1)
  const g = clamp(color.g / 255, 0, 1)
  const b = clamp(color.b / 255, 0, 1)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  let h = normalizeHue(fallbackHue)
  if (delta !== 0) {
    if (max === r) {
      h = ((g - b) / delta) % 6
    } else if (max === g) {
      h = (b - r) / delta + 2
    } else {
      h = (r - g) / delta + 4
    }
    h = normalizeHue(Math.round(h * 60))
  }

  const s = max === 0 ? 0 : Math.round((delta / max) * 100)
  const v = Math.round(max * 100)
  return {
    h: Math.round(h) % 360,
    s,
    v,
    a: clampAlpha(color.a)
  }
}

export function hsvaToRgba(hsva: HsvaColor): RgbaColor {
  return hsvToRgb(hsva.h, hsva.s, hsva.v, hsva.a)
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const { h, s, v } = rgbaToHsva({ r, g, b, a: 1 }, 0)
  return { h, s, v }
}

export function hsvToRgb(h: number, s: number, v: number, a = 1): RgbaColor {
  const hn = normalizeHue(h)
  const sn = clamp(s, 0, 100) / 100
  const vn = clamp(v, 0, 100) / 100

  const k = (n: number): number => (n + hn / 60) % 6
  const f = (n: number): number => vn - vn * sn * Math.max(0, Math.min(k(n), 4 - k(n), 1))

  return {
    r: clampByte(f(5) * 255),
    g: clampByte(f(3) * 255),
    b: clampByte(f(1) * 255),
    a: clampAlpha(a)
  }
}

export function rgbToHwb(r: number, g: number, b: number): { h: number; w: number; b: number } {
  const hsl = rgbaToHsla({ r, g, b, a: 1 })
  const w = Math.round((Math.min(r, g, b) / 255) * 100)
  const bk = Math.round((1 - Math.max(r, g, b) / 255) * 100)
  return { h: hsl.h, w, b: bk }
}

export function hwbToRgb(h: number, w: number, b: number, a = 1): RgbaColor {
  const wn = clamp(w, 0, 100) / 100
  const bn = clamp(b, 0, 100) / 100
  if (wn + bn >= 1) {
    const gray = clampByte((wn / (wn + bn)) * 255)
    return { r: gray, g: gray, b: gray, a: clampAlpha(a) }
  }
  const base = hslaToRgba({ h: normalizeHue(h), s: 100, l: 50, a })
  const factor = 1 - wn - bn
  return {
    r: clampByte(((base.r / 255) * factor + wn) * 255),
    g: clampByte(((base.g / 255) * factor + wn) * 255),
    b: clampByte(((base.b / 255) * factor + wn) * 255),
    a: clampAlpha(a)
  }
}

export function rgbToCmyk(
  r: number,
  g: number,
  b: number
): { c: number; m: number; y: number; k: number } {
  const rn = clamp(r / 255, 0, 1)
  const gn = clamp(g / 255, 0, 1)
  const bn = clamp(b / 255, 0, 1)
  const k = 1 - Math.max(rn, gn, bn)
  if (k >= 1) {
    return { c: 0, m: 0, y: 0, k: 100 }
  }
  return {
    c: Math.round(((1 - rn - k) / (1 - k)) * 100),
    m: Math.round(((1 - gn - k) / (1 - k)) * 100),
    y: Math.round(((1 - bn - k) / (1 - k)) * 100),
    k: Math.round(k * 100)
  }
}

export function cmykToRgb(c: number, m: number, y: number, k: number, a = 1): RgbaColor {
  const cn = clamp(c, 0, 100) / 100
  const mn = clamp(m, 0, 100) / 100
  const yn = clamp(y, 0, 100) / 100
  const kn = clamp(k, 0, 100) / 100
  return {
    r: clampByte(255 * (1 - cn) * (1 - kn)),
    g: clampByte(255 * (1 - mn) * (1 - kn)),
    b: clampByte(255 * (1 - yn) * (1 - kn)),
    a: clampAlpha(a)
  }
}

function rgbaToLinearVec(color: RgbaColor): Vec3 {
  return [
    srgbToLinear(clamp(color.r / 255, 0, 1)),
    srgbToLinear(clamp(color.g / 255, 0, 1)),
    srgbToLinear(clamp(color.b / 255, 0, 1))
  ]
}

export function rgbaToOklab(color: RgbaColor): { l: number; a: number; b: number; alpha: number } {
  const lrgb = rgbaToLinearVec(color)
  const lms = matMul(LRGB_TO_LMS, lrgb).map((v) => Math.cbrt(v)) as unknown as Vec3
  const [l, a, b] = matMul(LMS_TO_OKLAB, lms)
  return { l, a, b, alpha: clampAlpha(color.a) }
}

export function oklabToRgba(l: number, a: number, b: number, alpha = 1): RgbaColor {
  const lmsCbrt = matMul(OKLAB_TO_LMS, [l, a, b])
  const lms: Vec3 = [
    lmsCbrt[0] * lmsCbrt[0] * lmsCbrt[0],
    lmsCbrt[1] * lmsCbrt[1] * lmsCbrt[1],
    lmsCbrt[2] * lmsCbrt[2] * lmsCbrt[2]
  ]
  return linearVecToRgba(matMul(LMS_TO_LRGB, lms), alpha)
}

export function rgbaToOklch(color: RgbaColor): { l: number; c: number; h: number; alpha: number } {
  const lab = rgbaToOklab(color)
  const c = Math.hypot(lab.a, lab.b)
  const h = c < 1e-4 ? 0 : normalizeHue((Math.atan2(lab.b, lab.a) * 180) / Math.PI)
  return { l: lab.l, c: c < 1e-4 ? 0 : c, h, alpha: lab.alpha }
}

export function oklchToRgba(l: number, c: number, h: number, alpha = 1): RgbaColor {
  const rad = (h * Math.PI) / 180
  return oklabToRgba(l, c * Math.cos(rad), c * Math.sin(rad), alpha)
}

export function rgbaToXyzD65(color: RgbaColor): { x: number; y: number; z: number; alpha: number } {
  const [x, y, z] = matMul(LRGB_TO_XYZ_D65, rgbaToLinearVec(color))
  return { x, y, z, alpha: clampAlpha(color.a) }
}

export function xyzD65ToRgba(x: number, y: number, z: number, alpha = 1): RgbaColor {
  return linearVecToRgba(matMul(XYZ_D65_TO_LRGB, [x, y, z]), alpha)
}

export function rgbaToXyzD50(color: RgbaColor): { x: number; y: number; z: number; alpha: number } {
  const d65 = matMul(LRGB_TO_XYZ_D65, rgbaToLinearVec(color))
  const [x, y, z] = matMul(XYZ_D65_TO_D50, d65)
  return { x, y, z, alpha: clampAlpha(color.a) }
}

export function xyzD50ToRgba(x: number, y: number, z: number, alpha = 1): RgbaColor {
  const d65 = matMul(XYZ_D50_TO_D65, [x, y, z])
  return linearVecToRgba(matMul(XYZ_D65_TO_LRGB, d65), alpha)
}

export function rgbaToLabD50(color: RgbaColor): { l: number; a: number; b: number; alpha: number } {
  const xyz50 = rgbaToXyzD50(color)
  const scaled: Vec3 = [xyz50.x / D50_WHITE[0], xyz50.y / D50_WHITE[1], xyz50.z / D50_WHITE[2]]
  const f = scaled.map((t) => (t > LAB_EPSILON ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116))
  const l = 116 * f[1] - 16
  const a = 500 * (f[0] - f[1])
  const b = 200 * (f[1] - f[2])
  return { l, a, b, alpha: xyz50.alpha }
}

export function labD50ToRgba(l: number, a: number, b: number, alpha = 1): RgbaColor {
  const f1 = (l + 16) / 116
  const f0 = a / 500 + f1
  const f2 = f1 - b / 200

  const xr = f0 * f0 * f0 > LAB_EPSILON ? f0 * f0 * f0 : (116 * f0 - 16) / LAB_KAPPA
  const yr = l > LAB_KAPPA * LAB_EPSILON ? Math.pow((l + 16) / 116, 3) : l / LAB_KAPPA
  const zr = f2 * f2 * f2 > LAB_EPSILON ? f2 * f2 * f2 : (116 * f2 - 16) / LAB_KAPPA

  return xyzD50ToRgba(xr * D50_WHITE[0], yr * D50_WHITE[1], zr * D50_WHITE[2], alpha)
}

export function rgbaToLchD50(color: RgbaColor): { l: number; c: number; h: number; alpha: number } {
  const lab = rgbaToLabD50(color)
  const c = Math.hypot(lab.a, lab.b)
  const h = c < 1e-3 ? 0 : normalizeHue((Math.atan2(lab.b, lab.a) * 180) / Math.PI)
  return { l: lab.l, c: c < 1e-3 ? 0 : c, h, alpha: lab.alpha }
}

export function lchD50ToRgba(l: number, c: number, h: number, alpha = 1): RgbaColor {
  const rad = (h * Math.PI) / 180
  return labD50ToRgba(l, c * Math.cos(rad), c * Math.sin(rad), alpha)
}

export function computeAllColorFormats(color: RgbaColor): ConvertedColorFormat[] {
  const r = clampByte(color.r)
  const g = clampByte(color.g)
  const b = clampByte(color.b)
  const a = clampAlpha(color.a)
  const normalized: RgbaColor = { r, g, b, a }

  const hasAlpha = clampByte(a * 255) < 255
  const alphaSuffix = hasAlpha ? ` / ${formatFixed(a, 2)}` : ''

  const hsl = rgbaToHsla(normalized)
  const hwb = rgbToHwb(r, g, b)
  const hsv = rgbToHsv(r, g, b)
  const cmyk = rgbToCmyk(r, g, b)
  const oklab = rgbaToOklab(normalized)
  const oklch = rgbaToOklch(normalized)
  const lab = rgbaToLabD50(normalized)
  const lch = rgbaToLchD50(normalized)
  const xyz50 = rgbaToXyzD50(normalized)
  const xyz65 = rgbaToXyzD65(normalized)

  const composeHex = `${hexByte(a * 255)}${hexByte(r)}${hexByte(g)}${hexByte(b)}`.toUpperCase()

  return [
    {
      id: 'hex',
      label: 'HEX',
      tag: 'CSS 3',
      group: 'css',
      value: rgbaToHex(normalized)
    },
    {
      id: 'rgb',
      label: 'RGB',
      tag: 'CSS 3',
      group: 'css',
      value: `rgb(${r} ${g} ${b}${alphaSuffix})`
    },
    {
      id: 'hsl',
      label: 'HSL',
      tag: 'CSS 3',
      group: 'css',
      value: `hsl(${hsl.h} ${hsl.s}% ${hsl.l}%${alphaSuffix})`
    },
    {
      id: 'hwb',
      label: 'HWB',
      tag: 'CSS 4',
      group: 'css',
      value: `hwb(${hwb.h} ${hwb.w}% ${hwb.b}%${alphaSuffix})`
    },
    {
      id: 'oklch',
      label: 'OKLCH',
      tag: 'CSS 4',
      group: 'css',
      value: `oklch(${formatFixed(oklch.l, 3)} ${formatFixed(oklch.c, 3)} ${formatFixed(oklch.h, 1)}${alphaSuffix})`
    },
    {
      id: 'oklab',
      label: 'OKLab',
      tag: 'CSS 4',
      group: 'css',
      value: `oklab(${formatFixed(oklab.l, 3)} ${formatFixed(oklab.a, 3)} ${formatFixed(oklab.b, 3)}${alphaSuffix})`
    },
    {
      id: 'lab',
      label: 'Lab (D50)',
      tag: 'CSS 4',
      group: 'css',
      value: `lab(${formatFixed(lab.l, 1)} ${formatFixed(lab.a, 1)} ${formatFixed(lab.b, 1)}${alphaSuffix})`
    },
    {
      id: 'lch',
      label: 'LCH (D50)',
      tag: 'CSS 4',
      group: 'css',
      value: `lch(${formatFixed(lch.l, 1)} ${formatFixed(lch.c, 1)} ${formatFixed(lch.h, 1)}${alphaSuffix})`
    },
    {
      id: 'srgb',
      label: 'color(srgb)',
      tag: 'CSS 4',
      group: 'css',
      value: `color(srgb ${formatFixed(r / 255, 3)} ${formatFixed(g / 255, 3)} ${formatFixed(b / 255, 3)}${alphaSuffix})`
    },
    {
      id: 'xyz50',
      label: 'XYZ D50',
      tag: 'CSS 4',
      group: 'css',
      value: `color(xyz-d50 ${formatFixed(xyz50.x, 4)} ${formatFixed(xyz50.y, 4)} ${formatFixed(xyz50.z, 4)}${alphaSuffix})`
    },
    {
      id: 'xyz65',
      label: 'XYZ D65',
      tag: 'CSS 4',
      group: 'css',
      value: `color(xyz-d65 ${formatFixed(xyz65.x, 4)} ${formatFixed(xyz65.y, 4)} ${formatFixed(xyz65.z, 4)}${alphaSuffix})`
    },
    {
      id: 'hsv',
      label: 'HSV / HSB',
      tag: 'Design',
      group: 'design',
      value: `hsv(${hsv.h} ${hsv.s}% ${hsv.v}%${alphaSuffix})`
    },
    {
      id: 'cmyk',
      label: 'CMYK',
      tag: 'Print',
      group: 'design',
      value: `device-cmyk(${cmyk.c}% ${cmyk.m}% ${cmyk.y}% ${cmyk.k}%)`
    },
    {
      id: 'swiftui',
      label: 'SwiftUI',
      tag: 'iOS',
      group: 'mobile',
      value: `Color(red: ${formatFixed(r / 255, 3)}, green: ${formatFixed(g / 255, 3)}, blue: ${formatFixed(b / 255, 3)}${hasAlpha ? `, opacity: ${formatFixed(a, 2)}` : ''})`
    },
    {
      id: 'compose',
      label: 'Jetpack Compose',
      tag: 'Android',
      group: 'mobile',
      value: `Color(0x${composeHex})`
    }
  ]
}

const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

function parsePlainNumber(token: string): number | null {
  const trimmed = token.trim()
  if (!NUMBER_PATTERN.test(trimmed)) {
    return null
  }
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

function parseNumberOrPercent(token: string, percentScale: number): number | null {
  const trimmed = token.trim().toLowerCase()
  if (trimmed === 'none') {
    return 0
  }
  if (trimmed.endsWith('%')) {
    const num = parsePlainNumber(trimmed.slice(0, -1))
    return num === null ? null : (num / 100) * percentScale
  }
  return parsePlainNumber(trimmed)
}

function parseAlphaToken(token: string): number | null {
  const parsed = parseNumberOrPercent(token, 1)
  return parsed === null ? null : clampAlpha(parsed)
}

function parseAngleDeg(token: string): number | null {
  const trimmed = token.trim().toLowerCase()
  if (trimmed === 'none') {
    return 0
  }
  if (trimmed.endsWith('deg')) {
    const num = parsePlainNumber(trimmed.slice(0, -3))
    return num === null ? null : normalizeHue(num)
  }
  if (trimmed.endsWith('turn')) {
    const num = parsePlainNumber(trimmed.slice(0, -4))
    return num === null ? null : normalizeHue(num * 360)
  }
  if (trimmed.endsWith('grad')) {
    const num = parsePlainNumber(trimmed.slice(0, -4))
    return num === null ? null : normalizeHue(num * 0.9)
  }
  if (trimmed.endsWith('rad')) {
    const num = parsePlainNumber(trimmed.slice(0, -3))
    return num === null ? null : normalizeHue((num * 180) / Math.PI)
  }
  const bare = parsePlainNumber(trimmed)
  return bare === null ? null : normalizeHue(bare)
}

function parseHexToken(rawHex: string): RgbaColor | null {
  const hex = rawHex.startsWith('#') ? rawHex.slice(1) : rawHex
  if (!/^[0-9a-f]+$/i.test(hex)) {
    return null
  }
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0] + hex[0], 16)
    const g = Number.parseInt(hex[1] + hex[1], 16)
    const b = Number.parseInt(hex[2] + hex[2], 16)
    const a = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1
    return { r, g, b, a }
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16)
    const g = Number.parseInt(hex.slice(2, 4), 16)
    const b = Number.parseInt(hex.slice(4, 6), 16)
    const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
    return { r, g, b, a }
  }
  return null
}

function splitArgsAndAlpha(
  body: string
): { tokens: string[]; alpha: number; hasExplicitAlpha: boolean } | null {
  const slashParts = body.split('/')
  if (slashParts.length > 2) {
    return null
  }

  let alpha = 1
  let hasExplicitAlpha = false
  if (slashParts.length === 2) {
    const parsedAlpha = parseAlphaToken(slashParts[1])
    if (parsedAlpha === null) {
      return null
    }
    alpha = parsedAlpha
    hasExplicitAlpha = true
  }

  const mainPart = slashParts[0].trim()
  if (!mainPart) {
    return null
  }

  const tokens = mainPart.includes(',')
    ? hasExplicitAlpha
      ? null
      : mainPart.split(',').map((part) => part.trim())
    : mainPart.split(/\s+/).map((part) => part.trim())

  if (!tokens || tokens.some((token) => token.length === 0)) {
    return null
  }

  return { tokens, alpha, hasExplicitAlpha }
}

function parseSwiftUiColor(input: string): RgbaColor | null {
  const match =
    /^Color\(\s*(?:\.sRGB\s*,\s*)?red:\s*([^,]+),\s*green:\s*([^,]+),\s*blue:\s*([^,)]+)(?:,\s*opacity:\s*([^)]+))?\s*\)$/.exec(
      input
    )
  if (!match) {
    return null
  }
  const r = parsePlainNumber(match[1])
  const g = parsePlainNumber(match[2])
  const b = parsePlainNumber(match[3])
  const a = match[4] !== undefined ? parseAlphaToken(match[4]) : 1
  if (r === null || g === null || b === null || a === null) {
    return null
  }
  return {
    r: clampByte(r * 255),
    g: clampByte(g * 255),
    b: clampByte(b * 255),
    a
  }
}

function parseComposeColor(input: string): RgbaColor | null {
  const match = /^(?:Color\(\s*)?0x([0-9a-f]{8})(?:\s*\))?$/i.exec(input)
  if (!match) {
    return null
  }
  const hex = match[1]
  const a = Number.parseInt(hex.slice(0, 2), 16) / 255
  const r = Number.parseInt(hex.slice(2, 4), 16)
  const g = Number.parseInt(hex.slice(4, 6), 16)
  const b = Number.parseInt(hex.slice(6, 8), 16)
  return { r, g, b, a }
}

function parseColorFunction(tokens: string[], alpha: number): RgbaColor | null {
  if (tokens.length !== 4) {
    return null
  }
  const space = tokens[0].toLowerCase()
  const c1 = parseNumberOrPercent(tokens[1], 1)
  const c2 = parseNumberOrPercent(tokens[2], 1)
  const c3 = parseNumberOrPercent(tokens[3], 1)
  if (c1 === null || c2 === null || c3 === null) {
    return null
  }

  switch (space) {
    case 'srgb':
      return { r: clampByte(c1 * 255), g: clampByte(c2 * 255), b: clampByte(c3 * 255), a: alpha }
    case 'srgb-linear':
      return linearVecToRgba([c1, c2, c3], alpha)
    case 'xyz':
    case 'xyz-d65':
      return xyzD65ToRgba(c1, c2, c3, alpha)
    case 'xyz-d50':
      return xyzD50ToRgba(c1, c2, c3, alpha)
    case 'display-p3': {
      const linearP3: Vec3 = [srgbToLinear(c1), srgbToLinear(c2), srgbToLinear(c3)]
      const [x, y, z] = matMul(DISPLAY_P3_LINEAR_TO_XYZ_D65, linearP3)
      return xyzD65ToRgba(x, y, z, alpha)
    }
    default:
      return null
  }
}

export function parseColorInput(input: string): RgbaColor | null {
  const trimmed = input.trim()
  if (!trimmed) {
    return null
  }

  const lower = trimmed.toLowerCase()
  if (lower === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 }
  }

  const namedHex = CSS_NAMED_COLORS[lower]
  if (namedHex) {
    return parseHexToken(namedHex)
  }

  const compose = parseComposeColor(trimmed)
  if (compose) {
    return compose
  }

  const swiftUi = parseSwiftUiColor(trimmed)
  if (swiftUi) {
    return swiftUi
  }

  if (trimmed.startsWith('#') || /^[0-9a-f]{3,8}$/i.test(trimmed)) {
    return parseHexToken(trimmed)
  }

  const fnMatch = /^([a-z0-9-]+)\(([^)]+)\)$/i.exec(trimmed)
  if (!fnMatch) {
    return null
  }

  const fnName = fnMatch[1].toLowerCase()
  const parsedArgs = splitArgsAndAlpha(fnMatch[2])
  if (!parsedArgs) {
    return null
  }

  const { tokens, hasExplicitAlpha } = parsedArgs
  let alpha = parsedArgs.alpha

  if (fnName === 'color') {
    return parseColorFunction(tokens, alpha)
  }

  if (fnName === 'cmyk' || fnName === 'device-cmyk') {
    if (tokens.length !== 4) {
      return null
    }
    const hasPercent = tokens.some((token) => token.trim().endsWith('%'))
    const parsedNums = tokens.map((token) => parseNumberOrPercent(token, 100))
    if (parsedNums.some((val) => val === null)) {
      return null
    }
    const nums = parsedNums as number[]
    const scaleTo100 = !hasPercent && nums.every((n) => n <= 1) ? 100 : 1
    return cmykToRgb(
      nums[0] * scaleTo100,
      nums[1] * scaleTo100,
      nums[2] * scaleTo100,
      nums[3] * scaleTo100,
      alpha
    )
  }

  // Handle optional 4th comma/space alpha on 3-channel functions when `/` was not used
  if (tokens.length === 4) {
    if (hasExplicitAlpha) {
      return null
    }
    const trailingAlpha = parseAlphaToken(tokens[3])
    if (trailingAlpha === null) {
      return null
    }
    alpha = trailingAlpha
  } else if (tokens.length !== 3) {
    return null
  }

  switch (fnName) {
    case 'rgb':
    case 'rgba': {
      const r = parseNumberOrPercent(tokens[0], 255)
      const g = parseNumberOrPercent(tokens[1], 255)
      const b = parseNumberOrPercent(tokens[2], 255)
      if (r === null || g === null || b === null) {
        return null
      }
      return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: alpha }
    }
    case 'hsl':
    case 'hsla': {
      const h = parseAngleDeg(tokens[0])
      const s = parseNumberOrPercent(tokens[1], 100)
      const l = parseNumberOrPercent(tokens[2], 100)
      if (h === null || s === null || l === null) {
        return null
      }
      return hslaToRgba({ h, s, l, a: alpha })
    }
    case 'hwb': {
      const h = parseAngleDeg(tokens[0])
      const w = parseNumberOrPercent(tokens[1], 100)
      const bk = parseNumberOrPercent(tokens[2], 100)
      if (h === null || w === null || bk === null) {
        return null
      }
      return hwbToRgb(h, w, bk, alpha)
    }
    case 'hsv':
    case 'hsb': {
      const h = parseAngleDeg(tokens[0])
      const s = parseNumberOrPercent(tokens[1], 100)
      const v = parseNumberOrPercent(tokens[2], 100)
      if (h === null || s === null || v === null) {
        return null
      }
      return hsvToRgb(h, s, v, alpha)
    }
    case 'oklab': {
      const l = parseNumberOrPercent(tokens[0], 1)
      const a = parseNumberOrPercent(tokens[1], 0.4)
      const b = parseNumberOrPercent(tokens[2], 0.4)
      if (l === null || a === null || b === null) {
        return null
      }
      return oklabToRgba(l, a, b, alpha)
    }
    case 'oklch': {
      const l = parseNumberOrPercent(tokens[0], 1)
      const c = parseNumberOrPercent(tokens[1], 0.4)
      const h = parseAngleDeg(tokens[2])
      if (l === null || c === null || h === null) {
        return null
      }
      return oklchToRgba(l, Math.max(0, c), h, alpha)
    }
    case 'lab': {
      const l = parseNumberOrPercent(tokens[0], 100)
      const a = parseNumberOrPercent(tokens[1], 125)
      const b = parseNumberOrPercent(tokens[2], 125)
      if (l === null || a === null || b === null) {
        return null
      }
      return labD50ToRgba(l, a, b, alpha)
    }
    case 'lch': {
      const l = parseNumberOrPercent(tokens[0], 100)
      const c = parseNumberOrPercent(tokens[1], 150)
      const h = parseAngleDeg(tokens[2])
      if (l === null || c === null || h === null) {
        return null
      }
      return lchD50ToRgba(l, Math.max(0, c), h, alpha)
    }
    default:
      return null
  }
}

export function buildTintsAndShades(h: number, s: number, currentL: number): TintShadeStep[] {
  const clampedL = clamp(Math.round(currentL), 0, 100)
  return TINTS_LIGHTNESS_TEMPLATE.map((step) => {
    const isCurrent = step === null
    const lightness = step ?? clampedL
    const rgb = hslaToRgba({ h, s, l: lightness, a: 1 })
    return {
      lightness,
      hex: rgbaToHex(rgb, true),
      rgb,
      isCurrent
    }
  })
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbToLinear(clamp(r / 255, 0, 1)) +
    0.7152 * srgbToLinear(clamp(g / 255, 0, 1)) +
    0.0722 * srgbToLinear(clamp(b / 255, 0, 1))
  )
}

function compositeOverBackground(
  foreground: RgbaColor,
  background: { r: number; g: number; b: number }
): { r: number; g: number; b: number } {
  const alpha = clampAlpha(foreground.a)
  return {
    r: foreground.r * alpha + background.r * (1 - alpha),
    g: foreground.g * alpha + background.g * (1 - alpha),
    b: foreground.b * alpha + background.b * (1 - alpha)
  }
}

export function evaluateWcagContrast(
  foreground: RgbaColor,
  background: { r: number; g: number; b: number }
): WcagContrastResult {
  const composited = compositeOverBackground(foreground, background)
  const l1 = relativeLuminance(composited.r, composited.g, composited.b)
  const l2 = relativeLuminance(background.r, background.g, background.b)
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)

  const passesAAA = ratio >= 7
  const passesAA = ratio >= 4.5
  const passesLargeAA = ratio >= 3

  let level: WcagContrastLevel = 'Fail AA'
  if (passesAAA) {
    level = 'AAA'
  } else if (passesAA) {
    level = 'AA'
  } else if (passesLargeAA) {
    level = 'Large AA'
  }

  return {
    ratio,
    formattedRatio: `${ratio.toFixed(2)} : 1`,
    level,
    passesAA,
    passesAAA,
    passesLargeAA
  }
}

export function pickReadableSampleTextColor(swatch: RgbaColor, canvasIsDark: boolean): string {
  const backdrop = canvasIsDark ? OBSIDIAN_REFERENCE_RGB : WHITE_REFERENCE_RGB
  const composited = compositeOverBackground(swatch, backdrop)
  const swatchLum = relativeLuminance(composited.r, composited.g, composited.b)
  const whiteLum = relativeLuminance(
    WHITE_REFERENCE_RGB.r,
    WHITE_REFERENCE_RGB.g,
    WHITE_REFERENCE_RGB.b
  )
  const obsidianLum = relativeLuminance(
    OBSIDIAN_REFERENCE_RGB.r,
    OBSIDIAN_REFERENCE_RGB.g,
    OBSIDIAN_REFERENCE_RGB.b
  )

  const contrastWithWhite =
    (Math.max(swatchLum, whiteLum) + 0.05) / (Math.min(swatchLum, whiteLum) + 0.05)
  const contrastWithObsidian =
    (Math.max(swatchLum, obsidianLum) + 0.05) / (Math.min(swatchLum, obsidianLum) + 0.05)

  return contrastWithWhite >= contrastWithObsidian ? '#ffffff' : '#090b0c'
}

export function formatAllFormatsJson(formats: readonly ConvertedColorFormat[]): string {
  const payload: Record<string, string> = {}
  for (const format of formats) {
    payload[format.id] = format.value
  }
  return JSON.stringify(payload, null, 2)
}

/**
 * Finds the nearest named palette token using Euclidean distance in sRGB byte space.
 */
export function findClosestColorName(r: number, g: number, b: number): string {
  const cr = clampByte(r)
  const cg = clampByte(g)
  const cb = clampByte(b)
  let best = 'custom'
  let minDist = Infinity
  for (const [name, kr, kg, kb] of KNOWN_COLOR_NAMES) {
    const d = (cr - kr) ** 2 + (cg - kg) ** 2 + (cb - kb) ** 2
    if (d < minDist) {
      minDist = d
      best = name
    }
  }
  return minDist === 0 ? best : `~${best}`
}

const COLOR_SCALE_LIGHT_STOPS: ReadonlyArray<{ stop: ColorScaleStop; lightness: number }> = [
  { stop: 50, lightness: 96 },
  { stop: 100, lightness: 91 },
  { stop: 200, lightness: 82 },
  { stop: 300, lightness: 71 },
  { stop: 400, lightness: 59 }
]

const COLOR_SCALE_DARK_FACTORS: ReadonlyArray<{
  stop: ColorScaleStop
  minLightness: number
  factor: number
}> = [
  { stop: 600, minLightness: 12, factor: 0.82 },
  { stop: 700, minLightness: 10, factor: 0.65 },
  { stop: 800, minLightness: 8, factor: 0.48 },
  { stop: 900, minLightness: 6, factor: 0.34 },
  { stop: 950, minLightness: 4, factor: 0.2 }
]

export function buildColorScale(h: number, s: number, currentL: number): ColorScaleStep[] {
  const clampedL = clamp(Math.round(currentL), 0, 100)
  const makeStep = (stop: ColorScaleStop, lightness: number, isCurrent = false): ColorScaleStep => {
    const rgb = hslaToRgba({ h, s, l: lightness, a: 1 })
    return {
      stop,
      lightness,
      hex: rgbaToHex(rgb, true),
      rgb,
      isCurrent
    }
  }

  return [
    ...COLOR_SCALE_LIGHT_STOPS.map((entry) => makeStep(entry.stop, entry.lightness)),
    makeStep(500, clampedL, true),
    ...COLOR_SCALE_DARK_FACTORS.map((entry) =>
      makeStep(entry.stop, Math.max(entry.minLightness, Math.round(clampedL * entry.factor)))
    )
  ]
}

export function formatColorScaleCss(scale: readonly ColorScaleStep[]): string {
  return `:root {\n${scale.map((step) => `  --color-${step.stop}: ${step.hex};`).join('\n')}\n}`
}

export function formatColorScaleTailwindTheme(scale: readonly ColorScaleStep[]): string {
  return `@theme {\n${scale.map((step) => `  --color-brand-${step.stop}: ${step.hex};`).join('\n')}\n}`
}

export function buildColorHarmonies(h: number, s: number, l: number): ColorHarmonyGroup[] {
  const baseHue = Math.round(normalizeHue(h)) % 360
  const clampedS = clamp(Math.round(s), 0, 100)
  const clampedL = clamp(Math.round(l), 0, 100)
  const definitions: ReadonlyArray<{
    id: ColorHarmonyId
    name: string
    offsets: readonly number[]
  }> = [
    { id: 'complementary', name: 'Complementary', offsets: [180] },
    { id: 'analogous', name: 'Analogous', offsets: [330, 30] },
    { id: 'triadic', name: 'Triadic', offsets: [120, 240] }
  ]

  return definitions.map((def) => ({
    id: def.id,
    name: def.name,
    swatches: def.offsets.map((offset) => {
      const hue = (baseHue + offset) % 360
      const rgb = hslaToRgba({ h: hue, s: clampedS, l: clampedL, a: 1 })
      return {
        hue,
        hex: rgbaToHex(rgb, true),
        rgb
      }
    })
  }))
}

function apcaLuminance(rgb: { r: number; g: number; b: number }): number {
  const r = Math.pow(clamp(rgb.r / 255, 0, 1), 2.4)
  const g = Math.pow(clamp(rgb.g / 255, 0, 1), 2.4)
  const b = Math.pow(clamp(rgb.b / 255, 0, 1), 2.4)
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b
}

export function evaluateApcaContrast(
  foregroundRgb: RgbaColor | { r: number; g: number; b: number },
  backgroundRgb: { r: number; g: number; b: number }
): ApcaContrastResult {
  const fgWithAlpha: RgbaColor = {
    r: foregroundRgb.r,
    g: foregroundRgb.g,
    b: foregroundRgb.b,
    a: 'a' in foregroundRgb ? foregroundRgb.a : 1
  }
  const compositedFg = compositeOverBackground(fgWithAlpha, backgroundRgb)
  const softClamp = (y: number): number => (y > 0.022 ? y : y + Math.pow(0.022 - y, 1.414))
  const txtY = softClamp(apcaLuminance(compositedFg))
  const bgY = softClamp(apcaLuminance(backgroundRgb))

  let lc = 0
  if (Math.abs(bgY - txtY) >= 0.0005) {
    if (bgY > txtY) {
      const sapc = (Math.pow(bgY, 0.56) - Math.pow(txtY, 0.57)) * 1.14
      lc = (sapc < 0.1 ? 0 : sapc - 0.027) * 100
    } else {
      const sapc = (Math.pow(bgY, 0.65) - Math.pow(txtY, 0.62)) * 1.14
      lc = (sapc > -0.1 ? 0 : sapc + 0.027) * 100
    }
  }

  const absLc = Math.abs(lc)
  let tier: ApcaContrastTier = 'Low'
  let passes = false
  if (absLc >= 75) {
    tier = 'Body 14px+'
    passes = true
  } else if (absLc >= 60) {
    tier = 'Content'
    passes = true
  } else if (absLc >= 45) {
    tier = 'Large Text'
    passes = true
  } else if (absLc >= 30) {
    tier = 'Spot / UI'
  }

  return {
    lc,
    absLc,
    formattedLc: `Lc ${absLc.toFixed(1)}`,
    tier,
    passes
  }
}

export function evaluateWcagPairThresholds(ratio: number): WcagPairThreshold[] {
  return [
    { id: 'aa-normal', label: 'AA Normal', requirement: '4.5:1', passes: ratio >= 4.5 },
    { id: 'aaa-normal', label: 'AAA Normal', requirement: '7.0:1', passes: ratio >= 7 },
    { id: 'aa-large', label: 'AA Large', requirement: '3.0:1', passes: ratio >= 3 },
    { id: 'aaa-large', label: 'AAA Large', requirement: '4.5:1', passes: ratio >= 4.5 }
  ]
}

/**
 * Adjusts foreground lightness while preserving hue/saturation until target WCAG contrast is met.
 * Returns null if the target ratio is mathematically unreachable against the background.
 */
export function autoFixForegroundForContrast(
  fg: RgbaColor,
  bg: { r: number; g: number; b: number },
  targetRatio: number
): RgbaColor | null {
  const opaqueFg: RgbaColor = {
    r: clampByte(fg.r),
    g: clampByte(fg.g),
    b: clampByte(fg.b),
    a: 1
  }
  if (evaluateWcagContrast(opaqueFg, bg).ratio >= targetRatio) {
    return opaqueFg
  }

  const hsl = rgbaToHsla(opaqueFg)
  const bgLum = relativeLuminance(bg.r, bg.g, bg.b)
  const goDarker = bgLum > 0.179

  for (let step = 0; step <= 100; step++) {
    const l = goDarker ? Math.max(0, hsl.l - step) : Math.min(100, hsl.l + step)
    const candidate = hslaToRgba({ h: hsl.h, s: hsl.s, l, a: 1 })
    if (evaluateWcagContrast(candidate, bg).ratio >= targetRatio) {
      return candidate
    }
  }

  for (let step = 1; step <= 100; step++) {
    const l = goDarker ? Math.min(100, hsl.l + step) : Math.max(0, hsl.l - step)
    const candidate = hslaToRgba({ h: hsl.h, s: hsl.s, l, a: 1 })
    if (evaluateWcagContrast(candidate, bg).ratio >= targetRatio) {
      return candidate
    }
  }

  const extremes: readonly RgbaColor[] = goDarker
    ? [
        { r: 0, g: 0, b: 0, a: 1 },
        { r: 255, g: 255, b: 255, a: 1 }
      ]
    : [
        { r: 255, g: 255, b: 255, a: 1 },
        { r: 0, g: 0, b: 0, a: 1 }
      ]

  for (const candidate of extremes) {
    if (evaluateWcagContrast(candidate, bg).ratio >= targetRatio) {
      return candidate
    }
  }

  return null
}

export function formatGradientCssValue(state: GradientState): string {
  const interp = state.space === 'srgb' ? '' : ` in ${state.space}`
  if (state.type === 'linear') {
    return `linear-gradient(${Math.round(state.angle)}deg${interp}, ${state.startHex}, ${state.endHex})`
  }
  return `radial-gradient(circle${interp}, ${state.startHex}, ${state.endHex})`
}

export function formatGradientDeclaration(state: GradientState): string {
  return `background: ${formatGradientCssValue(state)};`
}

export function formatGradientTailwindClass(state: GradientState): string {
  return `bg-[${formatGradientCssValue(state).replace(/\s+/g, '_')}]`
}

export function formatGradientSummary(state: GradientState): string {
  const spaceLabel = state.space === 'srgb' ? 'srgb' : `in ${state.space}`
  return state.type === 'linear'
    ? `linear · ${Math.round(state.angle)}° · ${spaceLabel}`
    : `radial · circle · ${spaceLabel}`
}
