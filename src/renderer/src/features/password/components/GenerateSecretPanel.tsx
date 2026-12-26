import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  Layers,
  Maximize2,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react'
import {
  ALL_SPECIAL_CHARS,
  MAX_PASSPHRASE_WORDS,
  MAX_PRONOUNCEABLE_LENGTH,
  MAX_RANDOM_LENGTH,
  MIN_PASSPHRASE_WORDS,
  MIN_PRONOUNCEABLE_LENGTH,
  MIN_RANDOM_LENGTH,
  generatePassphrase,
  generatePronounceablePassword,
  generateRandomPassword,
  getActiveRandomClassPools
} from '../generator'
import type { ClipboardGuardState } from '../clipboard-guard'
import {
  BUILTIN_PROFILES,
  createCustomProfile,
  deleteCustomProfile,
  loadCustomProfiles,
  saveCustomProfiles
} from '../profiles'
import type {
  GeneratedSecretResult,
  GeneratorProfile,
  GeneratorSubMode,
  PassphraseGeneratorOptions,
  ProfileStorageAdapter,
  PronounceableGeneratorOptions,
  RandomCharClassKey,
  RandomGeneratorOptions
} from '../types'
import { SecretTokenSpan } from './SecretModals'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import { Checkbox } from '@renderer/shadcn/ui/checkbox'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/shadcn/ui/collapsible'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Progress } from '@renderer/shadcn/ui/progress'
import { Slider } from '@renderer/shadcn/ui/slider'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

const QUICK_LENGTH_PRESETS = [8, 14, 16, 20, 32, 64, 128, 256] as const
const BATCH_TOTAL = 500
const BATCH_CHUNK_SIZE = 25
const CLIPBOARD_TIMEOUT_OPTIONS = [
  { value: 15, label: '15s' },
  { value: 28, label: '28s' },
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 0, label: 'Off' }
] as const

const SEPARATOR_PRESETS = [
  { value: '-', label: 'Hyphen (-)' },
  { value: ' ', label: 'Space' },
  { value: '.', label: 'Period (.)' },
  { value: '_', label: 'Underscore (_)' },
  { value: 'digit', label: 'Random Digit' }
] as const

const SPECIAL_CHARS_LIST = Array.from(ALL_SPECIAL_CHARS)

const localStorageAdapter: ProfileStorageAdapter = {
  getItem: (key) => {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem: (key, value) => {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // Ignore quota / unavailable storage errors
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.floor(value)))
}

function computeSecret(
  subMode: GeneratorSubMode,
  randomOpts: RandomGeneratorOptions,
  pronounceOpts: PronounceableGeneratorOptions,
  passphraseOpts: PassphraseGeneratorOptions
): GeneratedSecretResult {
  if (subMode === 'pronounceable') {
    return generatePronounceablePassword(pronounceOpts)
  }
  if (subMode === 'diceware') {
    return generatePassphrase(passphraseOpts)
  }
  return generateRandomPassword(randomOpts)
}

interface GenerateSecretPanelProps {
  subMode: GeneratorSubMode
  onSubModeChange: (next: GeneratorSubMode) => void
  randomOptions: RandomGeneratorOptions
  onRandomOptionsChange: (next: RandomGeneratorOptions) => void
  pronounceOptions: PronounceableGeneratorOptions
  onPronounceOptionsChange: (next: PronounceableGeneratorOptions) => void
  passphraseOptions: PassphraseGeneratorOptions
  onPassphraseOptionsChange: (next: PassphraseGeneratorOptions) => void
  result: GeneratedSecretResult
  onRegenerate: () => void
  onCopySecret: (secret: string, timeoutSeconds: number) => Promise<void>
  clipboardState: ClipboardGuardState
  clipboardTimeout: number
  onClipboardTimeoutChange: (seconds: number) => void
  onAnalyzeSecret: (secret: string) => void
  onSaveSecret: (secret: string) => void
  onOpenEnlarge: () => void
  onOpenQr: () => void
  profilesVersion: number
}

export function GenerateSecretPanel({
  subMode,
  onSubModeChange,
  randomOptions,
  onRandomOptionsChange,
  pronounceOptions,
  onPronounceOptionsChange,
  passphraseOptions,
  onPassphraseOptionsChange,
  result,
  onRegenerate,
  onCopySecret,
  clipboardState,
  clipboardTimeout,
  onClipboardTimeoutChange,
  onAnalyzeSecret,
  onSaveSecret,
  onOpenEnlarge,
  onOpenQr,
  profilesVersion
}: GenerateSecretPanelProps): React.JSX.Element {
  const [localProfilesVersion, setLocalProfilesVersion] = useState(0)
  const customProfiles = useMemo(
    () => loadCustomProfiles(localStorageAdapter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profilesVersion, localProfilesVersion]
  )
  const [activeProfileId, setActiveProfileId] = useState<string>('builtin-default')
  const [addingProfile, setAddingProfile] = useState(false)
  const [newProfileName, setNewProfileName] = useState('')
  const [specialsOpen, setSpecialsOpen] = useState(false)

  // Batch (500) state
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchItems, setBatchItems] = useState<string[]>([])
  const [batchCopied, setBatchCopied] = useState(false)
  const [simpleCopied, setSimpleCopied] = useState(false)
  const batchTimerRef = useRef<number | null>(null)
  const batchCancelledRef = useRef(false)
  const simpleCopyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      batchCancelledRef.current = true
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current)
      }
      if (simpleCopyTimerRef.current !== null) {
        window.clearTimeout(simpleCopyTimerRef.current)
      }
    }
  }, [])

  const activePools = useMemo(() => getActiveRandomClassPools(randomOptions), [randomOptions])
  const enabledSpecialSet = useMemo(
    () => new Set(randomOptions.enabledSpecialChars),
    [randomOptions.enabledSpecialChars]
  )

  const enabledClassCount =
    Number(randomOptions.lowercase) +
    Number(randomOptions.uppercase) +
    Number(randomOptions.digits) +
    Number(randomOptions.symbols)

  const handleCopyClick = async (): Promise<void> => {
    await onCopySecret(result.secret, clipboardTimeout)
    if (clipboardTimeout === 0) {
      setSimpleCopied(true)
      if (simpleCopyTimerRef.current !== null) {
        window.clearTimeout(simpleCopyTimerRef.current)
      }
      simpleCopyTimerRef.current = window.setTimeout(() => {
        setSimpleCopied(false)
        simpleCopyTimerRef.current = null
      }, 1500)
    }
  }

  const handleCancelBatch = useCallback((): void => {
    batchCancelledRef.current = true
    if (batchTimerRef.current !== null) {
      window.clearTimeout(batchTimerRef.current)
      batchTimerRef.current = null
    }
    setBatchRunning(false)
  }, [])

  const handleStartBatch = (): void => {
    handleCancelBatch()
    batchCancelledRef.current = false
    setBatchOpen(true)
    setBatchRunning(true)
    setBatchCopied(false)
    setBatchItems([])

    const collected: string[] = []
    const step = (): void => {
      if (batchCancelledRef.current) return
      const remaining = BATCH_TOTAL - collected.length
      const count = Math.min(BATCH_CHUNK_SIZE, remaining)
      for (let i = 0; i < count; i += 1) {
        collected.push(
          computeSecret(subMode, randomOptions, pronounceOptions, passphraseOptions).secret
        )
      }
      setBatchItems([...collected])
      if (collected.length >= BATCH_TOTAL) {
        setBatchRunning(false)
        batchTimerRef.current = null
        return
      }
      batchTimerRef.current = window.setTimeout(step, 0)
    }
    batchTimerRef.current = window.setTimeout(step, 0)
  }

  const handleCopyBatch = async (): Promise<void> => {
    if (batchItems.length === 0) return
    try {
      await navigator.clipboard.writeText(batchItems.join('\n'))
      setBatchCopied(true)
      window.setTimeout(() => setBatchCopied(false), 1500)
    } catch {
      // Clipboard may be unavailable
    }
  }

  const handleApplyProfile = (profile: GeneratorProfile): void => {
    setActiveProfileId(profile.id)
    onSubModeChange(profile.subMode)
    if (profile.subMode === 'random' && profile.random) {
      onRandomOptionsChange({
        ...profile.random,
        enabledSpecialChars: [...profile.random.enabledSpecialChars]
      })
    } else if (profile.subMode === 'pronounceable' && profile.pronounceable) {
      onPronounceOptionsChange({ ...profile.pronounceable })
    } else if (profile.subMode === 'diceware' && profile.passphrase) {
      onPassphraseOptionsChange({ ...profile.passphrase })
    }
  }

  const handleSaveNewProfile = (event: React.FormEvent): void => {
    event.preventDefault()
    const trimmed = newProfileName.trim()
    if (!trimmed) return
    const profile = createCustomProfile(trimmed, {
      subMode,
      random: randomOptions,
      pronounceable: pronounceOptions,
      passphrase: passphraseOptions
    })
    const next = [...customProfiles, profile]
    saveCustomProfiles(localStorageAdapter, next)
    setLocalProfilesVersion((v) => v + 1)
    setActiveProfileId(profile.id)
    setNewProfileName('')
    setAddingProfile(false)
  }

  const handleDeleteProfile = (id: string): void => {
    deleteCustomProfile(localStorageAdapter, id)
    setLocalProfilesVersion((v) => v + 1)
    if (activeProfileId === id) {
      setActiveProfileId('builtin-default')
    }
  }

  const toggleClass = (key: RandomCharClassKey, checked: boolean): void => {
    if (!checked && enabledClassCount <= 1) {
      return
    }
    setActiveProfileId('')
    onRandomOptionsChange({ ...randomOptions, [key]: checked })
  }

  const toggleSpecialChar = (char: string): void => {
    const exists = enabledSpecialSet.has(char)
    if (exists && randomOptions.enabledSpecialChars.length <= 1) {
      return
    }
    const nextChars = exists
      ? randomOptions.enabledSpecialChars.filter((item) => item !== char)
      : [...randomOptions.enabledSpecialChars, char]
    setActiveProfileId('')
    onRandomOptionsChange({ ...randomOptions, enabledSpecialChars: nextChars })
  }

  const batchProgressPct = Math.round((batchItems.length / BATCH_TOTAL) * 100)
  const allProfiles = [...BUILTIN_PROFILES, ...customProfiles]
  const isPresetSeparator = ['-', ' ', '.', '_', 'digit'].includes(passphraseOptions.separator)

  return (
    <div className="space-y-4">
      {/* Primary Output Card */}
      <Card className="relative overflow-hidden">
        {batchRunning && (
          <div
            className="absolute inset-x-0 top-0 h-0.5 bg-muted"
            role="progressbar"
            aria-label="Batch generation progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={batchProgressPct}
          >
            <div
              className="h-full bg-primary transition-[width] duration-150 ease-out dark:bg-sidebar-primary"
              style={{ width: `${batchProgressPct}%` }}
            />
          </div>
        )}

        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                Generated Secret
              </span>
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-foreground" aria-hidden="true" />
                  Letters
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full bg-primary dark:bg-sidebar-primary"
                    aria-hidden="true"
                  />
                  Digits
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-destructive" aria-hidden="true" />
                  Symbols
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {clipboardState.active && (
                <Badge
                  variant="outline"
                  role="status"
                  aria-live="polite"
                  className="border-primary bg-primary/10 text-primary tabular-nums dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Copied · Auto-clears in {clipboardState.remainingSeconds}s</span>
                </Badge>
              )}
              {!clipboardState.active && clipboardState.lastCleared && (
                <Badge variant="secondary" role="status">
                  Clipboard cleared
                </Badge>
              )}

              <NativeSelect
                aria-label="Clipboard auto-clear timeout"
                size="sm"
                value={String(clipboardTimeout)}
                onChange={(e) => onClipboardTimeoutChange(Number(e.target.value))}
                className="w-20 font-mono text-xs"
              >
                {CLIPBOARD_TIMEOUT_OPTIONS.map((opt) => (
                  <NativeSelectOption key={opt.value} value={String(opt.value)}>
                    {opt.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>

              <Button type="button" size="sm" onClick={() => void handleCopyClick()}>
                {clipboardState.active || simpleCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onSaveSecret(result.secret)}
              >
                <BookmarkPlus
                  className="h-3.5 w-3.5 text-primary dark:text-sidebar-primary"
                  aria-hidden="true"
                />
                <span>Save</span>
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onOpenEnlarge}>
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enlarge</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Show QR Code"
                title="Show QR Code"
                onClick={onOpenQr}
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Regenerate secret"
                title="Regenerate secret"
                onClick={onRegenerate}
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', batchRunning && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleStartBatch}>
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Batch (500)</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onAnalyzeSecret(result.secret)}
              >
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Analyze</span>
              </Button>
            </div>
          </div>

          {/* Monospace Secret Well */}
          <div className="relative overflow-hidden rounded-lg border border-border bg-muted/40 p-4">
            {batchRunning && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 animate-pulse bg-muted/70"
              />
            )}
            <div
              className="font-mono text-xl leading-relaxed tracking-wide break-all select-all"
              aria-live="polite"
              data-testid="generated-secret-output"
            >
              <SecretTokenSpan text={result.secret} />
            </div>
          </div>

          {/* Entropy & Pool Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-primary bg-primary/10 font-mono text-primary tabular-nums dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary"
              >
                {result.entropyBits.toFixed(1)} bits of true entropy
              </Badge>
              <Badge variant="secondary" className="font-mono tabular-nums">
                Time to guess: {result.timeToGuessLabel} @ 100B/s
              </Badge>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Pool: {result.poolDescription}
              </span>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              window.crypto.getRandomValues()
            </span>
          </div>

          {/* Collapsible Batch (500) Results Panel */}
          <Collapsible open={batchOpen} onOpenChange={setBatchOpen}>
            {batchOpen && (
              <CollapsibleContent className="space-y-3 rounded-lg border border-border bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground tabular-nums">
                    {batchRunning
                      ? `Generating ${batchItems.length} / ${BATCH_TOTAL} secrets…`
                      : `Generated ${batchItems.length} / ${BATCH_TOTAL} secrets`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {batchRunning ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        onClick={handleCancelBatch}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => void handleCopyBatch()}
                          disabled={batchItems.length === 0}
                        >
                          {batchCopied ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {batchCopied ? 'Copied All' : `Copy All (${batchItems.length})`}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setBatchOpen(false)
                            setBatchItems([])
                          }}
                        >
                          Dismiss
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <Progress value={batchProgressPct} aria-label="Batch secrets progress" />
                {batchItems.length > 0 && (
                  <pre className="max-h-24 overflow-hidden rounded-md border border-border bg-muted/40 p-2 font-mono text-xs text-muted-foreground">
                    {batchItems.slice(0, 4).join('\n')}
                  </pre>
                )}
              </CollapsibleContent>
            )}
          </Collapsible>
        </CardContent>
      </Card>

      {/* Generator Profiles Strip */}
      <Card size="sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              Profiles
            </span>
            {allProfiles.map((profile) => {
              const isActive = activeProfileId === profile.id
              return (
                <div key={profile.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => handleApplyProfile(profile)}
                    className={cn(
                      'inline-flex h-6 items-center gap-1 border px-2.5 text-xs font-medium transition-colors',
                      profile.builtin ? 'rounded-full' : 'rounded-l-full border-r-0',
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-muted'
                    )}
                  >
                    {profile.name}
                  </button>
                  {!profile.builtin && (
                    <button
                      type="button"
                      aria-label={`Delete profile ${profile.name}`}
                      onClick={() => handleDeleteProfile(profile.id)}
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-r-full border transition-colors',
                        isActive
                          ? 'border-primary bg-primary/90 text-primary-foreground hover:bg-primary'
                          : 'border-border bg-background text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                      )}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          {addingProfile ? (
            <form onSubmit={handleSaveNewProfile} className="flex items-center gap-1.5">
              <Input
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                placeholder="Profile name..."
                aria-label="New profile name"
                className="h-7 w-36 text-xs"
                autoFocus
              />
              <Button type="submit" size="xs" disabled={!newProfileName.trim()}>
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Cancel saving profile"
                onClick={() => {
                  setAddingProfile(false)
                  setNewProfileName('')
                }}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </Button>
            </form>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setAddingProfile(true)}
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Save Profile</span>
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Generator Configuration Card */}
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h3 className="text-base font-medium text-foreground">Generator Configuration</h3>
              <p className="text-xs text-muted-foreground">
                Random characters (4–256), pronounceable syllables, or English EFF Diceware
                passphrases.
              </p>
            </div>
            <Tabs
              value={subMode}
              onValueChange={(next) => {
                if (next === 'random' || next === 'pronounceable' || next === 'diceware') {
                  setActiveProfileId('')
                  onSubModeChange(next)
                }
              }}
            >
              <TabsList aria-label="Generator sub-mode">
                <TabsTrigger value="random">Random Characters</TabsTrigger>
                <TabsTrigger value="pronounceable">Pronounceable</TabsTrigger>
                <TabsTrigger value="diceware">Passphrase</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {subMode === 'random' && (
            <div className="space-y-4">
              {/* Length Slider + Stepper + Quick Presets */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="random-length-input" className="text-sm font-medium">
                    Password Length ({MIN_RANDOM_LENGTH}–{MAX_RANDOM_LENGTH})
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Decrease length"
                      onClick={() => {
                        setActiveProfileId('')
                        onRandomOptionsChange({
                          ...randomOptions,
                          length: clamp(
                            randomOptions.length - 1,
                            MIN_RANDOM_LENGTH,
                            MAX_RANDOM_LENGTH
                          )
                        })
                      }}
                    >
                      -
                    </Button>
                    <Input
                      id="random-length-input"
                      type="number"
                      min={MIN_RANDOM_LENGTH}
                      max={MAX_RANDOM_LENGTH}
                      value={randomOptions.length}
                      aria-label="Password length numeric value"
                      onChange={(e) => {
                        const parsed = Number(e.target.value)
                        if (Number.isFinite(parsed)) {
                          setActiveProfileId('')
                          onRandomOptionsChange({
                            ...randomOptions,
                            length: clamp(parsed, MIN_RANDOM_LENGTH, MAX_RANDOM_LENGTH)
                          })
                        }
                      }}
                      className="w-16 text-center font-mono text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Increase length"
                      onClick={() => {
                        setActiveProfileId('')
                        onRandomOptionsChange({
                          ...randomOptions,
                          length: clamp(
                            randomOptions.length + 1,
                            MIN_RANDOM_LENGTH,
                            MAX_RANDOM_LENGTH
                          )
                        })
                      }}
                    >
                      +
                    </Button>
                  </div>
                </div>
                <Slider
                  min={MIN_RANDOM_LENGTH}
                  max={MAX_RANDOM_LENGTH}
                  value={[randomOptions.length]}
                  aria-label="Password length slider"
                  onValueChange={(value) => {
                    const next = Array.isArray(value) ? value[0] : value
                    if (typeof next === 'number') {
                      setActiveProfileId('')
                      onRandomOptionsChange({ ...randomOptions, length: next })
                    }
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Quick lengths:</span>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_LENGTH_PRESETS.map((len) => {
                      const active = randomOptions.length === len
                      return (
                        <Button
                          key={len}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setActiveProfileId('')
                            onRandomOptionsChange({ ...randomOptions, length: len })
                          }}
                          className={cn(
                            'font-mono tabular-nums',
                            active &&
                              'border-primary bg-primary/10 text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                          )}
                        >
                          {len}
                        </Button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* 2x2 Character Classes Grid */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-foreground">
                  Character Classes &amp; Minimum Counts
                </span>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {(
                    [
                      {
                        key: 'lowercase',
                        minKey: 'minLowercase',
                        label: 'Lowercase',
                        sub: `a–z (${activePools.pools.lowercase.length} chars)`,
                        subClass: 'text-muted-foreground'
                      },
                      {
                        key: 'uppercase',
                        minKey: 'minUppercase',
                        label: 'Uppercase',
                        sub: `A–Z (${activePools.pools.uppercase.length} chars)`,
                        subClass: 'text-muted-foreground'
                      },
                      {
                        key: 'digits',
                        minKey: 'minDigits',
                        label: 'Digits',
                        sub: `0–9 (${activePools.pools.digits.length} chars)`,
                        subClass: 'text-primary dark:text-sidebar-primary'
                      },
                      {
                        key: 'symbols',
                        minKey: 'minSymbols',
                        label: 'Special Characters',
                        sub: `${randomOptions.enabledSpecialChars.length} / ${SPECIAL_CHARS_LIST.length} enabled`,
                        subClass: 'text-destructive'
                      }
                    ] as const
                  ).map((item) => {
                    const checked = randomOptions[item.key]
                    const isLastActive = checked && enabledClassCount <= 1
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2"
                      >
                        <label className="flex flex-1 cursor-pointer items-center gap-2.5">
                          <Checkbox
                            checked={checked}
                            disabled={isLastActive}
                            aria-label={item.label}
                            onCheckedChange={(next) => toggleClass(item.key, Boolean(next))}
                          />
                          <div>
                            <span className="block text-sm font-medium text-foreground">
                              {item.label}
                            </span>
                            <span className={cn('block font-mono text-xs', item.subClass)}>
                              {item.sub}
                            </span>
                          </div>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">Min</span>
                          <Input
                            type="number"
                            min={0}
                            max={16}
                            value={randomOptions[item.minKey]}
                            aria-label={`Minimum ${item.label.toLowerCase()} count`}
                            disabled={!checked || !randomOptions.enforceAllSelected}
                            onChange={(e) => {
                              const parsed = clamp(Number(e.target.value), 0, 16)
                              setActiveProfileId('')
                              onRandomOptionsChange({ ...randomOptions, [item.minKey]: parsed })
                            }}
                            className="h-7 w-12 text-center font-mono text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Collapsible 32 Individual Special Characters */}
              <Collapsible
                open={specialsOpen}
                onOpenChange={setSpecialsOpen}
                className="rounded-lg border border-border bg-muted/30 px-3 py-2"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-foreground">
                  <span>
                    Individual Special Characters (Click to allow or forbid specific symbols)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-muted-foreground">
                    <span>
                      {randomOptions.enabledSpecialChars.length} / {SPECIAL_CHARS_LIST.length}{' '}
                      enabled
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform',
                        specialsOpen && 'rotate-180'
                      )}
                      aria-hidden="true"
                    />
                  </span>
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-wrap gap-1.5 pt-2.5">
                  {SPECIAL_CHARS_LIST.map((char) => {
                    const enabled = enabledSpecialSet.has(char)
                    return (
                      <button
                        key={char}
                        type="button"
                        aria-pressed={enabled}
                        aria-label={`Special character ${char}`}
                        onClick={() => toggleSpecialChar(char)}
                        className={cn(
                          'inline-flex h-7 w-7 items-center justify-center rounded-md border font-mono text-xs transition-colors',
                          enabled
                            ? 'border-primary bg-primary/10 text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                            : 'border-border bg-background text-muted-foreground line-through opacity-60 hover:opacity-100'
                        )}
                      >
                        {char}
                      </button>
                    )
                  })}
                </CollapsibleContent>
              </Collapsible>

              {/* Secondary Toggles */}
              <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 md:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Unambiguous characters only
                    </span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      Omit 0, O, 1, l, i, 8, B, o
                    </span>
                  </div>
                  <Checkbox
                    checked={randomOptions.excludeAmbiguous}
                    aria-label="Unambiguous characters only"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onRandomOptionsChange({
                        ...randomOptions,
                        excludeAmbiguous: Boolean(checked)
                      })
                    }}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Enforce every selected set
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Guarantee minimum count per active class
                    </span>
                  </div>
                  <Checkbox
                    checked={randomOptions.enforceAllSelected}
                    aria-label="Enforce every selected set"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onRandomOptionsChange({
                        ...randomOptions,
                        enforceAllSelected: Boolean(checked)
                      })
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {subMode === 'pronounceable' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="pronounce-len-input" className="text-sm font-medium">
                      Pronounceable Length
                    </Label>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {pronounceOptions.length} chars · Syllables
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Decrease pronounceable length"
                      onClick={() => {
                        setActiveProfileId('')
                        onPronounceOptionsChange({
                          ...pronounceOptions,
                          length: clamp(
                            pronounceOptions.length - 1,
                            MIN_PRONOUNCEABLE_LENGTH,
                            MAX_PRONOUNCEABLE_LENGTH
                          )
                        })
                      }}
                    >
                      -
                    </Button>
                    <Input
                      id="pronounce-len-input"
                      type="number"
                      min={MIN_PRONOUNCEABLE_LENGTH}
                      max={MAX_PRONOUNCEABLE_LENGTH}
                      value={pronounceOptions.length}
                      aria-label="Pronounceable length value"
                      onChange={(e) => {
                        setActiveProfileId('')
                        onPronounceOptionsChange({
                          ...pronounceOptions,
                          length: clamp(
                            Number(e.target.value),
                            MIN_PRONOUNCEABLE_LENGTH,
                            MAX_PRONOUNCEABLE_LENGTH
                          )
                        })
                      }}
                      className="w-16 text-center font-mono text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Increase pronounceable length"
                      onClick={() => {
                        setActiveProfileId('')
                        onPronounceOptionsChange({
                          ...pronounceOptions,
                          length: clamp(
                            pronounceOptions.length + 1,
                            MIN_PRONOUNCEABLE_LENGTH,
                            MAX_PRONOUNCEABLE_LENGTH
                          )
                        })
                      }}
                    >
                      +
                    </Button>
                  </div>
                </div>
                <Slider
                  min={MIN_PRONOUNCEABLE_LENGTH}
                  max={MAX_PRONOUNCEABLE_LENGTH}
                  value={[pronounceOptions.length]}
                  aria-label="Pronounceable length slider"
                  onValueChange={(value) => {
                    const next = Array.isArray(value) ? value[0] : value
                    if (typeof next === 'number') {
                      setActiveProfileId('')
                      onPronounceOptionsChange({ ...pronounceOptions, length: next })
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 md:grid-cols-3">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">Mixed Case</span>
                    <span className="block text-xs text-muted-foreground">
                      Capitalize random syllables
                    </span>
                  </div>
                  <Checkbox
                    checked={pronounceOptions.mixedCase}
                    aria-label="Mixed Case"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onPronounceOptionsChange({
                        ...pronounceOptions,
                        mixedCase: Boolean(checked)
                      })
                    }}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Include Digits
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Append 2-digit suffix
                    </span>
                  </div>
                  <Checkbox
                    checked={pronounceOptions.includeDigits}
                    aria-label="Include Digits"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onPronounceOptionsChange({
                        ...pronounceOptions,
                        includeDigits: Boolean(checked)
                      })
                    }}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Leading Symbol
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Prefix e.g. #eRavuKoti58
                    </span>
                  </div>
                  <Checkbox
                    checked={pronounceOptions.leadingSymbol}
                    aria-label="Leading Symbol"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onPronounceOptionsChange({
                        ...pronounceOptions,
                        leadingSymbol: Boolean(checked)
                      })
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {subMode === 'diceware' && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="diceware-words-input" className="text-sm font-medium">
                      Number of words
                    </Label>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {passphraseOptions.wordCount} words · ~
                      {(passphraseOptions.wordCount * Math.log2(7776)).toFixed(1)} bits
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      EFF English (7,776 words)
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Decrease word count"
                      onClick={() => {
                        setActiveProfileId('')
                        onPassphraseOptionsChange({
                          ...passphraseOptions,
                          wordCount: clamp(
                            passphraseOptions.wordCount - 1,
                            MIN_PASSPHRASE_WORDS,
                            MAX_PASSPHRASE_WORDS
                          )
                        })
                      }}
                    >
                      -
                    </Button>
                    <Input
                      id="diceware-words-input"
                      type="number"
                      min={MIN_PASSPHRASE_WORDS}
                      max={MAX_PASSPHRASE_WORDS}
                      value={passphraseOptions.wordCount}
                      aria-label="Number of words numeric value"
                      onChange={(e) => {
                        setActiveProfileId('')
                        onPassphraseOptionsChange({
                          ...passphraseOptions,
                          wordCount: clamp(
                            Number(e.target.value),
                            MIN_PASSPHRASE_WORDS,
                            MAX_PASSPHRASE_WORDS
                          )
                        })
                      }}
                      className="w-16 text-center font-mono text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Increase word count"
                      onClick={() => {
                        setActiveProfileId('')
                        onPassphraseOptionsChange({
                          ...passphraseOptions,
                          wordCount: clamp(
                            passphraseOptions.wordCount + 1,
                            MIN_PASSPHRASE_WORDS,
                            MAX_PASSPHRASE_WORDS
                          )
                        })
                      }}
                    >
                      +
                    </Button>
                  </div>
                </div>
                <Slider
                  min={MIN_PASSPHRASE_WORDS}
                  max={MAX_PASSPHRASE_WORDS}
                  value={[passphraseOptions.wordCount]}
                  aria-label="Passphrase word count slider"
                  onValueChange={(value) => {
                    const next = Array.isArray(value) ? value[0] : value
                    if (typeof next === 'number') {
                      setActiveProfileId('')
                      onPassphraseOptionsChange({ ...passphraseOptions, wordCount: next })
                    }
                  }}
                />
                <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                  <span>3</span>
                  <span>6</span>
                  <span>10</span>
                  <span>15</span>
                  <span>20</span>
                </div>
              </div>

              {/* Word Separator Presets + Custom 1-Char Input */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">Word separator</span>
                  <div className="flex items-center gap-1.5">
                    <Label htmlFor="custom-sep-input" className="text-xs text-muted-foreground">
                      Custom:
                    </Label>
                    <Input
                      id="custom-sep-input"
                      type="text"
                      maxLength={1}
                      value={
                        passphraseOptions.separator === 'digit' ? '' : passphraseOptions.separator
                      }
                      placeholder={passphraseOptions.separator === 'digit' ? '#' : ''}
                      aria-label="Custom word separator character"
                      onChange={(e) => {
                        const val = e.target.value
                        if (val.length > 0) {
                          setActiveProfileId('')
                          onPassphraseOptionsChange({ ...passphraseOptions, separator: val[0] })
                        }
                      }}
                      className="h-7 w-12 text-center font-mono text-xs"
                    />
                  </div>
                </div>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Word separator presets"
                >
                  {SEPARATOR_PRESETS.map((preset) => {
                    const active = passphraseOptions.separator === preset.value
                    return (
                      <Button
                        key={preset.value}
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => {
                          setActiveProfileId('')
                          onPassphraseOptionsChange({
                            ...passphraseOptions,
                            separator: preset.value
                          })
                        }}
                        className={cn(
                          'rounded-full',
                          active &&
                            'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                        )}
                      >
                        {preset.label}
                      </Button>
                    )
                  })}
                  {!isPresetSeparator && (
                    <Badge
                      variant="outline"
                      className="border-primary bg-primary/10 font-mono text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary"
                    >
                      Custom: {passphraseOptions.separator}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Passphrase Toggles */}
              <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 md:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">Capitalize</span>
                    <span className="block text-xs text-muted-foreground">
                      Title-case each wordlist word
                    </span>
                  </div>
                  <Checkbox
                    checked={passphraseOptions.capitalize}
                    aria-label="Capitalize"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onPassphraseOptionsChange({
                        ...passphraseOptions,
                        capitalize: Boolean(checked)
                      })
                    }}
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Include number
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Append a random 0–9 digit to one word
                    </span>
                  </div>
                  <Checkbox
                    checked={passphraseOptions.includeNumber}
                    aria-label="Include number"
                    onCheckedChange={(checked) => {
                      setActiveProfileId('')
                      onPassphraseOptionsChange({
                        ...passphraseOptions,
                        includeNumber: Boolean(checked)
                      })
                    }}
                  />
                </label>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
