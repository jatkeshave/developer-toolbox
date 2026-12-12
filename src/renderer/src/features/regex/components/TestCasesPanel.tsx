import { useRef, useState } from 'react'
import { CheckCircle2, Download, Plus, Trash2, Upload, XCircle } from 'lucide-react'
import type {
  RegexTestCase,
  RegexTestCaseResult,
  RegexTestExpectation
} from '@renderer/features/regex/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Button } from '@renderer/shadcn/ui/button'
import { Input } from '@renderer/shadcn/ui/input'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Switch } from '@renderer/shadcn/ui/switch'

export interface TestCasesPanelProps {
  cases: RegexTestCase[]
  results: RegexTestCaseResult[]
  onChangeCases: (next: RegexTestCase[]) => void
}

const EXPECTATION_OPTIONS: ReadonlyArray<{ value: RegexTestExpectation; label: string }> = [
  { value: 'matches', label: 'Matches' },
  { value: 'noMatch', label: 'Does not match' },
  { value: 'matchCount', label: 'Exact match count' },
  { value: 'firstMatch', label: 'First match equals' },
  { value: 'replacement', label: 'Expected replacement' }
]

function isValidExpectation(val: unknown): val is RegexTestExpectation {
  return (
    val === 'matches' ||
    val === 'noMatch' ||
    val === 'matchCount' ||
    val === 'firstMatch' ||
    val === 'replacement'
  )
}

export function TestCasesPanel({
  cases,
  results,
  onChangeCases
}: TestCasesPanelProps): React.JSX.Element {
  const [failingOnly, setFailingOnly] = useState<boolean>(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const resultMap = new Map<string, RegexTestCaseResult>()
  for (const r of results) {
    resultMap.set(r.id, r)
  }

  const totalCount = cases.length
  const passingCount = cases.filter((c) => resultMap.get(c.id)?.passed).length
  const allPassing = totalCount > 0 && passingCount === totalCount

  const visibleCases = failingOnly
    ? cases.filter((c) => !(resultMap.get(c.id)?.passed ?? false))
    : cases

  const handleAddCase = (): void => {
    const id = `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const nextCase: RegexTestCase = {
      id,
      label: `Case ${cases.length + 1}`,
      input: '',
      expectation: 'matches'
    }
    onChangeCases([...cases, nextCase])
  }

  const handleUpdateCase = (id: string, patch: Partial<RegexTestCase>): void => {
    onChangeCases(cases.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }

  const handleDeleteCase = (id: string): void => {
    onChangeCases(cases.filter((c) => c.id !== id))
  }

  const handleExportJson = (): void => {
    const json = JSON.stringify(cases, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'regex-test-cases.json'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      if (!Array.isArray(parsed)) {
        setImportError('JSON file must contain an array of test cases.')
        return
      }
      const imported: RegexTestCase[] = parsed.map((item, idx) => {
        const record = (typeof item === 'object' && item !== null ? item : {}) as Record<
          string,
          unknown
        >
        return {
          id:
            typeof record.id === 'string' && record.id.trim().length > 0
              ? record.id
              : `tc-imp-${Date.now()}-${idx}`,
          label:
            typeof record.label === 'string' && record.label.trim().length > 0
              ? record.label
              : `Imported ${idx + 1}`,
          input: typeof record.input === 'string' ? record.input : '',
          expectation: isValidExpectation(record.expectation) ? record.expectation : 'matches',
          expectedCount:
            typeof record.expectedCount === 'number' ? record.expectedCount : undefined,
          expectedText: typeof record.expectedText === 'string' ? record.expectedText : undefined
        }
      })
      setImportError(null)
      onChangeCases(imported)
    } catch {
      setImportError('Failed to parse JSON test cases file.')
    }
  }

  return (
    <div className="p-4 space-y-3 text-xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-medium',
              totalCount === 0
                ? 'bg-muted text-muted-foreground'
                : allPassing
                  ? 'rd-badge-pass'
                  : 'rd-badge-fail'
            )}
          >
            {passingCount} / {totalCount} passing
          </span>

          <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
            <Switch
              size="sm"
              checked={failingOnly}
              onCheckedChange={(checked) => setFailingOnly(checked)}
            />
            <span>Failing only</span>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3" aria-hidden="true" />
            <span>Import JSON</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleExportJson}
            disabled={cases.length === 0}
          >
            <Download className="size-3" aria-hidden="true" />
            <span>Export JSON</span>
          </Button>
          <Button type="button" variant="default" size="xs" onClick={handleAddCase}>
            <Plus className="size-3" aria-hidden="true" />
            <span>Add Case</span>
          </Button>
        </div>
      </div>

      {importError ? (
        <div className="rounded-lg border px-2.5 py-1.5 text-[11px] rd-badge-fail">
          {importError}
        </div>
      ) : null}

      {/* Cases List */}
      {visibleCases.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
          {cases.length === 0
            ? 'No test cases yet. Click "+ Add Case" or load a preset from the Library.'
            : 'All test cases are passing.'}
        </div>
      ) : (
        <ScrollArea className="max-h-[420px] *:data-[slot=scroll-area-viewport]:max-h-[420px]">
          <div className="space-y-2.5 pr-3">
            {visibleCases.map((tc) => {
              const res = resultMap.get(tc.id)
              const passed = res?.passed ?? false

              return (
                <div key={tc.id} className="rounded-lg border border-border bg-card p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={tc.label}
                      onChange={(e) => handleUpdateCase(tc.id, { label: e.target.value })}
                      placeholder="Test case label"
                      aria-label="Test case label"
                      className="h-7 text-xs font-medium flex-1"
                    />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium',
                          passed ? 'rd-badge-pass' : 'rd-badge-fail'
                        )}
                      >
                        {passed ? (
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                        ) : (
                          <XCircle className="size-3" aria-hidden="true" />
                        )}
                        <span>{passed ? 'Pass' : 'Fail'}</span>
                      </span>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleDeleteCase(tc.id)}
                        aria-label={`Delete ${tc.label}`}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Test Input
                      </label>
                      <Input
                        value={tc.input}
                        onChange={(e) => handleUpdateCase(tc.id, { input: e.target.value })}
                        placeholder="Input string..."
                        className="h-7 font-mono text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Expectation
                      </label>
                      <select
                        value={tc.expectation}
                        onChange={(e) => {
                          const nextExp = e.target.value as RegexTestExpectation
                          handleUpdateCase(tc.id, { expectation: nextExp })
                        }}
                        className="h-7 w-full rounded-lg border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring/50"
                      >
                        {EXPECTATION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {tc.expectation === 'matchCount' ? (
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Expected Match Count
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={tc.expectedCount ?? 0}
                        onChange={(e) =>
                          handleUpdateCase(tc.id, { expectedCount: Number(e.target.value) || 0 })
                        }
                        className="h-7 font-mono text-xs"
                      />
                    </div>
                  ) : null}

                  {tc.expectation === 'firstMatch' || tc.expectation === 'replacement' ? (
                    <div className="space-y-1">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {tc.expectation === 'firstMatch'
                          ? 'Expected First Match'
                          : 'Expected Replacement'}
                      </label>
                      <Input
                        value={tc.expectedText ?? ''}
                        onChange={(e) => handleUpdateCase(tc.id, { expectedText: e.target.value })}
                        placeholder="Expected text..."
                        className="h-7 font-mono text-xs"
                      />
                    </div>
                  ) : null}

                  {res ? (
                    <div
                      className={cn(
                        'text-[11px] font-mono',
                        passed ? 'rd-status-pass' : 'rd-status-fail'
                      )}
                    >
                      {res.actualSummary}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}
