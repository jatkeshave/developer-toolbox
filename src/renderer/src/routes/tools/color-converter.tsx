import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Blend,
  Braces,
  Check,
  Code2,
  Contrast,
  Copy,
  Palette,
  Pipette,
  Shuffle
} from 'lucide-react'
import {
  COLOR_FORMAT_TABS,
  DEFAULT_COLOR_HEX,
  buildColorHarmonies,
  buildColorScale,
  computeAllColorFormats,
  findClosestColorName,
  formatAllFormatsJson,
  formatColorScaleCss,
  formatColorScaleTailwindTheme,
  hslaToRgba,
  hsvaToRgba,
  parseColorInput,
  pickReadableSampleTextColor,
  rgbaToHex,
  rgbaToHsla,
  rgbaToHsva
} from '@renderer/features/color/color-math'
import { ColorSpectrumPicker } from '@renderer/features/color/components/ColorSpectrumPicker'
import { ContrastCheckerPanel } from '@renderer/features/color/components/ContrastCheckerPanel'
import { GradientBuilderPanel } from '@renderer/features/color/components/GradientBuilderPanel'
import { SavedPresetsPopover } from '@renderer/features/color/components/SavedPresetsPopover'
import type {
  ColorFormatFilter,
  ColorScaleStep,
  ColorSliderModel,
  ColorWorkspaceTab,
  HsvaColor,
  RgbaColor
} from '@renderer/features/color/types'
import { useSettings } from '@renderer/features/settings/settings-context'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { Slider } from '@renderer/shadcn/ui/slider'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

const TOOL_DESCRIPTION =
  'Convert any CSS, design, print, or mobile color notation with live channel sliders and WCAG contrast checks.'

interface ColorConverterSearchParams {
  tab?: ColorWorkspaceTab
  group?: ColorFormatFilter
}

interface EyeDropperInstance {
  open: () => Promise<{ sRGBHex: string }>
}

type WindowWithEyeDropper = Window & {
  EyeDropper?: new () => EyeDropperInstance
}

function parseColorGroup(raw: unknown): ColorFormatFilter | undefined {
  if (raw === 'all' || raw === 'css' || raw === 'design' || raw === 'mobile') {
    return raw
  }
  return undefined
}

function parseWorkspaceTab(raw: unknown): ColorWorkspaceTab | undefined {
  if (raw === 'converter' || raw === 'contrast' || raw === 'gradient') {
    return raw
  }
  return undefined
}

export const Route = createFileRoute('/tools/color-converter')({
  staticData: {
    nav: {
      label: 'Color Converter',
      icon: Palette,
      category: 'design',
      order: 7,
      description: TOOL_DESCRIPTION
    }
  },
  validateSearch: (search: Record<string, unknown>): ColorConverterSearchParams => ({
    tab: parseWorkspaceTab(search.tab),
    group: parseColorGroup(search.group)
  }),
  component: ColorConverterRoute
})

interface SliderChannelDescriptor {
  id: string
  label: string
  min: number
  max: number
  value: number
  formattedValue: string
  onChange: (nextValue: number) => void
}

function ColorConverterRoute(): React.JSX.Element {
  const { tab: initialTab, group: initialGroup } = Route.useSearch()
  const { colorScheme } = useSettings()
  const isDarkCanvas = colorScheme.mode === 'dark'

  const initialColor = useMemo<RgbaColor>(
    () => parseColorInput(DEFAULT_COLOR_HEX) ?? { r: 67, g: 45, b: 215, a: 1 },
    []
  )

  const [workspaceTab, setWorkspaceTab] = useState<ColorWorkspaceTab>(initialTab ?? 'converter')
  const [color, setColor] = useState<RgbaColor>(initialColor)
  const [rgbRevision, setRgbRevision] = useState<number>(0)
  const [hue, setHue] = useState<number>(() => rgbaToHsla(initialColor).h)
  const [svSaturation, setSvSaturation] = useState<number | null>(null)
  const [sliderModel, setSliderModel] = useState<ColorSliderModel>('hsl')
  const [inputText, setInputText] = useState<string>(DEFAULT_COLOR_HEX)
  const [hasInputError, setHasInputError] = useState<boolean>(false)
  const [activeGroup, setActiveGroup] = useState<ColorFormatFilter>(initialGroup ?? 'all')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const nativePickerRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const derivedHsla = useMemo(() => rgbaToHsla(color, hue), [color, hue])
  const hsla = useMemo(() => ({ ...derivedHsla, h: hue }), [derivedHsla, hue])

  const derivedHsva = useMemo(() => rgbaToHsva(color, hue), [color, hue])
  const hsva = useMemo<HsvaColor>(
    () => ({
      ...derivedHsva,
      h: hue,
      s: derivedHsva.v === 0 && svSaturation !== null ? svSaturation : derivedHsva.s
    }),
    [derivedHsva, hue, svSaturation]
  )

  const hexOpaque = useMemo(() => rgbaToHex(color, true), [color])
  const hexFull = useMemo(() => rgbaToHex(color), [color])
  const alphaPercent = Math.round(color.a * 100)
  const closestColorName = useMemo(
    () => findClosestColorName(color.r, color.g, color.b),
    [color.r, color.g, color.b]
  )
  const sampleTextColor = useMemo(
    () => pickReadableSampleTextColor(color, isDarkCanvas),
    [color, isDarkCanvas]
  )

  const colorScale = useMemo(
    () => buildColorScale(hsla.h, hsla.s, hsla.l),
    [hsla.h, hsla.s, hsla.l]
  )
  const harmonies = useMemo(
    () => buildColorHarmonies(hsla.h, hsla.s, hsla.l),
    [hsla.h, hsla.s, hsla.l]
  )

  const allFormats = useMemo(() => computeAllColorFormats(color), [color])
  const visibleFormats = useMemo(
    () =>
      activeGroup === 'all'
        ? allFormats
        : allFormats.filter((format) => format.group === activeGroup),
    [allFormats, activeGroup]
  )

  const markCopied = (key: string, durationMs = 1000): void => {
    setCopiedKey(key)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current))
      copyTimerRef.current = null
    }, durationMs)
  }

  const handleCopyText = async (text: string, key: string, durationMs = 1000): Promise<void> => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      markCopied(key, durationMs)
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const commitRgbColor = (nextColor: RgbaColor): void => {
    if (nextColor.r !== color.r || nextColor.g !== color.g || nextColor.b !== color.b) {
      setRgbRevision((prev) => prev + 1)
    }
    setColor(nextColor)
  }

  const applyExternalColor = (nextColor: RgbaColor, nextInputText?: string): void => {
    commitRgbColor(nextColor)
    setHue(rgbaToHsva(nextColor, hue).h)
    setSvSaturation(null)
    if (nextInputText !== undefined) {
      setInputText(nextInputText)
    } else {
      setInputText(rgbaToHex(nextColor))
    }
    setHasInputError(false)
  }

  const handleTextInputChange = (rawValue: string): void => {
    setInputText(rawValue)
    const parsed = parseColorInput(rawValue)
    if (parsed) {
      commitRgbColor(parsed)
      setHue(rgbaToHsva(parsed, hue).h)
      setSvSaturation(null)
      setHasInputError(false)
    } else {
      setHasInputError(true)
    }
  }

  const handleNativePickerChange = (hex: string): void => {
    const parsed = parseColorInput(hex)
    if (!parsed) return
    applyExternalColor({ ...parsed, a: color.a })
  }

  const handleEyeDropper = async (): Promise<void> => {
    const eyeDropperCtor = (window as WindowWithEyeDropper).EyeDropper
    if (eyeDropperCtor) {
      try {
        const result = await new eyeDropperCtor().open()
        const parsed = parseColorInput(result.sRGBHex)
        if (parsed) {
          applyExternalColor({ ...parsed, a: color.a })
        }
      } catch {
        // User cancelled EyeDropper or platform denied capture
      }
      return
    }
    nativePickerRef.current?.click()
  }

  const handleSvChange = (nextS: number, nextV: number): void => {
    const nextColor = hsvaToRgba({ h: hue, s: nextS, v: nextV, a: color.a })
    commitRgbColor(nextColor)
    setSvSaturation(nextV === 0 ? nextS : null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleHueChange = (nextHue: number): void => {
    const normalizedHue = ((Math.round(nextHue) % 360) + 360) % 360
    const nextColor = hsvaToRgba({
      h: normalizedHue,
      s: derivedHsva.s,
      v: derivedHsva.v,
      a: color.a
    })
    setHue(normalizedHue)
    commitRgbColor(nextColor)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleSwatchOrPresetSelect = (hex: string): void => {
    const parsed = parseColorInput(hex)
    if (!parsed) return
    applyExternalColor({ ...parsed, a: color.a })
  }

  const handleHslSliderChange = (channel: 'h' | 's' | 'l', rawValue: number): void => {
    const nextH = channel === 'h' ? ((Math.round(rawValue) % 360) + 360) % 360 : hue
    const nextS = channel === 's' ? rawValue : hsla.s
    const nextL = channel === 'l' ? rawValue : hsla.l
    const nextColor = hslaToRgba({ h: nextH, s: nextS, l: nextL, a: color.a })
    if (channel === 'h') {
      setHue(nextH)
    }
    commitRgbColor(nextColor)
    setSvSaturation(null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleRgbSliderChange = (channel: 'r' | 'g' | 'b', rawValue: number): void => {
    const nextColor: RgbaColor = {
      ...color,
      [channel]: Math.max(0, Math.min(255, Math.round(rawValue)))
    }
    commitRgbColor(nextColor)
    setHue(rgbaToHsva(nextColor, hue).h)
    setSvSaturation(null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleHsvSliderChange = (channel: 'h' | 's' | 'v', rawValue: number): void => {
    const nextH = channel === 'h' ? ((Math.round(rawValue) % 360) + 360) % 360 : hue
    const nextS = channel === 's' ? rawValue : hsva.s
    const nextV = channel === 'v' ? rawValue : hsva.v
    const nextColor = hsvaToRgba({ h: nextH, s: nextS, v: nextV, a: color.a })
    if (channel === 'h') {
      setHue(nextH)
    }
    commitRgbColor(nextColor)
    setSvSaturation(nextV === 0 ? nextS : null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleOpacityChange = (rawAlphaPercent: number): void => {
    const nextAlpha = Math.max(0, Math.min(100, rawAlphaPercent)) / 100
    const nextColor: RgbaColor = { ...color, a: nextAlpha }
    setColor(nextColor)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleScaleSelect = (step: ColorScaleStep): void => {
    if (step.isCurrent) return
    const nextColor: RgbaColor = { ...step.rgb, a: color.a }
    commitRgbColor(nextColor)
    setSvSaturation(null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleHarmonySelect = (hex: string, targetHue: number): void => {
    const parsed = parseColorInput(hex)
    if (!parsed) return
    const nextColor: RgbaColor = { ...parsed, a: color.a }
    commitRgbColor(nextColor)
    setHue(targetHue)
    setSvSaturation(null)
    setInputText(rgbaToHex(nextColor))
    setHasInputError(false)
  }

  const handleRandomColor = (): void => {
    const nextColor: RgbaColor = {
      r: Math.floor(Math.random() * 256),
      g: Math.floor(Math.random() * 256),
      b: Math.floor(Math.random() * 256),
      a: 1
    }
    applyExternalColor(nextColor)
  }

  const handleGroupChange = (nextValue: string): void => {
    const parsed = parseColorGroup(nextValue)
    if (parsed) {
      setActiveGroup(parsed)
    }
  }

  const handleWorkspaceTabChange = (nextValue: string): void => {
    const parsed = parseWorkspaceTab(nextValue)
    if (parsed) {
      setWorkspaceTab(parsed)
    }
  }

  const handleSliderModelChange = (nextValue: string): void => {
    if (nextValue === 'hsl' || nextValue === 'rgb' || nextValue === 'hsv') {
      setSliderModel(nextValue)
    }
  }

  const sliderChannels: SliderChannelDescriptor[] =
    sliderModel === 'rgb'
      ? [
          {
            id: 'r',
            label: 'Red',
            min: 0,
            max: 255,
            value: color.r,
            formattedValue: `${color.r}`,
            onChange: (val) => handleRgbSliderChange('r', val)
          },
          {
            id: 'g',
            label: 'Green',
            min: 0,
            max: 255,
            value: color.g,
            formattedValue: `${color.g}`,
            onChange: (val) => handleRgbSliderChange('g', val)
          },
          {
            id: 'b',
            label: 'Blue',
            min: 0,
            max: 255,
            value: color.b,
            formattedValue: `${color.b}`,
            onChange: (val) => handleRgbSliderChange('b', val)
          }
        ]
      : sliderModel === 'hsv'
        ? [
            {
              id: 'hsv-h',
              label: 'Hue',
              min: 0,
              max: 360,
              value: hsva.h,
              formattedValue: `${hsva.h}°`,
              onChange: (val) => handleHsvSliderChange('h', val)
            },
            {
              id: 'hsv-s',
              label: 'Saturation',
              min: 0,
              max: 100,
              value: hsva.s,
              formattedValue: `${hsva.s}%`,
              onChange: (val) => handleHsvSliderChange('s', val)
            },
            {
              id: 'hsv-v',
              label: 'Value',
              min: 0,
              max: 100,
              value: hsva.v,
              formattedValue: `${hsva.v}%`,
              onChange: (val) => handleHsvSliderChange('v', val)
            }
          ]
        : [
            {
              id: 'hsl-h',
              label: 'Hue',
              min: 0,
              max: 360,
              value: hsla.h,
              formattedValue: `${hsla.h}°`,
              onChange: (val) => handleHslSliderChange('h', val)
            },
            {
              id: 'hsl-s',
              label: 'Saturation',
              min: 0,
              max: 100,
              value: hsla.s,
              formattedValue: `${hsla.s}%`,
              onChange: (val) => handleHslSliderChange('s', val)
            },
            {
              id: 'hsl-l',
              label: 'Lightness',
              min: 0,
              max: 100,
              value: hsla.l,
              formattedValue: `${hsla.l}%`,
              onChange: (val) => handleHslSliderChange('l', val)
            }
          ]

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight">Color Converter</h2>
            <Badge variant="secondary">15 Formats</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{TOOL_DESCRIPTION}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" onClick={handleRandomColor}>
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            Random
          </Button>
          <Button
            type="button"
            onClick={() => void handleCopyText(formatAllFormatsJson(allFormats), 'copy-all', 1200)}
          >
            {copiedKey === 'copy-all' ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied JSON
              </>
            ) : (
              <>
                <Braces className="h-4 w-4" aria-hidden="true" />
                Copy All JSON
              </>
            )}
          </Button>
        </div>
      </header>

      <Tabs value={workspaceTab} onValueChange={handleWorkspaceTabChange} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <TabsList aria-label="Color workspace views">
            <TabsTrigger value="converter">
              <Palette
                className={cn('h-3.5 w-3.5', workspaceTab === 'converter' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Color Converter</span>
            </TabsTrigger>
            <TabsTrigger value="contrast">
              <Contrast
                className={cn('h-3.5 w-3.5', workspaceTab === 'contrast' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Contrast Checker</span>
            </TabsTrigger>
            <TabsTrigger value="gradient">
              <Blend
                className={cn('h-3.5 w-3.5', workspaceTab === 'gradient' && 'text-primary')}
                aria-hidden="true"
              />
              <span>Gradient Builder</span>
            </TabsTrigger>
          </TabsList>
          <span className="text-xs font-medium text-muted-foreground">
            Active color syncs across all tabs
          </span>
        </div>

        <TabsContent value="converter" keepMounted className="space-y-4">
          <section
            className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
            aria-label="Color input and inspector"
          >
            <Card className="justify-between lg:col-span-5">
              <CardContent className="flex h-full flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="cc-alpha-checkerboard relative h-24 w-full overflow-hidden rounded-lg border border-border">
                    <div
                      data-testid="live-swatch"
                      className="flex h-full w-full flex-col justify-between p-3 transition-colors duration-150 ease-out"
                      style={{
                        backgroundColor: `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="rounded-md border border-border/60 bg-background/90 px-2 py-0.5 font-mono text-xs text-foreground shadow-xs">
                            {hexFull}
                          </span>
                          <span className="truncate rounded-md border border-border/60 bg-background/90 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-xs">
                            {closestColorName}
                          </span>
                        </div>
                        <span className="shrink-0 rounded-md border border-border/60 bg-background/90 px-2 py-0.5 font-mono text-xs tabular-nums text-foreground shadow-xs">
                          {alphaPercent}% alpha
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between">
                        <span
                          className="text-base font-medium tracking-tight"
                          style={{ color: sampleTextColor }}
                        >
                          Aa Sample Text
                        </span>
                      </div>
                    </div>
                  </div>

                  <ColorSpectrumPicker
                    hsva={hsva}
                    activeHexOpaque={hexOpaque}
                    onSvChange={handleSvChange}
                    onHueChange={handleHueChange}
                    onSwatchSelect={handleSwatchOrPresetSelect}
                  />

                  <div className="space-y-1.5">
                    <Label htmlFor="color-input-text">Color Input</Label>
                    <div className="flex items-center gap-2">
                      <input
                        ref={nativePickerRef}
                        id="color-picker-native"
                        type="color"
                        value={hexOpaque}
                        onChange={(event) => handleNativePickerChange(event.target.value)}
                        aria-label="Pick color visually"
                        className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
                      />
                      <Input
                        id="color-input-text"
                        type="text"
                        value={inputText}
                        onChange={(event) => handleTextInputChange(event.target.value)}
                        placeholder="Enter #HEX, rgb(), hsl(), oklch(), lab()..."
                        aria-invalid={hasInputError}
                        className="flex-1 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        title="Pick color from screen"
                        aria-label="Pick color from screen"
                        onClick={() => void handleEyeDropper()}
                      >
                        <Pipette className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                    {hasInputError ? (
                      <p role="alert" className="text-xs text-destructive">
                        Unrecognized color syntax. Showing last valid color ({hexFull}).
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Supports HEX, RGB, HSL, HWB, OKLCH, OKLab, Lab, LCH, and CSS named colors.
                      </p>
                    )}
                  </div>
                </div>

                <SavedPresetsPopover
                  activeHexOpaque={hexOpaque}
                  onSelectPreset={handleSwatchOrPresetSelect}
                />
              </CardContent>
            </Card>

            <Card className="justify-between lg:col-span-7">
              <CardContent className="flex h-full flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-medium">Channel Adjustments</h3>
                    <Tabs value={sliderModel} onValueChange={handleSliderModelChange}>
                      <TabsList
                        aria-label="Slider color model"
                        className="h-7 group-data-horizontal/tabs:h-7"
                      >
                        <TabsTrigger value="hsl" className="px-2 text-xs">
                          HSL
                        </TabsTrigger>
                        <TabsTrigger value="rgb" className="px-2 text-xs">
                          RGB
                        </TabsTrigger>
                        <TabsTrigger value="hsv" className="px-2 text-xs">
                          HSV
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                    {sliderChannels.map((channel) => (
                      <div key={channel.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">{channel.label}</span>
                          <span className="font-mono tabular-nums text-muted-foreground">
                            {channel.formattedValue}
                          </span>
                        </div>
                        <Slider
                          aria-label={channel.label}
                          min={channel.min}
                          max={channel.max}
                          step={1}
                          value={[channel.value]}
                          onValueChange={(value) =>
                            channel.onChange(Array.isArray(value) ? value[0] : value)
                          }
                        />
                      </div>
                    ))}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">Opacity</span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {alphaPercent}%
                        </span>
                      </div>
                      <Slider
                        aria-label="Opacity"
                        min={0}
                        max={100}
                        step={1}
                        value={[alphaPercent]}
                        onValueChange={(value) =>
                          handleOpacityChange(Array.isArray(value) ? value[0] : value)
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">50–950 Scale</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          void handleCopyText(formatColorScaleCss(colorScale), 'scale-css', 1200)
                        }
                      >
                        {copiedKey === 'scale-css' ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy CSS</span>
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          void handleCopyText(
                            formatColorScaleTailwindTheme(colorScale),
                            'scale-theme',
                            1200
                          )
                        }
                      >
                        {copiedKey === 'scale-theme' ? (
                          <>
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Code2 className="h-3 w-3" aria-hidden="true" />
                            <span>Copy @theme</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-11 gap-1">
                    {colorScale.map((step) => (
                      <button
                        key={step.stop}
                        type="button"
                        title={`${step.stop}: ${step.hex}`}
                        aria-label={`Apply stop ${step.stop} (${step.hex})`}
                        aria-pressed={step.isCurrent}
                        onClick={() => handleScaleSelect(step)}
                        className="group flex cursor-pointer flex-col items-center gap-1 focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            'block h-6 w-full rounded-md border border-border transition-transform duration-150 group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-ring',
                            step.isCurrent && 'ring-2 ring-primary ring-offset-1 ring-offset-card'
                          )}
                          style={{ backgroundColor: step.hex }}
                        />
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                          {step.stop}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">Color Harmonies</span>
                    <span className="text-[11px] text-muted-foreground">
                      Click any swatch to inspect
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {harmonies.map((group) => (
                      <div key={group.id} className="space-y-1">
                        <span className="block text-[11px] font-medium text-muted-foreground">
                          {group.name}
                        </span>
                        <div className="flex gap-1">
                          {group.swatches.map((swatch, idx) => (
                            <button
                              key={`${group.id}-${swatch.hue}-${idx}`}
                              type="button"
                              title={swatch.hex}
                              aria-label={`Apply ${group.name} harmony ${swatch.hex}`}
                              onClick={() => handleHarmonySelect(swatch.hex, swatch.hue)}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background p-1 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                            >
                              <span
                                className="h-5 w-5 shrink-0 rounded-sm border border-border"
                                style={{ backgroundColor: swatch.hex }}
                                aria-hidden="true"
                              />
                              <span className="truncate font-mono text-[11px] text-foreground">
                                {swatch.hex}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3" aria-label="Converted color formats">
            <Tabs value={activeGroup} onValueChange={handleGroupChange} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-medium">Converted Notations</h3>
                <TabsList aria-label="Color format groups">
                  {COLOR_FORMAT_TABS.map((tab) => (
                    <TabsTrigger key={tab.id} value={tab.id}>
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {visibleFormats.map((format) => {
                  const isCopied = copiedKey === format.id
                  return (
                    <Card key={format.id} size="sm" className="justify-between">
                      <CardContent className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-medium text-card-foreground">
                              {format.label}
                            </span>
                            <Badge variant="secondary">{format.tag}</Badge>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            aria-label={`Copy ${format.label} value`}
                            onClick={() => void handleCopyText(format.value, format.id)}
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3 w-3" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </Button>
                        </div>
                        <code
                          className="block w-full truncate rounded-md bg-muted px-2 py-1 font-mono text-xs text-foreground select-all"
                          title={format.value}
                        >
                          {format.value}
                        </code>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </Tabs>
          </section>
        </TabsContent>

        <TabsContent value="contrast" keepMounted className="space-y-4">
          <ContrastCheckerPanel activeColor={color} activeRgbRevision={rgbRevision} />
        </TabsContent>

        <TabsContent value="gradient" keepMounted className="space-y-4">
          <GradientBuilderPanel activeHexOpaque={hexOpaque} />
        </TabsContent>
      </Tabs>
    </section>
  )
}
