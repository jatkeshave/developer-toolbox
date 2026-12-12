import { useMemo, useState } from 'react'
import { BookOpen, Search } from 'lucide-react'
import { REGEX_LIBRARY, REGEX_LIBRARY_CATEGORIES } from '@renderer/features/regex/library'
import type { RegexLibraryCategory, RegexLibraryEntry } from '@renderer/features/regex/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { buttonVariants } from '@renderer/shadcn/ui/button'
import { Input } from '@renderer/shadcn/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'

export interface PatternLibraryPopoverProps {
  onSelectEntry: (entry: RegexLibraryEntry) => void
}

export function PatternLibraryPopover({
  onSelectEntry
}: PatternLibraryPopoverProps): React.JSX.Element {
  const [open, setOpen] = useState<boolean>(false)
  const [query, setQuery] = useState<string>('')
  const [category, setCategory] = useState<RegexLibraryCategory | 'all'>('all')

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase()
    return REGEX_LIBRARY.filter((entry) => {
      if (category !== 'all' && entry.category !== category) {
        return false
      }
      if (!q) return true
      return (
        entry.label.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.pattern.toLowerCase().includes(q)
      )
    })
  }, [category, query])

  const handleSelect = (entry: RegexLibraryEntry): void => {
    onSelectEntry(entry)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5 cursor-pointer')}
      >
        <BookOpen className="size-3.5" aria-hidden="true" />
        <span>Library</span>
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
              placeholder="Search pattern library..."
              aria-label="Search pattern library"
              className="h-7 pl-8 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {REGEX_LIBRARY_CATEGORIES.map((cat) => (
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
            {filteredEntries.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                No matching patterns found.
              </div>
            ) : (
              filteredEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleSelect(entry)}
                  className="w-full text-left rounded-md px-2.5 py-2 hover:bg-muted/70 transition-colors space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{entry.label}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      /{entry.flags.join('') || 'g'}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground line-clamp-2">
                    {entry.description}
                  </p>
                  <code className="block font-mono text-[10px] text-foreground/80 truncate bg-muted/40 rounded px-1.5 py-0.5">
                    {entry.pattern}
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
