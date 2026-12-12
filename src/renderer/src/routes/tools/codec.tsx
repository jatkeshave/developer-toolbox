import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  ArrowLeftRight,
  Binary,
  Check,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  Layers,
  Search,
  Trash2
} from 'lucide-react'
import {
  CODEC_CATEGORIES,
  CODEC_METHODS,
  getCodecMethodById,
  type CodecCategory
} from '@renderer/features/codec/codecs'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button, buttonVariants } from '@renderer/shadcn/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'
import { Textarea } from '@renderer/shadcn/ui/textarea'
import { cn } from '@renderer/shadcn/lib/utils'

const MAX_TEXT_LENGTH = 20000
const DEFAULT_SAMPLE_TEXT = 'Hello World!'

type CodecPageMode = 'single' | 'all'
type BatchDirection = 'encode' | 'decode'

interface CodecSearchParams {
  mode?: CodecPageMode
}

export const Route = createFileRoute('/tools/codec')({
  staticData: {
    nav: {
      label: 'Text Codec',
      icon: Binary,
      category: 'data',
      order: 7,
      badge: 29,
      description: 'Encode and decode text across 29 methods'
    }
  },
  validateSearch: (search: Record<string, unknown>): CodecSearchParams => ({
    mode: search.mode === 'all' ? 'all' : undefined
  }),
  component: TextCodecRoute
})

function getCategoryLabel(category: CodecCategory): string {
  return CODEC_CATEGORIES.find((item) => item.id === category)?.label ?? category
}

function TextCodecRoute(): React.JSX.Element {
  const { mode: initialMode } = Route.useSearch()
  const [activeTab, setActiveTab] = useState<CodecPageMode>(initialMode ?? 'single')

  // Single-method state
  const [selectedMethodId, setSelectedMethodId] = useState<string>('base64')
  const [caesarShift, setCaesarShift] = useState<number>(3)
  const [plainText, setPlainText] = useState<string>(DEFAULT_SAMPLE_TEXT)
  const [encodedText, setEncodedText] = useState<string>(() =>
    getCodecMethodById('base64').encode(DEFAULT_SAMPLE_TEXT)
  )
  const [lastEdited, setLastEdited] = useState<'plain' | 'encoded'>('plain')
  const [methodPickerOpen, setMethodPickerOpen] = useState<boolean>(false)
  const [pickerQuery, setPickerQuery] = useState<string>('')
  const [pickerCategory, setPickerCategory] = useState<CodecCategory | 'all'>('all')
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null)

  // All-29-methods state
  const [batchInput, setBatchInput] = useState<string>('Hello')
  const [batchDirection, setBatchDirection] = useState<BatchDirection>('encode')
  const [batchQuery, setBatchQuery] = useState<string>('')
  const [batchCategory, setBatchCategory] = useState<CodecCategory | 'all'>('all')

  const activeMethod = useMemo(() => getCodecMethodById(selectedMethodId), [selectedMethodId])

  const filteredPickerMethods = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase()
    return CODEC_METHODS.filter((method) => {
      if (pickerCategory !== 'all' && method.category !== pickerCategory) {
        return false
      }
      if (!q) return true
      return (
        method.name.toLowerCase().includes(q) ||
        method.description.toLowerCase().includes(q) ||
        method.example.toLowerCase().includes(q)
      )
    })
  }, [pickerCategory, pickerQuery])

  const filteredBatchMethods = useMemo(() => {
    const q = batchQuery.trim().toLowerCase()
    return CODEC_METHODS.filter((method) => {
      if (batchCategory !== 'all' && method.category !== batchCategory) {
        return false
      }
      if (!q) return true
      return (
        method.name.toLowerCase().includes(q) ||
        method.description.toLowerCase().includes(q) ||
        method.example.toLowerCase().includes(q)
      )
    })
  }, [batchCategory, batchQuery])

  const markCopied = (key: string): void => {
    setCopiedTarget(key)
    window.setTimeout(() => {
      setCopiedTarget((current) => (current === key ? null : current))
    }, 1500)
  }

  const handleCopy = async (text: string, key: string): Promise<void> => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      markCopied(key)
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  }

  const handlePlainChange = (value: string): void => {
    const clipped = value.slice(0, MAX_TEXT_LENGTH)
    setPlainText(clipped)
    setLastEdited('plain')
    setEncodedText(activeMethod.encode(clipped, { caesarShift }).slice(0, MAX_TEXT_LENGTH))
  }

  const handleEncodedChange = (value: string): void => {
    const clipped = value.slice(0, MAX_TEXT_LENGTH)
    setEncodedText(clipped)
    setLastEdited('encoded')
    setPlainText(activeMethod.decode(clipped, { caesarShift }).slice(0, MAX_TEXT_LENGTH))
  }

  const handlePasteInto = async (target: 'plain' | 'encoded'): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText()
      if (target === 'plain') {
        handlePlainChange(text)
      } else {
        handleEncodedChange(text)
      }
    } catch {
      // Clipboard read may require permission
    }
  }

  const handleSelectMethod = (methodId: string): void => {
    const nextMethod = getCodecMethodById(methodId)
    setSelectedMethodId(nextMethod.id)
    setMethodPickerOpen(false)
    if (lastEdited === 'encoded') {
      setPlainText(nextMethod.decode(encodedText, { caesarShift }).slice(0, MAX_TEXT_LENGTH))
    } else {
      setEncodedText(nextMethod.encode(plainText, { caesarShift }).slice(0, MAX_TEXT_LENGTH))
    }
  }

  const handleCaesarShiftChange = (rawValue: string): void => {
    const parsed = Number.parseInt(rawValue, 10)
    const nextShift = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(25, parsed))
    setCaesarShift(nextShift)
    if (lastEdited === 'encoded') {
      setPlainText(
        activeMethod.decode(encodedText, { caesarShift: nextShift }).slice(0, MAX_TEXT_LENGTH)
      )
    } else {
      setEncodedText(
        activeMethod.encode(plainText, { caesarShift: nextShift }).slice(0, MAX_TEXT_LENGTH)
      )
    }
  }

  const handleSwap = (): void => {
    const nextPlain = encodedText
    const nextEncoded = activeMethod.encode(nextPlain, { caesarShift }).slice(0, MAX_TEXT_LENGTH)
    setPlainText(nextPlain)
    setEncodedText(nextEncoded)
    setLastEdited('plain')
  }

  const handleOpenBatchMode = (direction: BatchDirection): void => {
    setBatchDirection(direction)
    setBatchInput(direction === 'encode' ? plainText : encodedText)
    setActiveTab('all')
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Text Codec</h2>
          <p className="text-sm text-muted-foreground">
            Convert text bidirectionally across 29 encoding, cipher, base, and Unicode methods.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as CodecPageMode)}
          className="w-auto"
        >
          <TabsList>
            <TabsTrigger value="single">Single Method</TabsTrigger>
            <TabsTrigger value="all">
              <Layers className="h-3.5 w-3.5" />
              All 29 Methods
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as CodecPageMode)}
        className="space-y-4"
      >
        <TabsContent value="single" className="space-y-4">
          <Card size="sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-foreground">Choose method</span>

                <Popover open={methodPickerOpen} onOpenChange={setMethodPickerOpen}>
                  <PopoverTrigger
                    aria-label="Choose method"
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      'w-full justify-between gap-2 font-mono sm:w-80'
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="text-xs text-muted-foreground">#{activeMethod.order}</span>
                      <span className="truncate font-sans font-medium">{activeMethod.name}</span>
                    </span>
                    <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </PopoverTrigger>

                  <PopoverContent align="start" className="w-[min(460px,90vw)] p-0">
                    <div className="space-y-2 border-b p-2.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={pickerQuery}
                          onChange={(e) => setPickerQuery(e.target.value)}
                          placeholder="Search 29 methods by name or description…"
                          className="pl-8"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {CODEC_CATEGORIES.map((category) => (
                          <Button
                            key={category.id}
                            type="button"
                            size="xs"
                            variant={pickerCategory === category.id ? 'default' : 'ghost'}
                            onClick={() => setPickerCategory(category.id)}
                          >
                            {category.label}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <ScrollArea className="max-h-80 *:data-[slot=scroll-area-viewport]:max-h-80">
                      <div className="divide-y pr-2.5">
                        {filteredPickerMethods.length === 0 ? (
                          <p className="p-4 text-center text-xs text-muted-foreground">
                            No codec methods match &ldquo;{pickerQuery}&rdquo;.
                          </p>
                        ) : (
                          filteredPickerMethods.map((method) => {
                            const isSelected = method.id === activeMethod.id
                            return (
                              <button
                                key={method.id}
                                type="button"
                                onClick={() => handleSelectMethod(method.id)}
                                className={cn(
                                  'flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/70',
                                  isSelected && 'bg-muted'
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                    <span className="font-mono text-xs text-muted-foreground">
                                      #{method.order}
                                    </span>
                                    <span>{method.name}</span>
                                  </span>
                                  {isSelected ? (
                                    <Check className="h-3.5 w-3.5 text-primary" />
                                  ) : null}
                                </div>
                                <span className="line-clamp-2 text-xs text-muted-foreground">
                                  {method.description}
                                </span>
                                <span className="truncate font-mono text-[11px] text-muted-foreground/80">
                                  {method.example}
                                </span>
                              </button>
                            )
                          })
                        )}
                      </div>
                    </ScrollArea>
                  </PopoverContent>
                </Popover>

                {activeMethod.id === 'caesar' ? (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>Shift</span>
                    <Input
                      type="number"
                      min={0}
                      max={25}
                      value={caesarShift}
                      onChange={(e) => handleCaesarShiftChange(e.target.value)}
                      className="w-16 font-mono"
                    />
                  </label>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={handleSwap}>
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Swap
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleOpenBatchMode('encode')}
                >
                  Encode with all methods
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleOpenBatchMode('decode')}
                >
                  Decode with all methods
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Plain Text (Encode)</CardTitle>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handleCopy(plainText, 'plain')}
                    >
                      {copiedTarget === 'plain' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedTarget === 'plain' ? 'Copied' : 'Copy'}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handlePasteInto('plain')}
                    >
                      <ClipboardPaste className="h-3 w-3" />
                      Paste
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handlePlainChange('')}
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={plainText}
                  onChange={(e) => handlePlainChange(e.target.value)}
                  placeholder="Enter here to encode…"
                  maxLength={MAX_TEXT_LENGTH}
                  className="min-h-56 max-h-96 overflow-y-auto font-mono text-sm"
                />
              </CardContent>
              <CardFooter className="justify-between text-xs text-muted-foreground">
                <span className="truncate font-mono">Example: {activeMethod.example}</span>
                <span className="shrink-0 font-mono">
                  {plainText.length} / {MAX_TEXT_LENGTH.toLocaleString()}
                </span>
              </CardFooter>
            </Card>

            <Card>
              <CardHeader className="border-b">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Encoded Output (Decode)</CardTitle>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handleCopy(encodedText, 'encoded')}
                    >
                      {copiedTarget === 'encoded' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedTarget === 'encoded' ? 'Copied' : 'Copy'}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handlePasteInto('encoded')}
                    >
                      <ClipboardPaste className="h-3 w-3" />
                      Paste
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => handleEncodedChange('')}
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={encodedText}
                  onChange={(e) => handleEncodedChange(e.target.value)}
                  placeholder="Enter here to decode…"
                  maxLength={MAX_TEXT_LENGTH}
                  className="min-h-56 max-h-96 overflow-y-auto font-mono text-sm"
                />
              </CardContent>
              <CardFooter className="justify-between text-xs text-muted-foreground">
                <span>Active method: {activeMethod.name}</span>
                <span className="shrink-0 font-mono">
                  {encodedText.length} / {MAX_TEXT_LENGTH.toLocaleString()}
                </span>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="all" className="space-y-4">
          <Card size="sm">
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={batchDirection === 'encode' ? 'default' : 'outline'}
                    onClick={() => setBatchDirection('encode')}
                  >
                    Encode All (29)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={batchDirection === 'decode' ? 'default' : 'outline'}
                    onClick={() => setBatchDirection('decode')}
                  >
                    Decode All (29)
                  </Button>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={batchQuery}
                    onChange={(e) => setBatchQuery(e.target.value)}
                    placeholder="Filter 29 methods…"
                    className="pl-8"
                  />
                </div>
              </div>

              <Textarea
                value={batchInput}
                onChange={(e) => setBatchInput(e.target.value.slice(0, MAX_TEXT_LENGTH))}
                placeholder={
                  batchDirection === 'encode'
                    ? 'Enter plain text to encode with all 29 methods…'
                    : 'Enter encoded text to decode with all 29 methods…'
                }
                className="min-h-20 max-h-48 overflow-y-auto font-mono text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {CODEC_CATEGORIES.map((category) => (
                    <Button
                      key={category.id}
                      type="button"
                      size="xs"
                      variant={batchCategory === category.id ? 'default' : 'ghost'}
                      onClick={() => setBatchCategory(category.id)}
                    >
                      {category.label}
                    </Button>
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">
                  Showing {filteredBatchMethods.length} of {CODEC_METHODS.length} methods
                </span>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredBatchMethods.map((method) => {
              const output = batchInput
                ? batchDirection === 'encode'
                  ? method.encode(batchInput, { caesarShift })
                  : method.decode(batchInput, { caesarShift })
                : ''
              const copyKey = `batch-${method.id}`
              return (
                <Card key={method.id} size="sm">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">
                            #{method.order}
                          </span>
                          <CardTitle className="truncate">{method.name}</CardTitle>
                          <Badge variant="outline">{getCategoryLabel(method.category)}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{method.description}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={!output}
                          onClick={() => handleCopy(output, copyKey)}
                        >
                          {copiedTarget === copyKey ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedTarget === copyKey ? 'Copied' : 'Copy'}
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            handleSelectMethod(method.id)
                            setActiveTab('single')
                          }}
                        >
                          Use
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="max-h-32 *:data-[slot=scroll-area-viewport]:max-h-32 rounded-md border bg-muted/40">
                      <div className="px-2.5 py-2 pr-3 font-mono text-xs break-all">
                        {output ? (
                          <span>{output}</span>
                        ) : (
                          <span className="text-muted-foreground">Example: {method.example}</span>
                        )}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>
      </Tabs>
    </section>
  )
}
