import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Check, Code2, Copy } from 'lucide-react'
import {
  formatGradientCssValue,
  formatGradientDeclaration,
  formatGradientSummary,
  formatGradientTailwindClass,
  parseColorInput,
  rgbaToHex
} from '@renderer/features/color/color-math'
import type {
  GradientColorSpace,
  GradientState,
  GradientType
} from '@renderer/features/color/types'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { Slider } from '@renderer/shadcn/ui/slider'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

export interface GradientBuilderPanelProps {
  activeHexOpaque: string
}

const DEFAULT_GRADIENT_STATE: GradientState = {
  type: 'linear',
  space: 'oklch',
  angle: 135,
  startHex: '#432dd7',
  endHex: '#0ea5e9'
}

function normalizeOpaqueHex(value: string, fallback: string): string {
  const parsed = parseColorInput(value)
  return parsed ? rgbaToHex(parsed, true) : fallback
}

export function GradientBuilderPanel({
  activeHexOpaque
}: GradientBuilderPanelProps): React.JSX.Element {
  const [gradient, setGradient] = useState<GradientState>(DEFAULT_GRADIENT_STATE)
  const [startInput, setStartInput] = useState<string>(DEFAULT_GRADIENT_STATE.startHex)
  const [startError, setStartError] = useState<boolean>(false)
  const [endInput, setEndInput] = useState<string>(DEFAULT_GRADIENT_STATE.endHex)
  const [endError, setEndError] = useState<boolean>(false)
  const [copiedTarget, setCopiedTarget] = useState<'css' | 'tailwind' | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return (): void => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const gradientCssValue = useMemo(() => formatGradientCssValue(gradient), [gradient])
  const gradientDeclaration = useMemo(() => formatGradientDeclaration(gradient), [gradient])
  const gradientTailwind = useMemo(() => formatGradientTailwindClass(gradient), [gradient])
  const gradientSummary = useMemo(() => formatGradientSummary(gradient), [gradient])

  const startPickerHex = useMemo(
    () => normalizeOpaqueHex(gradient.startHex, '#432dd7'),
    [gradient.startHex]
  )
  const endPickerHex = useMemo(
    () => normalizeOpaqueHex(gradient.endHex, '#0ea5e9'),
    [gradient.endHex]
  )

  const handleCopy = async (text: string, target: 'css' | 'tailwind'): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedTarget(target)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTarget((current) => (current === target ? null : current))
        copyTimerRef.current = null
      }, 1200)
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const handleTypeChange = (value: string): void => {
    if (value === 'linear' || value === 'radial') {
      setGradient((prev) => ({ ...prev, type: value as GradientType }))
    }
  }

  const handleSpaceChange = (value: string): void => {
    if (value === 'oklch' || value === 'srgb' || value === 'hsl') {
      setGradient((prev) => ({ ...prev, space: value as GradientColorSpace }))
    }
  }

  const handleStartPickerChange = (hex: string): void => {
    setGradient((prev) => ({ ...prev, startHex: hex }))
    setStartInput(hex)
    setStartError(false)
  }

  const handleStartTextChange = (raw: string): void => {
    setStartInput(raw)
    const parsed = parseColorInput(raw)
    if (parsed) {
      setGradient((prev) => ({ ...prev, startHex: rgbaToHex(parsed) }))
      setStartError(false)
    } else {
      setStartError(true)
    }
  }

  const handleEndPickerChange = (hex: string): void => {
    setGradient((prev) => ({ ...prev, endHex: hex }))
    setEndInput(hex)
    setEndError(false)
  }

  const handleEndTextChange = (raw: string): void => {
    setEndInput(raw)
    const parsed = parseColorInput(raw)
    if (parsed) {
      setGradient((prev) => ({ ...prev, endHex: rgbaToHex(parsed) }))
      setEndError(false)
    } else {
      setEndError(true)
    }
  }

  const handleSwapStops = (): void => {
    const nextStart = gradient.endHex
    const nextEnd = gradient.startHex
    setGradient((prev) => ({
      ...prev,
      startHex: prev.endHex,
      endHex: prev.startHex
    }))
    setStartInput(nextStart)
    setEndInput(nextEnd)
    setStartError(false)
    setEndError(false)
  }

  const handleSyncActiveStart = (): void => {
    setGradient((prev) => ({ ...prev, startHex: activeHexOpaque }))
    setStartInput(activeHexOpaque)
    setStartError(false)
  }

  return (
    <section
      className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
      aria-label="CSS Gradient Builder"
    >
      <Card className="justify-between lg:col-span-5">
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-medium">Gradient Controls</h3>
            <Button type="button" variant="outline" size="xs" onClick={handleSwapStops}>
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Swap Stops</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">Type</span>
              <Tabs value={gradient.type} onValueChange={handleTypeChange}>
                <TabsList
                  aria-label="Gradient type"
                  className="h-7 w-full group-data-horizontal/tabs:h-7"
                >
                  <TabsTrigger value="linear" className="text-xs">
                    Linear
                  </TabsTrigger>
                  <TabsTrigger value="radial" className="text-xs">
                    Radial
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Color Space
              </span>
              <Tabs value={gradient.space} onValueChange={handleSpaceChange}>
                <TabsList
                  aria-label="Gradient interpolation space"
                  className="h-7 w-full group-data-horizontal/tabs:h-7"
                >
                  <TabsTrigger value="oklch" className="px-1.5 text-xs">
                    OKLCH
                  </TabsTrigger>
                  <TabsTrigger value="srgb" className="px-1.5 text-xs">
                    sRGB
                  </TabsTrigger>
                  <TabsTrigger value="hsl" className="px-1.5 text-xs">
                    HSL
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>

          {gradient.type === 'linear' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Angle</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {gradient.angle}°
                </span>
              </div>
              <Slider
                aria-label="Gradient angle"
                min={0}
                max={360}
                step={1}
                value={[gradient.angle]}
                onValueChange={(value) => {
                  const nextAngle = Array.isArray(value) ? value[0] : value
                  setGradient((prev) => ({ ...prev, angle: nextAngle }))
                }}
              />
            </div>
          ) : null}

          <div className="space-y-1.5 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="grad-start-hex" className="text-xs">
                Start Color
              </Label>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={handleSyncActiveStart}
                className="h-auto px-0 text-[11px]"
              >
                Use Active Color
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="grad-start-picker"
                type="color"
                value={startPickerHex}
                onChange={(event) => handleStartPickerChange(event.target.value)}
                aria-label="Pick gradient start color"
                className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
              />
              <Input
                id="grad-start-hex"
                type="text"
                value={startInput}
                onChange={(event) => handleStartTextChange(event.target.value)}
                aria-invalid={startError}
                className="flex-1 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="grad-end-hex" className="text-xs">
              End Color
            </Label>
            <div className="flex items-center gap-2">
              <input
                id="grad-end-picker"
                type="color"
                value={endPickerHex}
                onChange={(event) => handleEndPickerChange(event.target.value)}
                aria-label="Pick gradient end color"
                className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
              />
              <Input
                id="grad-end-hex"
                type="text"
                value={endInput}
                onChange={(event) => handleEndTextChange(event.target.value)}
                aria-invalid={endError}
                className="flex-1 font-mono text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="justify-between lg:col-span-7">
        <CardContent className="flex h-full flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-medium">Live Gradient Preview</h3>
            <span className="font-mono text-xs text-muted-foreground">{gradientSummary}</span>
          </div>

          <div className="cc-alpha-checkerboard min-h-[220px] flex-1 overflow-hidden rounded-lg border border-border">
            <div className="h-full min-h-[220px] w-full" style={{ background: gradientCssValue }} />
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">Generated Output</span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void handleCopy(gradientDeclaration, 'css')}
                >
                  {copiedTarget === 'css' ? (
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
                  onClick={() => void handleCopy(gradientTailwind, 'tailwind')}
                >
                  {copiedTarget === 'tailwind' ? (
                    <>
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Code2 className="h-3 w-3" aria-hidden="true" />
                      <span>Copy Tailwind</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
            <code
              className="block w-full truncate rounded-md bg-muted px-3 py-2 font-mono text-xs text-foreground select-all"
              title={gradientDeclaration}
            >
              {gradientDeclaration}
            </code>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
