import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Check,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  FileCheck2,
  FolderOpen,
  Hash,
  Layers,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import {
  ALL_HASH_ALGORITHM_IDS,
  DEFAULT_HASH_OPTIONS,
  HASH_ALGORITHMS,
  HASH_CATEGORIES,
  encodeInputBytes,
  formatByteSize,
  formatDigestHex,
  getHashAlgorithmById,
  getHashCategoryLabel,
  verifyDigestMatch
} from '@renderer/features/hash/algorithms'
import {
  getCachedDigests,
  getHashSessionSnapshot,
  getSourceCacheId,
  setHashSessionSnapshot
} from '@renderer/features/hash/hash-cache'
import { runHashCalculation } from '@renderer/features/hash/hash-client'
import type {
  DigestOutputFormat,
  HashAlgorithm,
  HashCategory,
  HashComputeOptions,
  HashDigestEntry,
  HashParamKind,
  HashSourceDescriptor,
  TextInputEncoding
} from '@renderer/features/hash/types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button, buttonVariants } from '@renderer/shadcn/ui/button'
import { ButtonGroup } from '@renderer/shadcn/ui/button-group'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@renderer/shadcn/ui/card'
import { Input } from '@renderer/shadcn/ui/input'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/shadcn/ui/popover'
import { Progress } from '@renderer/shadcn/ui/progress'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Spinner } from '@renderer/shadcn/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'
import { Textarea } from '@renderer/shadcn/ui/textarea'

const TOOL_DESCRIPTION =
  'Compute cryptographic hashes, checksums, XOFs, and KDFs across 54 algorithms.'
const MAX_TEXT_LENGTH = 20000
const SCRYPT_COST_N_OPTIONS: readonly number[] = [
  256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536
]

const OUTPUT_FORMAT_OPTIONS: ReadonlyArray<{ id: DigestOutputFormat; label: string }> = [
  { id: 'hex-lower', label: 'hex' },
  { id: 'hex-upper', label: 'HEX' },
  { id: 'base64', label: 'Base64' }
]

const INPUT_ENCODING_OPTIONS: ReadonlyArray<{ id: TextInputEncoding; label: string }> = [
  { id: 'utf8', label: 'UTF-8' },
  { id: 'hex', label: 'Hex' }
]

type HashPageMode = 'single' | 'all'

interface HashSearchParams {
  mode?: HashPageMode
}

interface AsyncComputeState {
  requestKey: string
  digests: Record<string, HashDigestEntry>
  durationMs: number
  fromCache: boolean
  completed: boolean
  cancelled: boolean
  bytesProcessed: number
  totalBytes: number
  error?: string
}

export const Route = createFileRoute('/tools/hash-generator')({
  staticData: {
    nav: {
      label: 'Hash Generator',
      icon: Hash,
      category: 'security',
      order: 6,
      badge: 54,
      description: TOOL_DESCRIPTION
    }
  },
  validateSearch: (search: Record<string, unknown>): HashSearchParams => ({
    mode: search.mode === 'all' ? 'all' : undefined
  }),
  component: HashGeneratorRoute
})

function getEngineLabel(engine: HashAlgorithm['engine']): string {
  return engine === 'hash-wasm' ? 'WASM' : 'Noble'
}

function clampInt(rawValue: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(rawValue, 10)
  if (Number.isNaN(parsed)) {
    return fallback
  }
  return Math.max(min, Math.min(max, parsed))
}

function filterAlgorithms(query: string, category: HashCategory | 'all'): readonly HashAlgorithm[] {
  const normalized = query.trim().toLowerCase()
  return HASH_ALGORITHMS.filter((algorithm) => {
    if (category !== 'all' && algorithm.category !== category) {
      return false
    }
    if (!normalized) {
      return true
    }
    return (
      algorithm.name.toLowerCase().includes(normalized) ||
      algorithm.id.toLowerCase().includes(normalized) ||
      algorithm.description.toLowerCase().includes(normalized) ||
      algorithm.example.toLowerCase().includes(normalized)
    )
  })
}

function OutputFormatButtons({
  value,
  onChange
}: {
  value: DigestOutputFormat
  onChange: (next: DigestOutputFormat) => void
}): React.JSX.Element {
  return (
    <ButtonGroup aria-label="Digest output format">
      {OUTPUT_FORMAT_OPTIONS.map((option) => (
        <Button
          key={option.id}
          type="button"
          size="sm"
          variant={value === option.id ? 'default' : 'outline'}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </Button>
      ))}
    </ButtonGroup>
  )
}

function InputEncodingButtons({
  value,
  onChange,
  size = 'xs',
  ariaLabel = 'Input encoding'
}: {
  value: TextInputEncoding
  onChange: (next: TextInputEncoding) => void
  size?: 'xs' | 'sm'
  ariaLabel?: string
}): React.JSX.Element {
  return (
    <ButtonGroup aria-label={ariaLabel}>
      {INPUT_ENCODING_OPTIONS.map((option) => (
        <Button
          key={option.id}
          type="button"
          size={size}
          variant={value === option.id ? 'default' : 'outline'}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </Button>
      ))}
    </ButtonGroup>
  )
}

function HmacControls({
  options,
  hmacKeyError,
  onPatchOptions
}: {
  options: HashComputeOptions
  hmacKeyError: string | null
  onPatchOptions: (patch: Partial<HashComputeOptions>) => void
}): React.JSX.Element {
  const hmacEnabled = Boolean(options.hmacEnabled)
  const keyEncoding = options.hmacKeyEncoding ?? DEFAULT_HASH_OPTIONS.hmacKeyEncoding

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        type="button"
        size="sm"
        variant={hmacEnabled ? 'default' : 'outline'}
        aria-pressed={hmacEnabled}
        onClick={() => onPatchOptions({ hmacEnabled: !hmacEnabled })}
      >
        HMAC
      </Button>
      {hmacEnabled ? (
        <>
          <Input
            value={options.hmacKey ?? ''}
            onChange={(e) => onPatchOptions({ hmacKey: e.target.value })}
            placeholder="HMAC secret key…"
            aria-label="HMAC secret key"
            aria-invalid={Boolean(hmacKeyError)}
            title={hmacKeyError ?? undefined}
            className="h-7 w-40 font-mono text-xs"
          />
          <InputEncodingButtons
            value={keyEncoding}
            onChange={(next) => onPatchOptions({ hmacKeyEncoding: next })}
            ariaLabel="HMAC key encoding"
          />
        </>
      ) : null}
    </div>
  )
}

function AlgorithmParamControls({
  paramKind,
  options,
  onPatchOptions
}: {
  paramKind?: HashParamKind
  options: HashComputeOptions
  onPatchOptions: (patch: Partial<HashComputeOptions>) => void
}): React.JSX.Element | null {
  if (!paramKind) {
    return null
  }

  const saltValue = options.kdfSalt ?? DEFAULT_HASH_OPTIONS.kdfSalt

  switch (paramKind) {
    case 'xof-bytes':
      return (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Output bytes</span>
          <Input
            type="number"
            min={1}
            max={256}
            value={options.xofOutputBytes ?? DEFAULT_HASH_OPTIONS.xofOutputBytes}
            onChange={(e) =>
              onPatchOptions({
                xofOutputBytes: clampInt(
                  e.target.value,
                  1,
                  256,
                  DEFAULT_HASH_OPTIONS.xofOutputBytes
                )
              })
            }
            className="h-7 w-20 font-mono text-xs"
          />
        </label>
      )

    case 'xxhash-seed':
      return (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Seed</span>
          <Input
            type="number"
            min={0}
            max={4294967295}
            value={options.xxhashSeed ?? DEFAULT_HASH_OPTIONS.xxhashSeed}
            onChange={(e) =>
              onPatchOptions({
                xxhashSeed: clampInt(e.target.value, 0, 4294967295, DEFAULT_HASH_OPTIONS.xxhashSeed)
              })
            }
            className="h-7 w-28 font-mono text-xs"
          />
        </label>
      )

    case 'argon2':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Salt</span>
            <Input
              value={saltValue}
              onChange={(e) => onPatchOptions({ kdfSalt: e.target.value })}
              placeholder="Salt…"
              className="h-7 w-28 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Memory (KiB)</span>
            <Input
              type="number"
              min={64}
              max={262144}
              step={512}
              value={options.argon2MemoryKiB ?? DEFAULT_HASH_OPTIONS.argon2MemoryKiB}
              onChange={(e) =>
                onPatchOptions({
                  argon2MemoryKiB: clampInt(
                    e.target.value,
                    64,
                    262144,
                    DEFAULT_HASH_OPTIONS.argon2MemoryKiB
                  )
                })
              }
              className="h-7 w-24 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Iterations</span>
            <Input
              type="number"
              min={1}
              max={32}
              value={options.argon2Iterations ?? DEFAULT_HASH_OPTIONS.argon2Iterations}
              onChange={(e) =>
                onPatchOptions({
                  argon2Iterations: clampInt(
                    e.target.value,
                    1,
                    32,
                    DEFAULT_HASH_OPTIONS.argon2Iterations
                  )
                })
              }
              className="h-7 w-16 font-mono text-xs"
            />
          </label>
        </div>
      )

    case 'bcrypt':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Salt</span>
            <Input
              value={saltValue}
              onChange={(e) => onPatchOptions({ kdfSalt: e.target.value })}
              placeholder="Salt…"
              className="h-7 w-28 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Cost</span>
            <Input
              type="number"
              min={4}
              max={14}
              value={options.bcryptCost ?? DEFAULT_HASH_OPTIONS.bcryptCost}
              onChange={(e) =>
                onPatchOptions({
                  bcryptCost: clampInt(e.target.value, 4, 14, DEFAULT_HASH_OPTIONS.bcryptCost)
                })
              }
              className="h-7 w-16 font-mono text-xs"
            />
          </label>
        </div>
      )

    case 'scrypt':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Salt</span>
            <Input
              value={saltValue}
              onChange={(e) => onPatchOptions({ kdfSalt: e.target.value })}
              placeholder="Salt…"
              className="h-7 w-28 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Cost N</span>
            <NativeSelect
              size="sm"
              value={String(options.scryptCostN ?? DEFAULT_HASH_OPTIONS.scryptCostN)}
              onChange={(e) =>
                onPatchOptions({
                  scryptCostN: clampInt(
                    e.target.value,
                    256,
                    65536,
                    DEFAULT_HASH_OPTIONS.scryptCostN
                  )
                })
              }
              className="w-24 font-mono text-xs"
            >
              {SCRYPT_COST_N_OPTIONS.map((costN) => (
                <NativeSelectOption key={costN} value={String(costN)}>
                  {costN}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Block r</span>
            <Input
              type="number"
              min={1}
              max={32}
              value={options.scryptBlockSizeR ?? DEFAULT_HASH_OPTIONS.scryptBlockSizeR}
              onChange={(e) =>
                onPatchOptions({
                  scryptBlockSizeR: clampInt(
                    e.target.value,
                    1,
                    32,
                    DEFAULT_HASH_OPTIONS.scryptBlockSizeR
                  )
                })
              }
              className="h-7 w-16 font-mono text-xs"
            />
          </label>
        </div>
      )

    case 'pbkdf2':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Salt</span>
            <Input
              value={saltValue}
              onChange={(e) => onPatchOptions({ kdfSalt: e.target.value })}
              placeholder="Salt…"
              className="h-7 w-28 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Iterations</span>
            <Input
              type="number"
              min={1}
              max={1000000}
              step={1000}
              value={options.pbkdf2Iterations ?? DEFAULT_HASH_OPTIONS.pbkdf2Iterations}
              onChange={(e) =>
                onPatchOptions({
                  pbkdf2Iterations: clampInt(
                    e.target.value,
                    1,
                    1000000,
                    DEFAULT_HASH_OPTIONS.pbkdf2Iterations
                  )
                })
              }
              className="h-7 w-24 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Bytes</span>
            <Input
              type="number"
              min={1}
              max={256}
              value={options.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength}
              onChange={(e) =>
                onPatchOptions({
                  kdfKeyLength: clampInt(e.target.value, 1, 256, DEFAULT_HASH_OPTIONS.kdfKeyLength)
                })
              }
              className="h-7 w-16 font-mono text-xs"
            />
          </label>
        </div>
      )

    case 'hkdf':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Salt</span>
            <Input
              value={saltValue}
              onChange={(e) => onPatchOptions({ kdfSalt: e.target.value })}
              placeholder="Salt…"
              className="h-7 w-24 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Info</span>
            <Input
              value={options.hkdfInfo ?? DEFAULT_HASH_OPTIONS.hkdfInfo}
              onChange={(e) => onPatchOptions({ hkdfInfo: e.target.value })}
              placeholder="Context…"
              className="h-7 w-24 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Bytes</span>
            <Input
              type="number"
              min={1}
              max={256}
              value={options.kdfKeyLength ?? DEFAULT_HASH_OPTIONS.kdfKeyLength}
              onChange={(e) =>
                onPatchOptions({
                  kdfKeyLength: clampInt(e.target.value, 1, 256, DEFAULT_HASH_OPTIONS.kdfKeyLength)
                })
              }
              className="h-7 w-16 font-mono text-xs"
            />
          </label>
        </div>
      )
  }
}

function LoadedFilePanel({
  file,
  isComputing,
  wasCancelled,
  progressPercent,
  bytesProcessed,
  totalBytes,
  hasPreviousText,
  onCancel,
  onRecompute,
  onRemove
}: {
  file: File
  isComputing: boolean
  wasCancelled: boolean
  progressPercent: number
  bytesProcessed: number
  totalBytes: number
  hasPreviousText: boolean
  onCancel: () => void
  onRecompute: () => void
  onRemove: () => void
}): React.JSX.Element {
  const effectiveTotal = totalBytes > 0 ? totalBytes : file.size

  return (
    <div className="flex min-h-56 flex-col justify-between rounded-lg border bg-muted/30 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-background text-primary">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="truncate font-mono text-sm font-semibold text-foreground">{file.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {formatByteSize(file.size)} · {file.size.toLocaleString()} bytes
            </p>
          </div>
        </div>

        <Badge variant="outline" className="shrink-0">
          {file.type || 'application/octet-stream'}
        </Badge>
      </div>

      <div className="my-4 space-y-2">
        {isComputing ? (
          <>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">
                Streaming file ({formatByteSize(bytesProcessed)} / {formatByteSize(effectiveTotal)})
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-muted-foreground tabular-nums">
                  {progressPercent}%
                </span>
                <Button type="button" size="xs" variant="destructive" onClick={onCancel}>
                  Cancel
                </Button>
              </div>
            </div>
            <Progress value={progressPercent} aria-label="File hashing progress" />
          </>
        ) : wasCancelled ? (
          <div className="flex items-center justify-between gap-2">
            <Badge variant="destructive">Cancelled</Badge>
            <Button type="button" size="xs" variant="outline" onClick={onRecompute}>
              <RotateCcw className="h-3 w-3" />
              Recompute
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Cached / Ready</Badge>
            <span className="text-xs text-muted-foreground">
              File streamed off-thread without loading into the text box.
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <span className="text-xs text-muted-foreground">
          {hasPreviousText
            ? 'Previous text box content is preserved.'
            : 'Drop another file to replace.'}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={onRemove}>
          Back to Text Editor
        </Button>
      </div>
    </div>
  )
}

function LoadedFileBanner({
  file,
  isComputing,
  wasCancelled,
  progressPercent,
  onCancel,
  onRecompute,
  onReplace,
  onRemove
}: {
  file: File
  isComputing: boolean
  wasCancelled: boolean
  progressPercent: number
  onCancel: () => void
  onRecompute: () => void
  onReplace: () => void
  onRemove: () => void
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <FileCheck2 className="h-4 w-4 shrink-0 text-primary" />
        <span className="truncate font-mono text-xs font-medium text-foreground">{file.name}</span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {formatByteSize(file.size)}
        </span>
        <Badge variant="outline" className="shrink-0">
          {file.type || 'application/octet-stream'}
        </Badge>
      </div>

      {isComputing ? (
        <div className="flex min-w-48 flex-1 items-center gap-2">
          <Progress
            value={progressPercent}
            aria-label="Batch file hashing progress"
            className="flex-1"
          />
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {progressPercent}%
          </span>
          <Button type="button" size="xs" variant="destructive" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      ) : wasCancelled ? (
        <div className="flex items-center gap-2">
          <Badge variant="destructive">Cancelled</Badge>
          <Button type="button" size="xs" variant="outline" onClick={onRecompute}>
            <RotateCcw className="h-3 w-3" />
            Recompute
          </Button>
        </div>
      ) : (
        <Badge variant="secondary">Cached / Ready</Badge>
      )}

      <div className="flex shrink-0 items-center gap-1">
        <Button type="button" size="xs" variant="outline" onClick={onReplace}>
          <FolderOpen className="h-3 w-3" />
          Replace
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={onRemove}>
          <X className="h-3 w-3" />
          Remove File
        </Button>
      </div>
    </div>
  )
}

function HashGeneratorRoute(): React.JSX.Element {
  const { mode: initialMode } = Route.useSearch()
  const initialSnapshot = useMemo(() => getHashSessionSnapshot(), [])

  const [activeTab, setActiveTab] = useState<HashPageMode>(
    () => initialMode ?? initialSnapshot.activeTab
  )
  const [selectedAlgorithmId, setSelectedAlgorithmId] = useState<string>(
    initialSnapshot.selectedAlgorithmId
  )
  const [plainText, setPlainText] = useState<string>(initialSnapshot.plainText)
  const [inputEncoding, setInputEncoding] = useState<TextInputEncoding>(
    initialSnapshot.inputEncoding
  )
  const [loadedFile, setLoadedFile] = useState<File | null>(initialSnapshot.loadedFile)
  const [outputFormat, setOutputFormat] = useState<DigestOutputFormat>(initialSnapshot.outputFormat)
  const [options, setOptions] = useState<HashComputeOptions>(initialSnapshot.options)
  const [verifyInput, setVerifyInput] = useState<string>(initialSnapshot.verifyInput)
  const [batchCategory, setBatchCategory] = useState<HashCategory | 'all'>(
    initialSnapshot.batchCategory
  )
  const [batchQuery, setBatchQuery] = useState<string>(initialSnapshot.batchQuery)

  const [algoPickerOpen, setAlgoPickerOpen] = useState<boolean>(false)
  const [pickerQuery, setPickerQuery] = useState<string>('')
  const [pickerCategory, setPickerCategory] = useState<HashCategory | 'all'>('all')
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState<boolean>(false)
  const [retryNonce, setRetryNonce] = useState<number>(0)
  const [cacheTick, setCacheTick] = useState<number>(0)
  const [asyncState, setAsyncState] = useState<AsyncComputeState | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeCancelRef = useRef<(() => void) | null>(null)

  const activeAlgorithm = useMemo(
    () => getHashAlgorithmById(selectedAlgorithmId),
    [selectedAlgorithmId]
  )

  const filteredPickerAlgorithms = useMemo(
    () => filterAlgorithms(pickerQuery, pickerCategory),
    [pickerQuery, pickerCategory]
  )

  const filteredBatchAlgorithms = useMemo(
    () => filterAlgorithms(batchQuery, batchCategory),
    [batchQuery, batchCategory]
  )

  const source = useMemo<HashSourceDescriptor>(
    () =>
      loadedFile
        ? { kind: 'file', file: loadedFile }
        : { kind: 'text', text: plainText, encoding: inputEncoding },
    [loadedFile, plainText, inputEncoding]
  )

  const sourceId = useMemo(() => getSourceCacheId(source), [source])
  const hasInput = loadedFile !== null || plainText !== ''

  const textValidation = useMemo(():
    { ok: true; byteLength: number } | { ok: false; error: string } => {
    if (loadedFile !== null || plainText === '') {
      return { ok: true, byteLength: 0 }
    }
    const decoded = encodeInputBytes(plainText, inputEncoding)
    if (!decoded.ok) {
      return { ok: false, error: decoded.error }
    }
    return { ok: true, byteLength: decoded.bytes.length }
  }, [loadedFile, plainText, inputEncoding])

  const hmacKeyError = useMemo((): string | null => {
    const checkHmac = activeTab === 'all' || activeAlgorithm.supportsHmac
    if (!checkHmac || !options.hmacEnabled || options.hmacKeyEncoding !== 'hex') {
      return null
    }
    const rawKey = options.hmacKey ?? ''
    if (!rawKey) {
      return null
    }
    const decoded = encodeInputBytes(rawKey, 'hex')
    return decoded.ok ? null : decoded.error
  }, [
    activeTab,
    activeAlgorithm.supportsHmac,
    options.hmacEnabled,
    options.hmacKeyEncoding,
    options.hmacKey
  ])

  const targetAlgorithmIds = useMemo<readonly string[]>(
    () => (activeTab === 'all' ? ALL_HASH_ALGORITHM_IDS : [activeAlgorithm.id]),
    [activeTab, activeAlgorithm.id]
  )

  const optionsKey = useMemo(() => JSON.stringify(options), [options])
  const requestKey = `${sourceId}\0${activeTab}\0${activeTab === 'single' ? activeAlgorithm.id : 'all'}\0${optionsKey}\0${retryNonce}`

  const cacheLookup = useMemo(() => {
    if (!hasInput || !textValidation.ok || hmacKeyError !== null) {
      return {
        cached: {} as Record<string, HashDigestEntry>,
        missingIds: [] as string[]
      }
    }
    void cacheTick
    return getCachedDigests(targetAlgorithmIds, sourceId, options)
  }, [hasInput, textValidation.ok, hmacKeyError, cacheTick, targetAlgorithmIds, sourceId, options])

  useEffect(() => {
    if (!hasInput || !textValidation.ok || hmacKeyError !== null) {
      return
    }
    const initialCheck = getCachedDigests(targetAlgorithmIds, sourceId, options)
    if (initialCheck.missingIds.length === 0) {
      return
    }

    let disposed = false
    const initialTotalBytes = source.kind === 'file' ? source.file.size : 0
    const handle = runHashCalculation({
      source,
      algorithmIds: targetAlgorithmIds,
      options,
      onProgress: (bytesProcessed: number, totalBytes: number): void => {
        if (disposed) return
        setAsyncState((prev) => ({
          requestKey,
          digests: prev?.requestKey === requestKey ? prev.digests : {},
          durationMs: 0,
          fromCache: false,
          completed: false,
          cancelled: false,
          bytesProcessed,
          totalBytes: totalBytes || initialTotalBytes
        }))
      },
      onPartialDigests: (partialDigests: Record<string, HashDigestEntry>): void => {
        if (disposed) return
        queueMicrotask(() => {
          if (disposed) return
          setCacheTick((tick) => tick + 1)
          setAsyncState((prev) => ({
            requestKey,
            digests: {
              ...(prev?.requestKey === requestKey ? prev.digests : {}),
              ...partialDigests
            },
            durationMs: prev?.requestKey === requestKey ? prev.durationMs : 0,
            fromCache: false,
            completed: false,
            cancelled: false,
            bytesProcessed: prev?.requestKey === requestKey ? prev.bytesProcessed : 0,
            totalBytes: prev?.requestKey === requestKey ? prev.totalBytes : initialTotalBytes
          }))
        })
      }
    })
    activeCancelRef.current = handle.cancel

    void handle.promise.then((result) => {
      if (disposed) return
      if (activeCancelRef.current === handle.cancel) {
        activeCancelRef.current = null
      }
      setCacheTick((tick) => tick + 1)
      setAsyncState({
        requestKey,
        digests: result.digests,
        durationMs: result.durationMs,
        fromCache: result.fromCache,
        completed: true,
        cancelled: Boolean(result.cancelled),
        bytesProcessed: initialTotalBytes,
        totalBytes: initialTotalBytes,
        error: result.error
      })
    })

    return () => {
      disposed = true
      if (activeCancelRef.current === handle.cancel) {
        activeCancelRef.current = null
      }
      handle.cancel()
    }
  }, [
    requestKey,
    hasInput,
    textValidation.ok,
    hmacKeyError,
    source,
    sourceId,
    targetAlgorithmIds,
    options
  ])

  const currentAsync = asyncState?.requestKey === requestKey ? asyncState : null

  const activeDigests = useMemo<Record<string, HashDigestEntry>>(() => {
    if (!hasInput || !textValidation.ok || hmacKeyError !== null) {
      return {}
    }
    if (!currentAsync) {
      return cacheLookup.cached
    }
    return {
      ...cacheLookup.cached,
      ...currentAsync.digests
    }
  }, [hasInput, textValidation.ok, hmacKeyError, cacheLookup.cached, currentAsync])

  const wasCancelled = Boolean(currentAsync?.cancelled)
  const computeError = currentAsync?.error
  const isComputing =
    hasInput &&
    textValidation.ok &&
    hmacKeyError === null &&
    cacheLookup.missingIds.length > 0 &&
    !currentAsync?.completed &&
    !wasCancelled &&
    !computeError

  const fromCache =
    hasInput &&
    textValidation.ok &&
    hmacKeyError === null &&
    !isComputing &&
    !wasCancelled &&
    !computeError &&
    (currentAsync === null || currentAsync.fromCache)
  const durationMs = currentAsync?.durationMs ?? 0
  const bytesProcessed = currentAsync?.bytesProcessed ?? 0
  const totalBytes = currentAsync?.totalBytes ?? loadedFile?.size ?? 0
  const progressPercent =
    totalBytes > 0 ? Math.min(100, Math.round((bytesProcessed / totalBytes) * 100)) : 0

  const activeEntry = activeDigests[activeAlgorithm.id]
  const activeEntryHex = activeEntry?.hex ?? ''
  const formattedDigest = useMemo(
    () => (activeEntryHex ? formatDigestHex(activeEntryHex, outputFormat) : ''),
    [activeEntryHex, outputFormat]
  )
  const verifyStatus = useMemo(
    () => verifyDigestMatch(activeEntry, outputFormat, verifyInput),
    [activeEntry, outputFormat, verifyInput]
  )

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

  const handleTabChange = (nextTab: HashPageMode): void => {
    if (nextTab === activeTab) return
    setAsyncState(null)
    setActiveTab(nextTab)
    setHashSessionSnapshot({ activeTab: nextTab })
  }

  const handleSelectAlgorithm = (algorithmId: string): void => {
    const resolved = getHashAlgorithmById(algorithmId)
    setAlgoPickerOpen(false)
    if (resolved.id === selectedAlgorithmId) return
    setAsyncState(null)
    setSelectedAlgorithmId(resolved.id)
    setHashSessionSnapshot({ selectedAlgorithmId: resolved.id })
  }

  const handlePlainTextChange = (value: string): void => {
    const clipped = value.slice(0, MAX_TEXT_LENGTH)
    if (clipped === plainText) return
    setAsyncState(null)
    setPlainText(clipped)
    setHashSessionSnapshot({ plainText: clipped })
  }

  const handleInputEncodingChange = (nextEncoding: TextInputEncoding): void => {
    if (nextEncoding === inputEncoding) return
    setAsyncState(null)
    setInputEncoding(nextEncoding)
    setHashSessionSnapshot({ inputEncoding: nextEncoding })
  }

  const handleLoadedFileChange = (file: File | null): void => {
    setAsyncState(null)
    setLoadedFile(file)
    setHashSessionSnapshot({ loadedFile: file })
  }

  const handleOutputFormatChange = (nextFormat: DigestOutputFormat): void => {
    setOutputFormat(nextFormat)
    setHashSessionSnapshot({ outputFormat: nextFormat })
  }

  const handlePatchOptions = (patch: Partial<HashComputeOptions>): void => {
    setAsyncState(null)
    setOptions((prev) => {
      const next = { ...prev, ...patch }
      setHashSessionSnapshot({ options: next })
      return next
    })
  }

  const handleVerifyInputChange = (value: string): void => {
    setVerifyInput(value)
    setHashSessionSnapshot({ verifyInput: value })
  }

  const handleBatchCategoryChange = (nextCategory: HashCategory | 'all'): void => {
    setBatchCategory(nextCategory)
    setHashSessionSnapshot({ batchCategory: nextCategory })
  }

  const handleBatchQueryChange = (value: string): void => {
    setBatchQuery(value)
    setHashSessionSnapshot({ batchQuery: value })
  }

  const handlePasteText = async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText()
      handlePlainTextChange(text)
    } catch {
      // Clipboard read may require permission
    }
  }

  const handleTriggerFilePicker = (): void => {
    fileInputRef.current?.click()
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0] ?? null
    if (file) {
      handleLoadedFileChange(file)
    }
    e.target.value = ''
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0] ?? null
    if (file) {
      handleLoadedFileChange(file)
    }
  }

  const handleCancelCalculation = (): void => {
    activeCancelRef.current?.()
  }

  const handleRecompute = (): void => {
    setRetryNonce((nonce) => nonce + 1)
  }

  let digestTextareaValue = ''
  let digestTextareaPlaceholder = `Example: ${activeAlgorithm.example}`
  let digestHasError = false

  if (!hasInput) {
    digestTextareaValue = ''
  } else if (!textValidation.ok) {
    digestTextareaValue = textValidation.error
    digestHasError = true
  } else if (hmacKeyError !== null) {
    digestTextareaValue = hmacKeyError
    digestHasError = true
  } else if (computeError) {
    digestTextareaValue = computeError
    digestHasError = true
  } else if (activeEntry?.skippedReason) {
    digestTextareaValue = activeEntry.skippedReason
  } else if (formattedDigest) {
    digestTextareaValue = formattedDigest
  } else if (isComputing) {
    digestTextareaPlaceholder = 'Computing digest…'
  } else if (wasCancelled) {
    digestTextareaPlaceholder = 'Calculation cancelled'
  }

  const timingLabel = !hasInput
    ? 'Idle'
    : !textValidation.ok || hmacKeyError !== null || Boolean(computeError)
      ? 'Error'
      : isComputing
        ? 'Computing…'
        : wasCancelled
          ? 'Cancelled'
          : fromCache
            ? 'Cached · 0 ms'
            : `${durationMs.toFixed(1)} ms`

  return (
    <section className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        aria-label="Choose file to hash"
        className="hidden"
        onChange={handleFileInputChange}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Hash Generator</h2>
          <p className="text-sm text-muted-foreground">{TOOL_DESCRIPTION}</p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => handleTabChange(value as HashPageMode)}
          className="w-auto"
        >
          <TabsList>
            <TabsTrigger value="single">Single Algorithm</TabsTrigger>
            <TabsTrigger value="all">
              <Layers className="h-3.5 w-3.5" />
              All 54 Algorithms
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => handleTabChange(value as HashPageMode)}
        className="space-y-4"
      >
        <TabsContent value="single" className="space-y-4">
          <Card size="sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-foreground">Choose algorithm</span>

                <Popover open={algoPickerOpen} onOpenChange={setAlgoPickerOpen}>
                  <PopoverTrigger
                    aria-label="Choose algorithm"
                    className={cn(
                      buttonVariants({ variant: 'outline' }),
                      'w-full justify-between gap-2 font-mono sm:w-80'
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="text-xs text-muted-foreground">
                        #{activeAlgorithm.order}
                      </span>
                      <span className="truncate font-sans font-medium">{activeAlgorithm.name}</span>
                    </span>
                    <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </PopoverTrigger>

                  <PopoverContent align="start" className="w-[min(480px,90vw)] p-0">
                    <div className="space-y-2 border-b p-2.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={pickerQuery}
                          onChange={(e) => setPickerQuery(e.target.value)}
                          placeholder="Search 54 algorithms by name or description…"
                          className="pl-8"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {HASH_CATEGORIES.map((category) => (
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
                        {filteredPickerAlgorithms.length === 0 ? (
                          <p className="p-4 text-center text-xs text-muted-foreground">
                            No algorithms match &ldquo;{pickerQuery}&rdquo;.
                          </p>
                        ) : (
                          filteredPickerAlgorithms.map((algorithm) => {
                            const isSelected = algorithm.id === activeAlgorithm.id
                            return (
                              <button
                                key={algorithm.id}
                                type="button"
                                onClick={() => handleSelectAlgorithm(algorithm.id)}
                                className={cn(
                                  'flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/70',
                                  isSelected && 'bg-muted'
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
                                    <span className="font-mono text-xs text-muted-foreground">
                                      #{algorithm.order}
                                    </span>
                                    <span className="truncate">{algorithm.name}</span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    <Badge variant="secondary">
                                      {getEngineLabel(algorithm.engine)}
                                    </Badge>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {algorithm.digestBits}-bit
                                    </span>
                                    {isSelected ? (
                                      <Check className="h-3.5 w-3.5 text-primary" />
                                    ) : null}
                                  </span>
                                </div>
                                <span className="line-clamp-2 text-xs text-muted-foreground">
                                  {algorithm.description}
                                </span>
                                <span className="truncate font-mono text-[11px] text-muted-foreground/80">
                                  {algorithm.example}
                                </span>
                              </button>
                            )
                          })
                        )}
                      </div>
                    </ScrollArea>
                  </PopoverContent>
                </Popover>

                <OutputFormatButtons value={outputFormat} onChange={handleOutputFormatChange} />

                {activeAlgorithm.supportsHmac ? (
                  <HmacControls
                    options={options}
                    hmacKeyError={hmacKeyError}
                    onPatchOptions={handlePatchOptions}
                  />
                ) : null}

                <AlgorithmParamControls
                  paramKind={activeAlgorithm.paramKind}
                  options={options}
                  onPatchOptions={handlePatchOptions}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleTabChange('all')}
                >
                  Hash with all algorithms
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(isDragOver && 'ring-2 ring-primary/60')}
            >
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{loadedFile ? 'File Input' : 'Text Input'}</CardTitle>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {loadedFile === null ? (
                      <>
                        <InputEncodingButtons
                          value={inputEncoding}
                          onChange={handleInputEncodingChange}
                        />
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={handleTriggerFilePicker}
                        >
                          <FolderOpen className="h-3 w-3" />
                          Load File
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={!plainText}
                          onClick={() => handleCopy(plainText, 'plain')}
                        >
                          {copiedTarget === 'plain' ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedTarget === 'plain' ? 'Copied' : 'Copy'}
                        </Button>
                        <Button type="button" size="xs" variant="ghost" onClick={handlePasteText}>
                          <ClipboardPaste className="h-3 w-3" />
                          Paste
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={!plainText}
                          onClick={() => handlePlainTextChange('')}
                        >
                          <Trash2 className="h-3 w-3" />
                          Clear
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={handleTriggerFilePicker}
                        >
                          <FolderOpen className="h-3 w-3" />
                          Replace
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          onClick={() => handleLoadedFileChange(null)}
                        >
                          <X className="h-3 w-3" />
                          Remove File
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                {loadedFile === null ? (
                  <div className="space-y-2">
                    <Textarea
                      value={plainText}
                      onChange={(e) => handlePlainTextChange(e.target.value)}
                      placeholder="Enter text to hash, or drop a file here…"
                      maxLength={MAX_TEXT_LENGTH}
                      aria-invalid={!textValidation.ok}
                      className="min-h-56 max-h-96 overflow-y-auto font-mono text-sm"
                    />
                    {!textValidation.ok ? (
                      <p className="text-xs text-destructive">{textValidation.error}</p>
                    ) : null}
                  </div>
                ) : (
                  <LoadedFilePanel
                    file={loadedFile}
                    isComputing={isComputing}
                    wasCancelled={wasCancelled}
                    progressPercent={progressPercent}
                    bytesProcessed={bytesProcessed}
                    totalBytes={totalBytes}
                    hasPreviousText={plainText.length > 0}
                    onCancel={handleCancelCalculation}
                    onRecompute={handleRecompute}
                    onRemove={() => handleLoadedFileChange(null)}
                  />
                )}
              </CardContent>

              <CardFooter className="justify-between gap-2 text-xs text-muted-foreground">
                {loadedFile === null ? (
                  <>
                    <span className="truncate font-mono">
                      {textValidation.ok
                        ? `${formatByteSize(textValidation.byteLength)} (${textValidation.byteLength.toLocaleString()} B)`
                        : 'Invalid hex input'}
                      {' · '}Example: {activeAlgorithm.example}
                    </span>
                    <span className="shrink-0 font-mono">
                      {plainText.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="truncate font-mono">
                      {formatByteSize(loadedFile.size)} ({loadedFile.size.toLocaleString()} B)
                    </span>
                    <span className="shrink-0 font-mono">{timingLabel}</span>
                  </>
                )}
              </CardFooter>
            </Card>

            <Card>
              <CardHeader className="border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>Digest Output</CardTitle>
                    <Badge variant="outline">{activeAlgorithm.digestBits}-bit</Badge>
                    <Badge variant="secondary">{getEngineLabel(activeAlgorithm.engine)}</Badge>
                    {activeEntry?.hmacApplied ? <Badge variant="default">HMAC</Badge> : null}
                    {isComputing ? <Spinner className="size-3.5 text-muted-foreground" /> : null}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={!formattedDigest}
                    onClick={() => handleCopy(formattedDigest, 'digest')}
                  >
                    {copiedTarget === 'digest' ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedTarget === 'digest' ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <Textarea
                  readOnly
                  value={digestTextareaValue}
                  placeholder={digestTextareaPlaceholder}
                  aria-label="Digest Output"
                  aria-invalid={digestHasError}
                  className={cn(
                    'min-h-36 max-h-72 overflow-y-auto font-mono text-sm break-all',
                    digestHasError && 'text-destructive',
                    activeEntry?.skippedReason && 'italic text-muted-foreground'
                  )}
                />

                {activeEntry?.encoded ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Encoded Hash (PHC / MCF)
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => handleCopy(activeEntry.encoded ?? '', 'encoded')}
                      >
                        {copiedTarget === 'encoded' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedTarget === 'encoded' ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <div className="rounded-md border bg-muted/40 px-2.5 py-2 font-mono text-xs break-all select-all">
                      {activeEntry.encoded}
                    </div>
                  </div>
                ) : null}

                {activeEntry?.note ? (
                  <p className="text-xs text-muted-foreground">{activeEntry.note}</p>
                ) : null}

                <div className="flex items-center gap-2">
                  <Input
                    value={verifyInput}
                    onChange={(e) => handleVerifyInputChange(e.target.value)}
                    placeholder="Paste expected hash to verify match…"
                    aria-label="Verify digest"
                    className="font-mono text-xs"
                  />
                  {verifyStatus === 'match' ? (
                    <Badge className="shrink-0 bg-emerald-600 text-white dark:bg-emerald-500">
                      Match
                    </Badge>
                  ) : verifyStatus === 'mismatch' ? (
                    <Badge variant="destructive" className="shrink-0">
                      Mismatch
                    </Badge>
                  ) : null}
                </div>
              </CardContent>

              <CardFooter className="justify-between gap-2 text-xs text-muted-foreground">
                <span>Active algorithm: {activeAlgorithm.name}</span>
                <span className="shrink-0 font-mono">
                  {formattedDigest.length} chars · {timingLabel}
                </span>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="all" className="space-y-4">
          <Card
            size="sm"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(isDragOver && 'ring-2 ring-primary/60')}
          >
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <OutputFormatButtons value={outputFormat} onChange={handleOutputFormatChange} />
                  {loadedFile === null ? (
                    <InputEncodingButtons
                      value={inputEncoding}
                      onChange={handleInputEncodingChange}
                      size="sm"
                    />
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleTriggerFilePicker}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Load File
                  </Button>
                  <HmacControls
                    options={options}
                    hmacKeyError={hmacKeyError}
                    onPatchOptions={handlePatchOptions}
                  />
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={batchQuery}
                    onChange={(e) => handleBatchQueryChange(e.target.value)}
                    placeholder="Filter 54 algorithms…"
                    className="pl-8"
                  />
                </div>
              </div>

              {loadedFile === null ? (
                <div className="space-y-1.5">
                  <Textarea
                    value={plainText}
                    onChange={(e) => handlePlainTextChange(e.target.value)}
                    placeholder="Enter text to hash with all 54 algorithms, or drop a file here…"
                    maxLength={MAX_TEXT_LENGTH}
                    aria-invalid={!textValidation.ok}
                    className="min-h-20 max-h-48 overflow-y-auto font-mono text-sm"
                  />
                  {!textValidation.ok ? (
                    <p className="text-xs text-destructive">{textValidation.error}</p>
                  ) : null}
                </div>
              ) : (
                <LoadedFileBanner
                  file={loadedFile}
                  isComputing={isComputing}
                  wasCancelled={wasCancelled}
                  progressPercent={progressPercent}
                  onCancel={handleCancelCalculation}
                  onRecompute={handleRecompute}
                  onReplace={handleTriggerFilePicker}
                  onRemove={() => handleLoadedFileChange(null)}
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {HASH_CATEGORIES.map((category) => (
                    <Button
                      key={category.id}
                      type="button"
                      size="xs"
                      variant={batchCategory === category.id ? 'default' : 'ghost'}
                      onClick={() => handleBatchCategoryChange(category.id)}
                    >
                      {category.label}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    Showing {filteredBatchAlgorithms.length} of {HASH_ALGORITHMS.length} algorithms
                  </span>
                  {hasInput ? <span className="font-mono">· {timingLabel}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredBatchAlgorithms.map((algorithm) => {
              const entry = activeDigests[algorithm.id]
              const formatted = entry?.hex ? formatDigestHex(entry.hex, outputFormat) : ''
              const copyKey = `batch-${algorithm.id}`

              return (
                <Card key={algorithm.id} size="sm">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs text-muted-foreground">
                            #{algorithm.order}
                          </span>
                          <CardTitle className="truncate">{algorithm.name}</CardTitle>
                          <Badge variant="outline">
                            {getHashCategoryLabel(algorithm.category)}
                          </Badge>
                          <Badge variant="secondary">{getEngineLabel(algorithm.engine)}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{algorithm.description}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={!formatted}
                          onClick={() => handleCopy(formatted, copyKey)}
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
                            handleSelectAlgorithm(algorithm.id)
                            handleTabChange('single')
                          }}
                        >
                          Use
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <ScrollArea className="max-h-28 *:data-[slot=scroll-area-viewport]:max-h-28 rounded-md border bg-muted/40">
                      <div className="px-2.5 py-2 pr-3 font-mono text-xs break-all">
                        {!hasInput ? (
                          <span className="text-muted-foreground">
                            Example: {algorithm.example}
                          </span>
                        ) : !textValidation.ok ? (
                          <span className="text-destructive">{textValidation.error}</span>
                        ) : hmacKeyError !== null && algorithm.supportsHmac ? (
                          <span className="text-destructive">{hmacKeyError}</span>
                        ) : computeError ? (
                          <span className="text-destructive">{computeError}</span>
                        ) : entry?.skippedReason ? (
                          <span className="italic text-muted-foreground">
                            {entry.skippedReason}
                          </span>
                        ) : formatted ? (
                          <span>{formatted}</span>
                        ) : isComputing ? (
                          <span className="text-muted-foreground">Computing in worker…</span>
                        ) : wasCancelled ? (
                          <span className="italic text-muted-foreground">Cancelled</span>
                        ) : (
                          <span className="text-muted-foreground">
                            Example: {algorithm.example}
                          </span>
                        )}
                      </div>
                    </ScrollArea>
                    {entry?.encoded ? (
                      <div
                        className="mt-1.5 truncate font-mono text-[11px] text-muted-foreground"
                        title={entry.encoded}
                      >
                        PHC/MCF: {entry.encoded}
                      </div>
                    ) : null}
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
