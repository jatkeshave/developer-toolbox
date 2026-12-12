import { useRef, useState } from 'react'
import { SWATCH_PALETTE, hsvToRgb } from '@renderer/features/color/color-math'
import type { ColorPickerMode, HsvaColor } from '@renderer/features/color/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

export interface ColorSpectrumPickerProps {
  hsva: HsvaColor
  activeHexOpaque: string
  onSvChange: (saturation: number, value: number) => void
  onHueChange: (hue: number) => void
  onSwatchSelect: (hex: string) => void
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function ColorSpectrumPicker({
  hsva,
  activeHexOpaque,
  onSvChange,
  onHueChange,
  onSwatchSelect
}: ColorSpectrumPickerProps): React.JSX.Element {
  const [mode, setMode] = useState<ColorPickerMode>('spectrum')
  const svDraggingRef = useRef<boolean>(false)
  const hueDraggingRef = useRef<boolean>(false)

  const pureHue = hsvToRgb(hsva.h, 100, 100)
  const pureHueCss = `rgb(${pureHue.r}, ${pureHue.g}, ${pureHue.b})`

  const updateSvFromPointer = (element: HTMLDivElement, clientX: number, clientY: number): void => {
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const xRatio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const yRatio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    onSvChange(clampPercent(xRatio * 100), clampPercent((1 - yRatio) * 100))
  }

  const updateHueFromPointer = (element: HTMLDivElement, clientX: number): void => {
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0) return
    const xRatio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    onHueChange(Math.min(359, Math.round(xRatio * 360)))
  }

  const handleSvKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 10 : 1
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onSvChange(Math.max(0, hsva.s - step), hsva.v)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      onSvChange(Math.min(100, hsva.s + step), hsva.v)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      onSvChange(hsva.s, Math.min(100, hsva.v + step))
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      onSvChange(hsva.s, Math.max(0, hsva.v - step))
    }
  }

  const handleHueKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 10 : 1
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      onHueChange((hsva.h - step + 360) % 360)
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      onHueChange((hsva.h + step) % 360)
    }
  }

  const handleModeChange = (value: string): void => {
    if (value === 'spectrum' || value === 'swatches') {
      setMode(value)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">Color Picker</span>
        <Tabs value={mode} onValueChange={handleModeChange}>
          <TabsList aria-label="Color picker mode" className="h-7 group-data-horizontal/tabs:h-7">
            <TabsTrigger value="spectrum" className="px-2 text-xs">
              Spectrum
            </TabsTrigger>
            <TabsTrigger value="swatches" className="px-2 text-xs">
              Swatches
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {mode === 'spectrum' ? (
        <div className="space-y-2">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Color saturation and brightness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={hsva.s}
            aria-valuetext={`Saturation ${hsva.s}%, Brightness ${hsva.v}%`}
            onKeyDown={handleSvKeyDown}
            onPointerDown={(event) => {
              svDraggingRef.current = true
              event.currentTarget.setPointerCapture?.(event.pointerId)
              updateSvFromPointer(event.currentTarget, event.clientX, event.clientY)
            }}
            onPointerMove={(event) => {
              if (!svDraggingRef.current && (event.buttons & 1) === 0) return
              updateSvFromPointer(event.currentTarget, event.clientX, event.clientY)
            }}
            onPointerUp={() => {
              svDraggingRef.current = false
            }}
            onPointerCancel={() => {
              svDraggingRef.current = false
            }}
            className="relative h-24 w-full cursor-crosshair overflow-hidden rounded-lg border border-border select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            style={{ backgroundColor: pureHueCss }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: 'linear-gradient(to right, #ffffff, transparent)' }}
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: 'linear-gradient(to top, #000000, transparent)' }}
            />
            <div
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm ring-1 ring-black/30"
              style={{ left: `${hsva.s}%`, top: `${100 - hsva.v}%` }}
            />
          </div>

          <div
            role="slider"
            tabIndex={0}
            aria-label="Hue spectrum"
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={hsva.h}
            aria-valuetext={`${hsva.h} degrees`}
            onKeyDown={handleHueKeyDown}
            onPointerDown={(event) => {
              hueDraggingRef.current = true
              event.currentTarget.setPointerCapture?.(event.pointerId)
              updateHueFromPointer(event.currentTarget, event.clientX)
            }}
            onPointerMove={(event) => {
              if (!hueDraggingRef.current && (event.buttons & 1) === 0) return
              updateHueFromPointer(event.currentTarget, event.clientX)
            }}
            onPointerUp={() => {
              hueDraggingRef.current = false
            }}
            onPointerCancel={() => {
              hueDraggingRef.current = false
            }}
            className="relative h-3 w-full cursor-pointer rounded-full border border-border select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)'
            }}
          >
            <div
              className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm ring-1 ring-black/30"
              style={{
                left: `${(hsva.h / 360) * 100}%`,
                backgroundColor: pureHueCss
              }}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-8 gap-1 rounded-lg border border-border bg-background p-2">
          {SWATCH_PALETTE.map((hex) => {
            const isSelected = hex.toLowerCase() === activeHexOpaque.toLowerCase()
            return (
              <button
                key={hex}
                type="button"
                title={hex}
                aria-label={`Select swatch ${hex}`}
                aria-pressed={isSelected}
                onClick={() => onSwatchSelect(hex)}
                className={cn(
                  'h-7 w-full cursor-pointer rounded-md border border-border transition-transform duration-150 hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  isSelected && 'ring-2 ring-primary ring-offset-1 ring-offset-background'
                )}
                style={{ backgroundColor: hex }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
