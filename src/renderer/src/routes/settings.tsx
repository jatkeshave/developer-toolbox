import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, ChevronDown, Search, Settings } from 'lucide-react'
import { COLOR_SCHEMES, filterColorSchemes } from '@renderer/features/settings/color-schemes'
import { useSettings } from '@renderer/features/settings/settings-context'
import type {
  ColorSchemeFilter,
  EditorFontSize,
  EditorTabWidth
} from '@renderer/features/settings/types'
import { SoftwareUpdatesPanel } from '@renderer/features/updater/SoftwareUpdatesPanel'
import { useUpdater } from '@renderer/features/updater/updater-context'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

export type SettingsTab = 'general' | 'updates'
export type SettingsSection = 'release-notes'

export interface SettingsSearch {
  tab?: SettingsTab
  section?: SettingsSection
}

function validateSettingsSearch(search: Record<string, unknown>): SettingsSearch {
  const rawTab = search['tab']
  const tab: SettingsTab | undefined =
    rawTab === 'updates' ? 'updates' : rawTab === 'general' ? 'general' : undefined
  const section: SettingsSection | undefined =
    search['section'] === 'release-notes' ? 'release-notes' : undefined
  return {
    ...(tab !== undefined ? { tab } : {}),
    ...(section !== undefined ? { section } : {})
  }
}

export const Route = createFileRoute('/settings')({
  validateSearch: validateSettingsSearch,
  staticData: {
    nav: {
      label: 'Settings',
      icon: Settings,
      order: 3,
      description: 'Application preferences'
    }
  },
  component: SettingsRoute
})

const FILTER_OPTIONS: ReadonlyArray<{ value: ColorSchemeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' }
]

const FONT_SIZE_OPTIONS: readonly EditorFontSize[] = [12, 13, 14, 16]
const TAB_WIDTH_OPTIONS: readonly EditorTabWidth[] = [2, 4]
const INITIAL_VISIBLE_COUNT = 80
const LOAD_MORE_STEP = 80

function SettingsRoute(): React.JSX.Element {
  const navigate = Route.useNavigate()
  const search = Route.useSearch()
  const activeTab: SettingsTab = search.tab ?? 'general'
  const { pendingVersionBadge } = useUpdater()

  const {
    colorScheme,
    editorFontSize,
    tabWidth,
    setColorSchemeId,
    setEditorFontSize,
    setTabWidth
  } = useSettings()

  const handleTabChange = (value: string | number | null): void => {
    const nextTab: SettingsTab = value === 'updates' ? 'updates' : 'general'
    void navigate({
      to: '/settings',
      search: nextTab === 'updates' ? { tab: 'updates' } : {},
      replace: true
    })
  }

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ColorSchemeFilter>('all')
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT)

  const filteredSchemes = useMemo(
    () => filterColorSchemes(COLOR_SCHEMES, query, filter),
    [query, filter]
  )

  const visibleSchemes = useMemo(
    () => filteredSchemes.slice(0, visibleCount),
    [filteredSchemes, visibleCount]
  )

  const paletteSwatches = useMemo(
    () => [
      { label: 'Background', hex: colorScheme.palette.background },
      { label: 'Foreground', hex: colorScheme.palette.foreground },
      { label: 'Red', hex: colorScheme.palette.red },
      { label: 'Green', hex: colorScheme.palette.green },
      { label: 'Yellow', hex: colorScheme.palette.yellow },
      { label: 'Blue', hex: colorScheme.palette.blue },
      { label: 'Magenta', hex: colorScheme.palette.magenta },
      { label: 'Cyan', hex: colorScheme.palette.cyan }
    ],
    [colorScheme]
  )

  const handleListScrollCapture = (e: React.UIEvent<HTMLDivElement>): void => {
    const target = e.target
    if (!(target instanceof HTMLElement) || target.dataset.slot !== 'scroll-area-viewport') {
      return
    }
    if (
      visibleCount < filteredSchemes.length &&
      target.scrollTop + target.clientHeight >= target.scrollHeight - 40
    ) {
      setVisibleCount((prev) => Math.min(prev + LOAD_MORE_STEP, filteredSchemes.length))
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-1.5">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">Settings</h2>
        <p className="text-sm text-muted-foreground">
          Configure application preferences and toolbox defaults here.
        </p>
      </section>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-6">
        <TabsList
          variant="line"
          className="h-9 w-full justify-start gap-2 rounded-none border-b border-border bg-transparent p-0"
        >
          <TabsTrigger
            value="general"
            className="h-full flex-none px-3 pb-2 pt-1.5 after:bottom-[-1px] after:bg-primary"
          >
            General
          </TabsTrigger>
          <TabsTrigger
            value="updates"
            className="h-full flex-none px-3 pb-2 pt-1.5 after:bottom-[-1px] after:bg-primary"
          >
            <span>Software Updates</span>
            {pendingVersionBadge ? (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary tabular-nums">
                {pendingVersionBadge}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <section
            aria-labelledby="appearance-heading"
            className="max-w-[48rem] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm"
          >
            <div>
              <h3
                id="appearance-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                Appearance &amp; Color Scheme
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Select a terminal-inspired color scheme from the mbadolato/iTerm2-Color-Schemes
                repository ({COLOR_SCHEMES.length.toLocaleString()} themes).
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
              <div>
                <label
                  htmlFor="color-scheme-select"
                  className="block text-sm font-medium text-foreground"
                >
                  Color Scheme
                </label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Applies palette tokens to code blocks, syntax highlighting, and workbench
                  surfaces.
                </p>
              </div>

              <Popover
                open={open}
                onOpenChange={(nextOpen) => {
                  setOpen(nextOpen)
                  if (nextOpen) {
                    setVisibleCount(INITIAL_VISIBLE_COUNT)
                  }
                }}
              >
                <PopoverTrigger
                  id="color-scheme-select"
                  role="combobox"
                  aria-expanded={open}
                  className="flex h-8 min-w-[14rem] items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 text-xs text-foreground transition-colors hover:bg-muted/40 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">{colorScheme.name}</span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </PopoverTrigger>

                <PopoverContent
                  align="end"
                  sideOffset={6}
                  className="w-64 gap-0 overflow-hidden p-0"
                >
                  <div className="border-b border-border p-2">
                    <div className="relative flex items-center">
                      <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-muted-foreground" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value)
                          setVisibleCount(INITIAL_VISIBLE_COUNT)
                        }}
                        placeholder={`Search ${COLOR_SCHEMES.length.toLocaleString()} color schemes...`}
                        aria-label="Search color schemes"
                        className="h-8 w-full rounded-md border border-border bg-background pl-7 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
                      />
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Filter color schemes by mode"
                    className="flex flex-nowrap items-center gap-1.5 border-b border-border px-2.5 py-2"
                  >
                    {FILTER_OPTIONS.map((option) => {
                      const active = filter === option.value
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setFilter(option.value)
                            setVisibleCount(INITIAL_VISIBLE_COUNT)
                          }}
                          className={
                            active
                              ? 'h-6 shrink-0 whitespace-nowrap rounded-md border border-primary bg-primary px-2.5 text-[11px] font-medium text-primary-foreground transition-colors'
                              : 'h-6 shrink-0 whitespace-nowrap rounded-md border border-border bg-transparent px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/40'
                          }
                        >
                          {option.label}
                        </button>
                      )
                    })}
                  </div>

                  <ScrollArea
                    onScrollCapture={handleListScrollCapture}
                    className="max-h-52 *:data-[slot=scroll-area-viewport]:max-h-52"
                  >
                    <div role="listbox" aria-label="Color schemes" className="p-1 pr-2.5">
                      {visibleSchemes.length === 0 ? (
                        <div className="px-2 py-4 text-center text-xs text-muted-foreground">
                          No matching color schemes.
                        </div>
                      ) : (
                        visibleSchemes.map((scheme) => {
                          const selected = scheme.id === colorScheme.id
                          return (
                            <button
                              key={scheme.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => {
                                setColorSchemeId(scheme.id)
                                setOpen(false)
                              }}
                              className={
                                selected
                                  ? 'flex w-full items-center justify-between rounded-sm bg-muted/60 px-2 py-1.5 text-left text-xs font-medium text-foreground'
                                  : 'flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted/40'
                              }
                            >
                              <span className="truncate">{scheme.name}</span>
                              {selected ? (
                                <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                              ) : null}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </ScrollArea>

                  <div className="flex items-center justify-between border-t border-border px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    <span>
                      {filteredSchemes.length === COLOR_SCHEMES.length
                        ? `${COLOR_SCHEMES.length.toLocaleString()} schemes`
                        : `${filteredSchemes.length.toLocaleString()} of ${COLOR_SCHEMES.length.toLocaleString()} schemes`}
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div className="mt-5 rounded-lg border border-border bg-muted/40 p-3">
              <div className="mb-2 text-xs font-medium text-muted-foreground">
                Palette Preview — {colorScheme.name}
              </div>
              <div className="grid grid-cols-8 gap-2">
                {paletteSwatches.map((swatch) => (
                  <div key={swatch.label} className="flex flex-col gap-1">
                    <div
                      className="h-6 rounded border border-border"
                      style={{ backgroundColor: swatch.hex }}
                      title={`${swatch.label}: ${swatch.hex}`}
                    />
                    <span className="truncate text-[11px] text-muted-foreground">
                      {swatch.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section
            aria-labelledby="editor-heading"
            className="max-w-[48rem] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm"
          >
            <div>
              <h3
                id="editor-heading"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                Editor &amp; Formatting
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure code editor and formatter defaults.
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
              <div>
                <span className="block text-sm font-medium text-foreground">Font Size</span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Monospace font size for code blocks and editors.
                </p>
              </div>
              <div
                role="group"
                aria-label="Font Size"
                className="flex h-8 shrink-0 items-center rounded-md border border-border bg-muted/40 p-0.5"
              >
                {FONT_SIZE_OPTIONS.map((size) => {
                  const active = editorFontSize === size
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setEditorFontSize(size)}
                      className={
                        active
                          ? 'h-[26px] whitespace-nowrap rounded-sm bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors'
                          : 'h-[26px] whitespace-nowrap rounded-sm px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60'
                      }
                    >
                      {size}px
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
              <div>
                <span className="block text-sm font-medium text-foreground">Tab Width</span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Number of spaces per indentation level.
                </p>
              </div>
              <div
                role="group"
                aria-label="Tab Width"
                className="flex h-8 shrink-0 items-center rounded-md border border-border bg-muted/40 p-0.5"
              >
                {TAB_WIDTH_OPTIONS.map((width) => {
                  const active = tabWidth === width
                  return (
                    <button
                      key={width}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTabWidth(width)}
                      className={
                        active
                          ? 'h-[26px] whitespace-nowrap rounded-sm bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors'
                          : 'h-[26px] whitespace-nowrap rounded-sm px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60'
                      }
                    >
                      {width} spaces
                    </button>
                  )
                })}
              </div>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="updates">
          <SoftwareUpdatesPanel scrollToReleaseNotes={search.section === 'release-notes'} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
