import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Plus, RotateCcw, Search, Sparkles, Wand2, X } from 'lucide-react'
import {
  DEFAULT_PINNED_CONTRAST_TARGETS,
  autoFixForegroundForContrast,
  evaluateApcaContrast,
  evaluateWcagContrast,
  evaluateWcagPairThresholds,
  parseColorInput,
  rgbaToHex
} from '@renderer/features/color/color-math'
import type {
  ContrastTarget,
  ContrastTargetFilter,
  CvdSimulationMode,
  RgbaColor,
  WcagContrastResult
} from '@renderer/features/color/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@renderer/shadcn/ui/tooltip'

export interface ContrastCheckerPanelProps {
  activeColor: RgbaColor
  activeRgbRevision?: number
}

interface ForegroundOverride {
  syncToken: string
  color: RgbaColor
  input: string
  hasError: boolean
}

const DEFAULT_BACKGROUND_RGB: RgbaColor = { r: 255, g: 255, b: 255, a: 1 }
const DEFAULT_CUSTOM_TARGET_HEX = '#161b1d'

function WcagStatusBadges({ result }: { result: WcagContrastResult }): React.JSX.Element {
  if (result.passesAAA) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
          AAA
        </Badge>
        <Badge variant="secondary">AA</Badge>
      </div>
    )
  }

  if (result.passesAA) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
          AA
        </Badge>
      </div>
    )
  }

  if (result.passesLargeAA) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <Badge variant="secondary">Large AA</Badge>
      </div>
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Badge variant="secondary" className="text-muted-foreground">
        Fail AA
      </Badge>
    </div>
  )
}

function AutoFixActionButton({
  label,
  fixedColor,
  unreachableReason,
  icon,
  onApply
}: {
  label: string
  fixedColor: RgbaColor | null
  unreachableReason: string
  icon: React.ReactNode
  onApply: (color: RgbaColor) => void
}): React.JSX.Element {
  if (fixedColor !== null) {
    return (
      <Button type="button" variant="outline" size="xs" onClick={() => onApply(fixedColor)}>
        {icon}
        <span>{label}</span>
      </Button>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex cursor-not-allowed" tabIndex={0} />}>
        <Button type="button" variant="outline" size="xs" disabled>
          {icon}
          <span>{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{unreachableReason}</TooltipContent>
    </Tooltip>
  )
}

export function ContrastCheckerPanel({
  activeColor,
  activeRgbRevision = 0
}: ContrastCheckerPanelProps): React.JSX.Element {
  const syncToken = `${activeRgbRevision}:${activeColor.r},${activeColor.g},${activeColor.b}`
  const [fgOverride, setFgOverride] = useState<ForegroundOverride | null>(null)

  const syncedFg: RgbaColor = useMemo(
    () => ({
      r: activeColor.r,
      g: activeColor.g,
      b: activeColor.b,
      a: 1
    }),
    [activeColor.r, activeColor.g, activeColor.b]
  )
  const activeOverride = fgOverride?.syncToken === syncToken ? fgOverride : null
  const pairFg = activeOverride ? activeOverride.color : syncedFg
  const fgInput = activeOverride ? activeOverride.input : rgbaToHex(syncedFg, true)
  const fgError = activeOverride ? activeOverride.hasError : false

  const [pairBg, setPairBg] = useState<RgbaColor>(DEFAULT_BACKGROUND_RGB)
  const [bgInput, setBgInput] = useState<string>('#ffffff')
  const [bgError, setBgError] = useState<boolean>(false)

  const [cvdMode, setCvdMode] = useState<CvdSimulationMode>('normal')

  const [addInput, setAddInput] = useState<string>(DEFAULT_CUSTOM_TARGET_HEX)
  const [customTargets, setCustomTargets] = useState<ContrastTarget[]>([])
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [filterMode, setFilterMode] = useState<ContrastTargetFilter>('all')

  const customListRootRef = useRef<HTMLDivElement | null>(null)
  const pendingScrollToBottomRef = useRef<boolean>(false)

  useEffect(() => {
    if (!pendingScrollToBottomRef.current) return
    pendingScrollToBottomRef.current = false
    const viewport = customListRootRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]'
    )
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight
    }
  }, [customTargets.length])

  const fgHex = useMemo(() => rgbaToHex(pairFg, true), [pairFg])
  const bgHex = useMemo(() => rgbaToHex(pairBg, true), [pairBg])

  const wcagResult = useMemo(() => evaluateWcagContrast(pairFg, pairBg), [pairFg, pairBg])
  const apcaResult = useMemo(() => evaluateApcaContrast(pairFg, pairBg), [pairFg, pairBg])
  const thresholds = useMemo(() => evaluateWcagPairThresholds(wcagResult.ratio), [wcagResult.ratio])

  const fixAA = useMemo(
    () => (wcagResult.ratio < 4.5 ? autoFixForegroundForContrast(pairFg, pairBg, 4.5) : null),
    [pairFg, pairBg, wcagResult.ratio]
  )
  const fixAAA = useMemo(
    () => (wcagResult.ratio < 7 ? autoFixForegroundForContrast(pairFg, pairBg, 7.0) : null),
    [pairFg, pairBg, wcagResult.ratio]
  )

  const parsedAddColor = useMemo(() => parseColorInput(addInput), [addInput])
  const addPickerHex = useMemo(
    () => (parsedAddColor ? rgbaToHex(parsedAddColor, true) : DEFAULT_CUSTOM_TARGET_HEX),
    [parsedAddColor]
  )

  const pinnedResults = useMemo(
    () =>
      DEFAULT_PINNED_CONTRAST_TARGETS.map((target) => ({
        target,
        result: evaluateWcagContrast(pairFg, target)
      })),
    [pairFg]
  )

  const filteredCustomResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return customTargets
      .map((target) => ({
        target,
        result: evaluateWcagContrast(pairFg, target)
      }))
      .filter(({ target, result }) => {
        if (filterMode === 'pass' && result.ratio < 4.5) return false
        if (filterMode === 'fail' && result.ratio >= 4.5) return false
        if (
          query &&
          !target.hex.toLowerCase().includes(query) &&
          !target.label.toLowerCase().includes(query)
        ) {
          return false
        }
        return true
      })
  }, [customTargets, pairFg, filterMode, searchQuery])

  const handleFgTextChange = (raw: string): void => {
    const parsed = parseColorInput(raw)
    if (parsed) {
      setFgOverride({
        syncToken,
        color: { r: parsed.r, g: parsed.g, b: parsed.b, a: 1 },
        input: raw,
        hasError: false
      })
    } else {
      setFgOverride({
        syncToken,
        color: pairFg,
        input: raw,
        hasError: true
      })
    }
  }

  const handleFgPickerChange = (hex: string): void => {
    const parsed = parseColorInput(hex)
    if (!parsed) return
    setFgOverride({
      syncToken,
      color: { r: parsed.r, g: parsed.g, b: parsed.b, a: 1 },
      input: hex,
      hasError: false
    })
  }

  const handleBgTextChange = (raw: string): void => {
    setBgInput(raw)
    const parsed = parseColorInput(raw)
    if (parsed) {
      setPairBg({ r: parsed.r, g: parsed.g, b: parsed.b, a: 1 })
      setBgError(false)
    } else {
      setBgError(true)
    }
  }

  const handleBgPickerChange = (hex: string): void => {
    const parsed = parseColorInput(hex)
    if (!parsed) return
    setPairBg({ r: parsed.r, g: parsed.g, b: parsed.b, a: 1 })
    setBgInput(hex)
    setBgError(false)
  }

  const handleSwapPair = (): void => {
    const nextFg = pairBg
    const nextBg = pairFg
    setFgOverride({
      syncToken,
      color: nextFg,
      input: rgbaToHex(nextFg, true),
      hasError: false
    })
    setPairBg(nextBg)
    setBgInput(rgbaToHex(nextBg, true))
    setBgError(false)
  }

  const handleApplyAutoFix = (fixed: RgbaColor): void => {
    const normalized: RgbaColor = { r: fixed.r, g: fixed.g, b: fixed.b, a: 1 }
    setFgOverride({
      syncToken,
      color: normalized,
      input: rgbaToHex(normalized, true),
      hasError: false
    })
  }

  const handleCvdModeChange = (value: string): void => {
    if (
      value === 'normal' ||
      value === 'protanopia' ||
      value === 'deuteranopia' ||
      value === 'tritanopia'
    ) {
      setCvdMode(value)
    }
  }

  const handleFilterModeChange = (value: string): void => {
    if (value === 'all' || value === 'pass' || value === 'fail') {
      setFilterMode(value)
    }
  }

  const handleAddCustomTarget = (): void => {
    if (!parsedAddColor) return
    const hex = rgbaToHex(parsedAddColor, true)
    const lowerHex = hex.toLowerCase()
    const existsDefault = DEFAULT_PINNED_CONTRAST_TARGETS.some(
      (target) => target.hex.toLowerCase() === lowerHex
    )
    const existsCustom = customTargets.some((target) => target.hex.toLowerCase() === lowerHex)
    if (existsDefault || existsCustom) return

    pendingScrollToBottomRef.current = true
    setCustomTargets((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${hex.slice(1)}`,
        label: 'Custom',
        hex,
        r: parsedAddColor.r,
        g: parsedAddColor.g,
        b: parsedAddColor.b
      }
    ])
  }

  const handleResetCustomTargets = (): void => {
    setCustomTargets([])
    setFilterMode('all')
    setSearchQuery('')
  }

  const handleRemoveCustomTarget = (id: string): void => {
    setCustomTargets((prev) => prev.filter((target) => target.id !== id))
  }

  return (
    <div className="space-y-4">
      <section
        className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
        aria-label="Foreground and background contrast inspector"
      >
        <Card className="justify-between lg:col-span-5">
          <CardContent className="flex h-full flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-medium">Color Pair</h3>
                <Button type="button" variant="outline" size="xs" onClick={handleSwapPair}>
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Swap</span>
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contrast-fg-hex" className="text-xs">
                  Foreground (Text)
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    id="contrast-fg-picker"
                    type="color"
                    value={fgHex}
                    onChange={(event) => handleFgPickerChange(event.target.value)}
                    aria-label="Pick foreground color"
                    className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
                  />
                  <Input
                    id="contrast-fg-hex"
                    type="text"
                    value={fgInput}
                    onChange={(event) => handleFgTextChange(event.target.value)}
                    aria-invalid={fgError}
                    className="flex-1 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contrast-bg-hex" className="text-xs">
                  Background (Surface)
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    id="contrast-bg-picker"
                    type="color"
                    value={bgHex}
                    onChange={(event) => handleBgPickerChange(event.target.value)}
                    aria-label="Pick background color"
                    className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
                  />
                  <Input
                    id="contrast-bg-hex"
                    type="text"
                    value={bgInput}
                    onChange={(event) => handleBgTextChange(event.target.value)}
                    aria-invalid={bgError}
                    className="flex-1 font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    WCAG 2.1 Ratio
                  </span>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {wcagResult.formattedRatio}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    APCA (WCAG 3)
                  </span>
                  <div className="flex items-center justify-end gap-1.5">
                    <span className="font-mono text-base font-medium tabular-nums text-foreground">
                      {apcaResult.formattedLc}
                    </span>
                    <Badge
                      variant={apcaResult.passes ? 'outline' : 'secondary'}
                      className={cn(
                        apcaResult.passes
                          ? 'border-primary/25 bg-primary/10 text-primary'
                          : 'text-muted-foreground'
                      )}
                    >
                      {apcaResult.tier}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {thresholds.map((threshold) => (
                  <div
                    key={threshold.id}
                    className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-foreground">
                        {threshold.label}
                      </span>
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {threshold.requirement}
                      </span>
                    </div>
                    <Badge
                      variant={threshold.passes ? 'outline' : 'secondary'}
                      className={cn(
                        threshold.passes
                          ? 'border-primary/25 bg-primary/10 text-primary'
                          : 'text-muted-foreground'
                      )}
                    >
                      {threshold.passes ? 'Pass' : 'Fail'}
                    </Badge>
                  </div>
                ))}
              </div>

              {wcagResult.ratio < 7 ? (
                <TooltipProvider delay={120}>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Auto-Fix Foreground
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {wcagResult.ratio < 4.5 ? (
                        <AutoFixActionButton
                          label="Fix to AA (4.5:1)"
                          fixedColor={fixAA}
                          unreachableReason="4.5:1 AA contrast is unreachable against this background luminance."
                          icon={<Wand2 className="h-3 w-3 text-primary" aria-hidden="true" />}
                          onApply={handleApplyAutoFix}
                        />
                      ) : null}
                      <AutoFixActionButton
                        label="Fix to AAA (7.0:1)"
                        fixedColor={fixAAA}
                        unreachableReason="7.0:1 AAA contrast is unreachable against this mid-luminance background."
                        icon={<Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />}
                        onApply={handleApplyAutoFix}
                      />
                    </div>
                  </div>
                </TooltipProvider>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="justify-between lg:col-span-7">
          <CardContent className="flex h-full flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-medium">Live Accessibility Preview</h3>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {fgHex} on {bgHex}
                </span>
              </div>

              <Tabs value={cvdMode} onValueChange={handleCvdModeChange}>
                <TabsList
                  aria-label="Color vision simulation"
                  className="h-7 group-data-horizontal/tabs:h-7"
                >
                  <TabsTrigger value="normal" className="px-2 text-xs">
                    Normal
                  </TabsTrigger>
                  <TabsTrigger value="protanopia" className="px-2 text-xs">
                    Protanopia
                  </TabsTrigger>
                  <TabsTrigger value="deuteranopia" className="px-2 text-xs">
                    Deuteranopia
                  </TabsTrigger>
                  <TabsTrigger value="tritanopia" className="px-2 text-xs">
                    Tritanopia
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <svg className="sr-only" aria-hidden="true">
              <defs>
                <filter id="cc-cvd-protanopia">
                  <feColorMatrix
                    type="matrix"
                    values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"
                  />
                </filter>
                <filter id="cc-cvd-deuteranopia">
                  <feColorMatrix
                    type="matrix"
                    values="0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0"
                  />
                </filter>
                <filter id="cc-cvd-tritanopia">
                  <feColorMatrix
                    type="matrix"
                    values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"
                  />
                </filter>
              </defs>
            </svg>

            <div
              className="flex flex-1 flex-col justify-between gap-4 rounded-lg border border-border p-4 transition-colors duration-150 ease-out"
              style={{
                backgroundColor: bgHex,
                color: fgHex,
                filter: cvdMode === 'normal' ? undefined : `url(#cc-cvd-${cvdMode})`
              }}
            >
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium tracking-widest uppercase opacity-80">
                  Large Text (18pt+ / 14pt Bold)
                </p>
                <p className="text-2xl font-semibold tracking-tight">
                  Design systems keep developer tools consistent.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium tracking-widest uppercase opacity-80">
                  Normal Body Text (14px)
                </p>
                <p className="text-sm leading-relaxed">
                  WCAG 2.1 requires at least 4.5:1 contrast for normal body copy and 3.0:1 for large
                  headings, icons, and interactive borders.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <span
                  className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium"
                  style={{ backgroundColor: fgHex, color: bgHex }}
                >
                  Primary Action
                </span>
                <span
                  className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium"
                  style={{ borderColor: fgHex }}
                >
                  Outlined Control
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card aria-label="Batch WCAG contrast checks">
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-base font-medium">
                Batch Contrast Checks{' '}
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  ({DEFAULT_PINNED_CONTRAST_TARGETS.length + customTargets.length})
                </span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Compare your active foreground color against White, Black, and any custom surface
                colors.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <input
                type="color"
                value={addPickerHex}
                onChange={(event) => setAddInput(event.target.value)}
                aria-label="Pick custom contrast background color"
                className="h-8 w-8 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5"
              />
              <Input
                type="text"
                value={addInput}
                onChange={(event) => setAddInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    handleAddCustomTarget()
                  }
                }}
                aria-label="Custom contrast hex color"
                aria-invalid={!parsedAddColor && addInput.trim().length > 0}
                placeholder="#161b1d"
                className="w-24 font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="default"
                disabled={!parsedAddColor}
                onClick={handleAddCustomTarget}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="default"
                title="Reset to Black & White"
                onClick={handleResetCustomTargets}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {pinnedResults.map(({ target, result }) => (
              <div
                key={target.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background p-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-border"
                      style={{ backgroundColor: target.hex }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-medium text-muted-foreground">
                      vs {target.label} ({target.hex})
                    </span>
                  </div>
                  <span className="block font-mono text-sm font-semibold tabular-nums text-foreground">
                    {result.formattedRatio}
                  </span>
                </div>
                <WcagStatusBadges result={result} />
              </div>
            ))}
          </div>

          {customTargets.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-44 flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Filter custom colors..."
                    aria-label="Filter custom contrast colors"
                    className="h-7 pl-8 text-xs"
                  />
                </div>

                <Tabs value={filterMode} onValueChange={handleFilterModeChange}>
                  <TabsList
                    aria-label="Filter contrast results"
                    className="h-7 group-data-horizontal/tabs:h-7"
                  >
                    <TabsTrigger value="all" className="px-2 text-xs">
                      All
                    </TabsTrigger>
                    <TabsTrigger value="pass" className="px-2 text-xs">
                      Pass
                    </TabsTrigger>
                    <TabsTrigger value="fail" className="px-2 text-xs">
                      Fail
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <ScrollArea
                ref={customListRootRef}
                className="max-h-48 *:data-[slot=scroll-area-viewport]:max-h-48"
              >
                <div className="space-y-1.5 pr-3">
                  {filteredCustomResults.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                      No matching custom contrast checks.
                    </div>
                  ) : (
                    filteredCustomResults.map(({ target, result }) => (
                      <div
                        key={target.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-border"
                            style={{ backgroundColor: target.hex }}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-xs text-foreground">{target.hex}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {target.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-xs tabular-nums text-foreground">
                            {result.formattedRatio}
                          </span>
                          <WcagStatusBadges result={result} />
                          <button
                            type="button"
                            aria-label={`Remove ${target.hex}`}
                            onClick={() => handleRemoveCustomTarget(target.id)}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </ScrollArea>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
