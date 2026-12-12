import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronsUpDown, Plus, Search, Trash2 } from 'lucide-react'
import {
  DEFAULT_SAVED_PRESETS,
  SAVED_PRESETS_STORAGE_KEY
} from '@renderer/features/color/color-math'
import type { SavedColorPreset } from '@renderer/features/color/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Button, buttonVariants } from '@renderer/shadcn/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

export interface SavedPresetsPopoverProps {
  activeHexOpaque: string
  onSelectPreset: (hex: string) => void
}

function loadSavedPresets(): SavedColorPreset[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PRESETS_STORAGE_KEY)
    if (raw === null) {
      return [...DEFAULT_SAVED_PRESETS]
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return [...DEFAULT_SAVED_PRESETS]
    }
    return parsed.filter(
      (item): item is SavedColorPreset =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SavedColorPreset).hex === 'string' &&
        typeof (item as SavedColorPreset).label === 'string'
    )
  } catch {
    return [...DEFAULT_SAVED_PRESETS]
  }
}

function persistSavedPresets(presets: readonly SavedColorPreset[]): void {
  try {
    window.localStorage.setItem(SAVED_PRESETS_STORAGE_KEY, JSON.stringify(presets))
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function SavedPresetsPopover({
  activeHexOpaque,
  onSelectPreset
}: SavedPresetsPopoverProps): React.JSX.Element {
  const [presets, setPresets] = useState<SavedColorPreset[]>(loadSavedPresets)
  const [open, setOpen] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [justSaved, setJustSaved] = useState<boolean>(false)
  const saveTimerRef = useRef<number | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    return (): void => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const frameId = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })
    return (): void => {
      window.cancelAnimationFrame(frameId)
    }
  }, [open])

  const normalizedActiveHex = activeHexOpaque.toLowerCase()
  const activePreset = useMemo(
    () => presets.find((preset) => preset.hex.toLowerCase() === normalizedActiveHex) ?? null,
    [presets, normalizedActiveHex]
  )

  const filteredPresets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return presets
    return presets.filter(
      (preset) =>
        preset.label.toLowerCase().includes(query) || preset.hex.toLowerCase().includes(query)
    )
  }, [presets, searchQuery])

  const handleSaveCurrent = (): void => {
    const alreadyExists = presets.some((preset) => preset.hex.toLowerCase() === normalizedActiveHex)
    if (!alreadyExists) {
      const next = [...presets, { hex: activeHexOpaque, label: activeHexOpaque }]
      setPresets(next)
      persistSavedPresets(next)
    }
    setJustSaved(true)
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
    }
    saveTimerRef.current = window.setTimeout(() => {
      setJustSaved(false)
      saveTimerRef.current = null
    }, 1000)
  }

  const handleRemovePreset = (targetHex: string): void => {
    const lowerTarget = targetHex.toLowerCase()
    const next = presets.filter((preset) => preset.hex.toLowerCase() !== lowerTarget)
    setPresets(next)
    persistSavedPresets(next)
  }

  return (
    <div className="space-y-1.5 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Saved Presets{' '}
          <span className="font-mono text-[11px] tabular-nums">({presets.length})</span>
        </span>
        <Button type="button" variant="outline" size="xs" onClick={handleSaveCurrent}>
          {justSaved ? (
            <>
              <Check className="h-3 w-3" aria-hidden="true" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Save Current</span>
            </>
          )}
        </Button>
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Select saved preset"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'h-8 w-full justify-between gap-2 px-3 font-normal'
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {activePreset ? (
              <>
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: activePreset.hex }}
                  aria-hidden="true"
                />
                <span className="truncate font-mono text-xs text-foreground">
                  {activePreset.label}
                </span>
              </>
            ) : (
              <span className="truncate text-xs text-muted-foreground">
                {presets.length > 0 ? 'Select saved preset...' : 'No saved presets'}
              </span>
            )}
          </span>
          <ChevronsUpDown
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </PopoverTrigger>

        <PopoverContent
          side="top"
          align="start"
          className="w-(--anchor-width) gap-0 overflow-hidden p-0"
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Filter saved presets..."
              aria-label="Filter saved presets"
              className="h-8 w-full border-0 bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground focus:ring-0 focus:outline-none"
            />
          </div>

          <ScrollArea className="max-h-44 *:data-[slot=scroll-area-viewport]:max-h-44">
            <div role="listbox" aria-label="Saved color presets" className="space-y-0.5 p-1 pr-2.5">
              {filteredPresets.length === 0 ? (
                <div className="px-2 py-3 text-center text-xs text-muted-foreground">
                  {presets.length === 0 ? 'No saved presets yet.' : 'No matching presets.'}
                </div>
              ) : (
                filteredPresets.map((preset) => {
                  const isActive = preset.hex.toLowerCase() === normalizedActiveHex
                  return (
                    <div
                      key={preset.hex}
                      className={cn(
                        'flex items-center justify-between gap-1 rounded-sm px-1 py-0.5 transition-colors hover:bg-muted',
                        isActive && 'bg-muted'
                      )}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => {
                          onSelectPreset(preset.hex)
                          setOpen(false)
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1 text-left"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-border"
                          style={{ backgroundColor: preset.hex }}
                          aria-hidden="true"
                        />
                        <span className="flex-1 truncate font-mono text-xs text-foreground">
                          {preset.label}
                        </span>
                        {isActive ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        ) : null}
                      </button>
                      <button
                        type="button"
                        title={`Remove ${preset.label}`}
                        aria-label={`Remove preset ${preset.label}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          handleRemovePreset(preset.hex)
                        }}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-background hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </div>
  )
}
