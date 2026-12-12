import { useMemo, useState } from 'react'
import { Search, Sparkles } from 'lucide-react'
import { REGEX_CHEAT_SHEET, REGEX_CHEAT_SHEET_CATEGORIES } from '@renderer/features/regex/library'
import type { CheatSheetCategory, CheatSheetItem } from '@renderer/features/regex/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { buttonVariants } from '@renderer/shadcn/ui/button'
import { Input } from '@renderer/shadcn/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

export interface CheatSheetPopoverProps {
  onInsertSnippet: (snippet: string) => void
}

export function CheatSheetPopover({ onInsertSnippet }: CheatSheetPopoverProps): React.JSX.Element {
  const [open, setOpen] = useState<boolean>(false)
  const [query, setQuery] = useState<string>('')
  const [category, setCategory] = useState<CheatSheetCategory | 'all'>('all')

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return REGEX_CHEAT_SHEET.filter((item) => {
      if (category !== 'all' && item.category !== category) {
        return false
      }
      if (!q) return true
      return (
        item.token.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      )
    })
  }, [category, query])

  const handleSelect = (item: CheatSheetItem): void => {
    onInsertSnippet(item.insertText)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5 cursor-pointer')}
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        <span>Cheat Sheet</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] p-0 overflow-hidden">
        <div className="p-2.5 border-b border-border space-y-2">
          <div className="relative">
            <Search
              className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search regex tokens..."
              aria-label="Search cheat sheet"
              className="h-7 pl-8 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              data-active={category === 'all' ? 'true' : 'false'}
              onClick={() => setCategory('all')}
              className="sidenav-filter-btn cursor-pointer"
            >
              All
            </button>
            {REGEX_CHEAT_SHEET_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                data-active={category === cat.id ? 'true' : 'false'}
                onClick={() => setCategory(cat.id)}
                className="sidenav-filter-btn cursor-pointer"
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <ScrollArea className="max-h-72 *:data-[slot=scroll-area-viewport]:max-h-72">
          <div className="divide-y divide-border p-1 pr-2.5">
            {filteredItems.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                No matching tokens found.
              </div>
            ) : (
              filteredItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className="w-full text-left rounded-md px-2.5 py-2 hover:bg-muted/70 transition-colors flex items-start justify-between gap-2.5 cursor-pointer"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-medium text-foreground">{item.label}</div>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {item.description}
                    </p>
                  </div>
                  <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                    {item.token}
                  </code>
                </button>
              ))
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
