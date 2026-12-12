import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  AlertCircle,
  ArrowLeftRight,
  Braces,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileCode2,
  Info,
  KeyRound,
  Layers,
  Palette,
  Search,
  Sparkles,
  Terminal,
  Trash2
} from 'lucide-react'
import { useTheme } from '@renderer/components/theme-context'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from '@renderer/shadcn/ui/accordion'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@renderer/shadcn/ui/alert'
import { Badge } from '@renderer/shadcn/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@renderer/shadcn/ui/breadcrumb'
import { Button } from '@renderer/shadcn/ui/button'
import { ButtonGroup, ButtonGroupText } from '@renderer/shadcn/ui/button-group'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '@renderer/shadcn/ui/card'
import { Checkbox } from '@renderer/shadcn/ui/checkbox'
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockFooter,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle
} from '@renderer/shadcn/ui/code-block'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/shadcn/ui/empty'
import { Field, FieldError, FieldLabel } from '@renderer/shadcn/ui/field'
import { Input } from '@renderer/shadcn/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText
} from '@renderer/shadcn/ui/input-group'
import { Kbd, KbdGroup } from '@renderer/shadcn/ui/kbd'
import { Label } from '@renderer/shadcn/ui/label'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious
} from '@renderer/shadcn/ui/pagination'
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue
} from '@renderer/shadcn/ui/progress'
import { RadioGroup, RadioGroupItem } from '@renderer/shadcn/ui/radio-group'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@renderer/shadcn/ui/resizable'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/shadcn/ui/select'
import { Separator } from '@renderer/shadcn/ui/separator'
import { Skeleton } from '@renderer/shadcn/ui/skeleton'
import { Slider } from '@renderer/shadcn/ui/slider'
import { Spinner } from '@renderer/shadcn/ui/spinner'
import { Switch } from '@renderer/shadcn/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@renderer/shadcn/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'
import { Textarea } from '@renderer/shadcn/ui/textarea'
import { Toggle } from '@renderer/shadcn/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@renderer/shadcn/ui/toggle-group'

type UiKitTab = 'controls' | 'data-layout' | 'overlays' | 'workbench'
type UiKitTheme = 'light' | 'dark'

interface UiKitSearchParams {
  tab?: UiKitTab
  theme?: UiKitTheme
}

const VALID_TABS: ReadonlyArray<UiKitTab> = ['controls', 'data-layout', 'overlays', 'workbench']

const TAB_LABELS: Record<UiKitTab, string> = {
  controls: 'Controls & Forms',
  'data-layout': 'Data, Code & Layout',
  overlays: 'Feedback & Overlays',
  workbench: 'Workbench Patterns'
}

const SCROLL_PREVIEW_TOKENS: ReadonlyArray<{ name: string; value: string; scope: string }> = [
  { name: '--background', value: 'oklch(1 0 0)', scope: 'surface' },
  { name: '--foreground', value: 'oklch(0.148 0.004 228.8)', scope: 'ink' },
  { name: '--primary', value: 'oklch(0.457 0.24 277.023)', scope: 'accent' },
  { name: '--border', value: 'oklch(0.925 0.005 214.3)', scope: 'stroke' },
  { name: '--muted', value: 'oklch(0.963 0.002 197.1)', scope: 'surface' },
  { name: '--ring', value: 'oklch(0.723 0.014 214.4)', scope: 'focus' },
  { name: '--card', value: 'oklch(1 0 0)', scope: 'panel' },
  { name: '--sidebar', value: 'oklch(0.987 0.002 197.1)', scope: 'chrome' }
]

function parseTab(value: unknown): UiKitTab | undefined {
  return typeof value === 'string' && VALID_TABS.includes(value as UiKitTab)
    ? (value as UiKitTab)
    : undefined
}

function parseTheme(value: unknown): UiKitTheme | undefined {
  return value === 'light' || value === 'dark' ? value : undefined
}

export const Route = createFileRoute('/ui-kit')({
  validateSearch: (search: Record<string, unknown>): UiKitSearchParams => ({
    tab: parseTab(search.tab),
    theme: parseTheme(search.theme)
  }),
  component: UiKitRoute
})

function ControlsTabPanel(): React.JSX.Element {
  const [toggleBold, setToggleBold] = useState<boolean>(true)
  const [encodingGroup, setEncodingGroup] = useState<string[]>(['utf8'])
  const [autoFormat, setAutoFormat] = useState<boolean>(true)
  const [wrapLines, setWrapLines] = useState<boolean>(false)
  const [indentMode, setIndentMode] = useState<string>('2')
  const [sliderValue, setSliderValue] = useState<number[]>([64])

  return (
    <div className="grid grid-cols-2 gap-3">
      <Card size="sm">
        <CardHeader>
          <CardTitle>Buttons &amp; Button Groups</CardTitle>
          <CardDescription>Compact 32px desktop actions and grouped toolbars</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button variant="link">Link</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs">XS Action</Button>
            <Button size="sm" variant="outline">
              SM Outline
            </Button>
            <Button size="icon-sm" variant="outline" aria-label="Copy">
              <Copy className="size-3.5" />
            </Button>
            <ButtonGroup>
              <Button size="sm" variant="outline">
                Format
              </Button>
              <Button size="sm" variant="outline">
                Minify
              </Button>
              <Button size="sm" variant="outline">
                <Copy className="size-3.5" />
                Copy
              </Button>
            </ButtonGroup>
          </div>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Toggles &amp; Selection</CardTitle>
          <CardDescription>ToggleGroup, Checkbox, Switch, and RadioGroup</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Toggle
              variant="outline"
              size="sm"
              pressed={toggleBold}
              onPressedChange={setToggleBold}
            >
              <Braces className="size-3.5" />
              Pretty
            </Toggle>
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={encodingGroup}
              onValueChange={setEncodingGroup}
            >
              <ToggleGroupItem value="utf8">UTF-8</ToggleGroupItem>
              <ToggleGroupItem value="hex">Hex</ToggleGroupItem>
              <ToggleGroupItem value="b64">Base64</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-0.5">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-medium">
                <Checkbox checked={autoFormat} onCheckedChange={(v) => setAutoFormat(Boolean(v))} />
                Auto-format on paste
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <Switch checked={wrapLines} onCheckedChange={setWrapLines} size="sm" />
                Wrap long lines
              </label>
            </div>
            <RadioGroup value={indentMode} onValueChange={setIndentMode} className="gap-1.5">
              <label className="flex items-center gap-2 text-xs">
                <RadioGroupItem value="2" />2 spaces
              </label>
              <label className="flex items-center gap-2 text-xs">
                <RadioGroupItem value="4" />4 spaces
              </label>
            </RadioGroup>
          </div>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Inputs &amp; Input Groups</CardTitle>
          <CardDescription>Standard inputs, prefixed groups, and mono textareas</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <Input defaultValue="developer-toolbox" placeholder="Identifier" />
            <Input disabled defaultValue="Read-only token" />
          </div>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <InputGroupText>https://</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput defaultValue="api.toolbox.local/v1/parse" />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="xs" aria-label="Copy endpoint">
                <Copy className="size-3.5" />
                Copy
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <Textarea
            rows={2}
            className="min-h-14 font-mono text-xs"
            defaultValue={'{\n  "tool": "json-formatter",\n  "indent": 2\n}'}
          />
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Fields, Selects &amp; Sliders</CardTitle>
          <CardDescription>Structured form fields, validation, and range sliders</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Algorithm</FieldLabel>
              <Select defaultValue="sha256">
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="md5">MD5 (128-bit)</SelectItem>
                  <SelectItem value="sha256">SHA-256</SelectItem>
                  <SelectItem value="sha512">SHA-512</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Native Select</FieldLabel>
              <NativeSelect className="w-full" defaultValue="oklch">
                <NativeSelectOption value="hex">HEX</NativeSelectOption>
                <NativeSelectOption value="rgb">RGB</NativeSelectOption>
                <NativeSelectOption value="oklch">OKLCH</NativeSelectOption>
              </NativeSelect>
            </Field>
          </div>
          <Field data-invalid="true">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Invalid Pattern</Label>
              <FieldError>Unclosed character class `[a-z`</FieldError>
            </div>
            <Input aria-invalid="true" defaultValue="[a-z" className="font-mono text-xs" />
          </Field>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">Lightness</span>
              <span className="font-mono text-muted-foreground">{sliderValue[0]}%</span>
            </div>
            <Slider
              value={sliderValue}
              onValueChange={(v) => setSliderValue(Array.isArray(v) ? [...v] : [v])}
              min={0}
              max={100}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function DataLayoutTabPanel(): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>
              <FileCode2 className="size-3.5" />
              payload.diff.json
            </CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={'{\n  "ok": true\n}'} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent lineNumbers className="text-xs">
            <CodeBlockLine>{'{'}</CodeBlockLine>
            <CodeBlockLine variant="removed">{'  "indent": 4,'}</CodeBlockLine>
            <CodeBlockLine variant="added">{'  "indent": 2,'}</CodeBlockLine>
            <CodeBlockLine variant="highlighted">{'  "theme": "mist"'}</CodeBlockLine>
            <CodeBlockLine>{'}'}</CodeBlockLine>
          </CodeBlockContent>
          <CodeBlockFooter className="text-xs">
            <span>5 lines · UTF-8</span>
            <span className="ml-auto font-mono">108 B</span>
          </CodeBlockFooter>
        </CodeBlock>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Tabs &amp; Resizable Split</CardTitle>
            <CardDescription>Line tabs and adjustable side-by-side panes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Tabs defaultValue="split">
              <TabsList variant="line">
                <TabsTrigger value="split">Split View</TabsTrigger>
                <TabsTrigger value="raw">Raw</TabsTrigger>
                <TabsTrigger value="tree">Tree</TabsTrigger>
              </TabsList>
              <TabsContent value="split">
                <div className="h-28 overflow-hidden rounded-lg border border-border">
                  <ResizablePanelGroup orientation="horizontal">
                    <ResizablePanel defaultSize={50} minSize={25}>
                      <div className="flex h-full flex-col justify-between bg-muted/30 p-2.5">
                        <span className="text-xs font-medium">Input Pane</span>
                        <code className="font-mono text-xs text-muted-foreground">
                          eyJhbGciOiJIUzI1NiJ9
                        </code>
                      </div>
                    </ResizablePanel>
                    <ResizableHandle withHandle />
                    <ResizablePanel defaultSize={50} minSize={25}>
                      <div className="flex h-full flex-col justify-between p-2.5">
                        <span className="text-xs font-medium">Decoded Pane</span>
                        <code className="font-mono text-xs text-primary">
                          &#123; &quot;alg&quot;: &quot;HS256&quot; &#125;
                        </code>
                      </div>
                    </ResizablePanel>
                  </ResizablePanelGroup>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Data Table</CardTitle>
            <CardDescription>Structured digest &amp; claim rows</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead className="text-right">State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-mono text-xs">alg</TableCell>
                  <TableCell className="font-mono text-xs">HS256</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="secondary">Valid</Badge>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">sub</TableCell>
                  <TableCell className="font-mono text-xs">dev_01</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="outline">Claim</Badge>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">exp</TableCell>
                  <TableCell className="font-mono text-xs">179654</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="destructive">Expired</Badge>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Hierarchy &amp; Accordion</CardTitle>
            <CardDescription>Breadcrumb, Accordion, and Pagination</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Breadcrumb>
              <BreadcrumbList className="text-xs">
                <BreadcrumbItem>
                  <BreadcrumbLink href="#/tools">Tools</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbLink href="#/tools">Data</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>JSON</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
            <Separator />
            <Accordion defaultValue={['item-1']}>
              <AccordionItem value="item-1">
                <AccordionTrigger className="py-1.5 text-xs">Parser Options</AccordionTrigger>
                <AccordionContent className="pb-1.5 text-xs text-muted-foreground">
                  Strict RFC 8259 mode with BigInt preservation.
                </AccordionContent>
              </AccordionItem>
              <AccordionItem value="item-2">
                <AccordionTrigger className="py-1.5 text-xs">Schema Validation</AccordionTrigger>
                <AccordionContent className="pb-1.5 text-xs text-muted-foreground">
                  Draft 2020-12 schema checking.
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            <Pagination className="justify-start">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious href="#/ui-kit" />
                </PaginationItem>
                <PaginationItem>
                  <PaginationLink href="#/ui-kit" isActive>
                    1
                  </PaginationLink>
                </PaginationItem>
                <PaginationItem>
                  <PaginationLink href="#/ui-kit">2</PaginationLink>
                </PaginationItem>
                <PaginationItem>
                  <PaginationNext href="#/ui-kit" />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Scroll Area</CardTitle>
            <CardDescription>Bounded token-stream viewport with themed scrollbar</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-md border border-border bg-muted/20">
              <ScrollArea className="max-h-24 *:data-[slot=scroll-area-viewport]:max-h-24">
                <div className="divide-y divide-border p-1.5 pr-3 font-mono text-xs">
                  {SCROLL_PREVIEW_TOKENS.map((token) => (
                    <div key={token.name} className="flex items-center justify-between gap-2 py-1">
                      <span className="truncate font-medium text-foreground">{token.name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">{token.value}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {token.scope}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </CardContent>
        </Card>

        <Empty className="border border-dashed border-border p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Search className="size-4" />
            </EmptyMedia>
            <EmptyTitle className="text-sm">No Matches Found</EmptyTitle>
            <EmptyDescription className="text-xs">
              Paste a payload or load a sample fixture to inspect output.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="outline">
              Load Sample
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    </div>
  )
}

function OverlaysTabPanel(): React.JSX.Element {
  return (
    <div className="grid grid-cols-3 gap-3">
      <Card size="sm">
        <CardHeader>
          <CardTitle>Alerts, Badges &amp; Kbd</CardTitle>
          <CardDescription>Inline status banners and shortcut chips</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="destructive">Error</Badge>
            <KbdGroup>
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </div>
          <Alert>
            <Info className="size-4" />
            <AlertTitle>Offline Local Execution</AlertTitle>
            <AlertDescription>Payloads never leave your machine.</AlertDescription>
            <AlertAction>
              <Button size="xs" variant="outline">
                Details
              </Button>
            </AlertAction>
          </Alert>
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Invalid JSON Syntax</AlertTitle>
            <AlertDescription>Unexpected token at line 4, column 12.</AlertDescription>
          </Alert>
          <div className="space-y-2 pt-1">
            <Progress value={72}>
              <ProgressLabel className="text-xs">Hashing 29 methods</ProgressLabel>
              <ProgressValue className="text-xs" />
              <ProgressTrack>
                <ProgressIndicator />
              </ProgressTrack>
            </Progress>
            <div className="flex items-center gap-2.5">
              <Spinner className="size-4 text-primary" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Frosted Menu &amp; Command</CardTitle>
          <CardDescription>Translucent popover surface &amp; hover tooltip</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg bg-popover/70 p-1 shadow-md ring-1 ring-foreground/10 backdrop-blur-2xl backdrop-saturate-150">
            <div className="flex items-center gap-2 border-b border-border/60 px-2 py-1.5 text-xs text-muted-foreground">
              <Search className="size-3.5" />
              <span>Filter commands...</span>
            </div>
            <div className="space-y-0.5 pt-1 text-sm">
              <div className="flex items-center justify-between rounded-md bg-accent px-2 py-1 text-accent-foreground">
                <span className="flex items-center gap-2">
                  <Braces className="size-3.5" />
                  Format JSON
                </span>
                <KbdGroup>
                  <Kbd>⌘</Kbd>
                  <Kbd>⇧</Kbd>
                  <Kbd>F</Kbd>
                </KbdGroup>
              </div>
              <div className="flex items-center justify-between rounded-md px-2 py-1 text-popover-foreground">
                <span className="flex items-center gap-2">
                  <Copy className="size-3.5" />
                  Copy Output
                </span>
                <KbdGroup>
                  <Kbd>⌘</Kbd>
                  <Kbd>C</Kbd>
                </KbdGroup>
              </div>
              <Separator className="my-1" />
              <div className="flex items-center gap-2 rounded-md px-2 py-1 text-destructive">
                <Trash2 className="size-3.5" />
                Clear Workspace
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">
              Tooltip: Copy SHA-256
            </div>
            <Badge variant="outline" className="font-mono text-[11px]">
              ring-foreground/10
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Modal Dialog &amp; Toast</CardTitle>
          <CardDescription>Recessed footer dialog &amp; status notification</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl bg-popover p-4 ring-1 ring-foreground/10">
            <div className="space-y-1">
              <h4 className="text-sm font-medium">Save Preset</h4>
              <p className="text-xs text-muted-foreground">
                Store this configuration for quick reuse across sessions.
              </p>
            </div>
            <Input className="mt-2.5" defaultValue="RFC 7519 Strict" />
            <div className="-mx-4 -mb-4 mt-3 flex justify-end gap-2 rounded-b-xl border-t bg-muted/50 px-4 py-2.5">
              <Button size="sm" variant="outline">
                Cancel
              </Button>
              <Button size="sm">Save Preset</Button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border bg-popover px-3 py-2.5 shadow-sm">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-primary" />
              <div>
                <p className="text-xs font-medium">Copied to clipboard</p>
                <p className="text-[11px] text-muted-foreground">SHA-256 digest (64 chars)</p>
              </div>
            </div>
            <Button size="xs" variant="ghost">
              Undo
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function WorkbenchTabPanel(): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div className="rd-pattern-bar">
        <span className="rd-slash">/</span>
        <input
          type="text"
          readOnly
          value="(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})"
          className="min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
        />
        <span className="rd-slash">/</span>
        <div className="flex items-center gap-1">
          <button type="button" className="rd-flag-btn" data-active="true">
            g
          </button>
          <button type="button" className="rd-flag-btn">
            i
          </button>
          <button type="button" className="rd-flag-btn" data-active="true">
            m
          </button>
        </div>
        <div className="rd-seg-group">
          <button type="button" className="rd-seg-btn" data-active="true">
            Format
          </button>
          <button type="button" className="rd-seg-btn">
            Minify
          </button>
          <button type="button" className="rd-seg-btn">
            Tree
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="rd-preset-btn" data-active="true">
            ISO Date
          </button>
          <button type="button" className="rd-preset-btn">
            JWT
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card size="sm">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <Terminal className="size-3.5 text-muted-foreground" />
              Raw Input
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button size="xs" variant="outline">
                <ClipboardPaste className="size-3" />
                Paste
              </Button>
              <Button size="xs" variant="ghost">
                <Trash2 className="size-3" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <Textarea
              readOnly
              rows={4}
              className="min-h-24 font-mono text-xs"
              value={'{"service":"developer-toolbox","theme":"mist","accent":"#432dd7"}'}
            />
          </CardContent>
          <CardFooter className="justify-between text-xs text-muted-foreground">
            <span>UTF-8 · 1 line</span>
            <span className="font-mono">62 B</span>
          </CardFooter>
        </Card>

        <Card size="sm">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <Sparkles className="size-3.5 text-primary" />
              Formatted Output
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button size="xs" variant="outline">
                <ArrowLeftRight className="size-3" />
                Swap
              </Button>
              <Button size="xs">
                <Check className="size-3" />
                Copy
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <CodeBlock size="sm">
              <CodeBlockContent lineNumbers className="py-2 text-xs">
                {
                  '{\n  "service": "developer-toolbox",\n  "theme": "mist",\n  "accent": "#432dd7"\n}'
                }
              </CodeBlockContent>
            </CodeBlock>
          </CardContent>
          <CardFooter className="justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5 text-foreground">
              <Badge variant="secondary">Valid JSON</Badge>
              <span>0.3 ms</span>
            </span>
            <span className="font-mono">84 B</span>
          </CardFooter>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <KeyRound className="size-3.5 text-muted-foreground" />
              Digest Strip
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <ButtonGroupText className="border-0 bg-transparent px-1 font-mono text-xs">
                  SHA-256
                </ButtonGroupText>
              </InputGroupAddon>
              <InputGroupInput
                readOnly
                className="font-mono text-xs"
                value="2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="xs" aria-label="Copy SHA-256">
                  <Copy className="size-3.5" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <ButtonGroupText className="border-0 bg-transparent px-1 font-mono text-xs">
                  MD5
                </ButtonGroupText>
              </InputGroupAddon>
              <InputGroupInput
                readOnly
                className="font-mono text-xs"
                value="b10a8db164e0754105b7a99be72e3fe5"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="xs" aria-label="Copy MD5">
                  <Copy className="size-3.5" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <Palette className="size-3.5 text-muted-foreground" />
              Color Swatch &amp; Contrast
            </CardTitle>
            <Badge>AAA 9.4:1</Badge>
          </CardHeader>
          <CardContent className="flex items-center gap-3">
            <div
              className="h-16 w-20 shrink-0 rounded-lg border border-border"
              style={{ backgroundColor: '#432dd7' }}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <InputGroupText className="font-mono text-xs">HEX</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput readOnly className="font-mono text-xs" value="#432DD7" />
              </InputGroup>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <InputGroupText className="font-mono text-xs">OKLCH</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput readOnly className="font-mono text-xs" value="0.457 0.24 277.02" />
              </InputGroup>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function UiKitRoute(): React.JSX.Element {
  const { tab, theme: searchTheme } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { setTheme } = useTheme()
  const activeTab: UiKitTab = tab ?? 'controls'

  useEffect(() => {
    if (searchTheme === 'light' || searchTheme === 'dark') {
      setTheme(searchTheme)
    }
  }, [searchTheme, setTheme])

  const handleTabChange = (nextTab: string): void => {
    const parsed = parseTab(nextTab)
    if (!parsed) return
    void navigate({
      search: (prev) => ({ ...prev, tab: parsed })
    })
  }

  return (
    <section className="space-y-3" data-testid="ui-kit-root" data-active-tab={activeTab}>
      <header className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight">UI Kit</h2>
            <Badge variant="secondary" className="font-mono text-[11px]">
              shadcn/ui · base-nova · mist
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Supported developer-utility primitives and workbench compositions for Stitch Canvas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1 text-xs">
            <Layers className="size-3" />
            {TAB_LABELS[activeTab]}
          </Badge>
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="controls">Controls &amp; Forms</TabsTrigger>
          <TabsTrigger value="data-layout">Data, Code &amp; Layout</TabsTrigger>
          <TabsTrigger value="overlays">Feedback &amp; Overlays</TabsTrigger>
          <TabsTrigger value="workbench">Workbench Patterns</TabsTrigger>
        </TabsList>

        <TabsContent value="controls" className="pt-1">
          <ControlsTabPanel />
        </TabsContent>
        <TabsContent value="data-layout" className="pt-1">
          <DataLayoutTabPanel />
        </TabsContent>
        <TabsContent value="overlays" className="pt-1">
          <OverlaysTabPanel />
        </TabsContent>
        <TabsContent value="workbench" className="pt-1">
          <WorkbenchTabPanel />
        </TabsContent>
      </Tabs>
    </section>
  )
}
