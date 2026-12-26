import { useCallback, useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Activity, BookOpen, KeyRound, Lock, ShieldCheck, Sparkles } from 'lucide-react'
import { PASSWORD_CHANNELS, type VaultEntry, type VaultStatus } from '@shared/ipc'
import { AnalyzeStrengthPanel } from '@renderer/features/password/components/AnalyzeStrengthPanel'
import { GenerateSecretPanel } from '@renderer/features/password/components/GenerateSecretPanel'
import { PasswordVaultPanel } from '@renderer/features/password/components/PasswordVaultPanel'
import {
  EnlargeSecretDialog,
  QrCodeDialog,
  SaveEntryDialog,
  VaultBackupDialog
} from '@renderer/features/password/components/SecretModals'
import {
  ClipboardGuard,
  DEFAULT_CLIPBOARD_TIMEOUT_SECONDS,
  type ClipboardGuardState
} from '@renderer/features/password/clipboard-guard'
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PRONOUNCEABLE_OPTIONS,
  DEFAULT_RANDOM_OPTIONS,
  generatePassphrase,
  generatePronounceablePassword,
  generateRandomPassword
} from '@renderer/features/password/generator'
import { PROFILE_STORAGE_KEY } from '@renderer/features/password/profiles'
import type {
  GeneratedSecretResult,
  GeneratorSubMode,
  PassphraseGeneratorOptions,
  PasswordPrimaryMode,
  PronounceableGeneratorOptions,
  RandomGeneratorOptions
} from '@renderer/features/password/types'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Tabs, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'

const TOOL_DESCRIPTION =
  'Generate CSPRNG passwords, Diceware passphrases, and analyze password strength.'

interface PasswordSearchParams {
  mode?: PasswordPrimaryMode
}

function parsePrimaryMode(raw: unknown): PasswordPrimaryMode | undefined {
  if (raw === 'generate' || raw === 'passphrase' || raw === 'analyze' || raw === 'vault') {
    return raw
  }
  return undefined
}

function generateForMode(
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

export const Route = createFileRoute('/tools/password-generator')({
  staticData: {
    nav: {
      label: 'Password Generator',
      icon: ShieldCheck,
      category: 'security',
      order: 5,
      description: TOOL_DESCRIPTION
    }
  },
  validateSearch: (search: Record<string, unknown>): PasswordSearchParams => ({
    mode: parsePrimaryMode(search.mode)
  }),
  component: PasswordGeneratorRoute
})

function PasswordGeneratorRoute(): React.JSX.Element {
  const { mode: initialMode } = Route.useSearch()

  const [primaryMode, setPrimaryMode] = useState<PasswordPrimaryMode>(initialMode ?? 'generate')
  const [subMode, setSubMode] = useState<GeneratorSubMode>(
    initialMode === 'passphrase' ? 'diceware' : 'random'
  )
  const [randomOptions, setRandomOptions] = useState<RandomGeneratorOptions>(() => ({
    ...DEFAULT_RANDOM_OPTIONS,
    enabledSpecialChars: [...DEFAULT_RANDOM_OPTIONS.enabledSpecialChars]
  }))
  const [pronounceOptions, setPronounceOptions] = useState<PronounceableGeneratorOptions>(() => ({
    ...DEFAULT_PRONOUNCEABLE_OPTIONS
  }))
  const [passphraseOptions, setPassphraseOptions] = useState<PassphraseGeneratorOptions>(() => ({
    ...DEFAULT_PASSPHRASE_OPTIONS
  }))
  const [secretResult, setSecretResult] = useState<GeneratedSecretResult>(() =>
    generateForMode(
      initialMode === 'passphrase' ? 'diceware' : 'random',
      DEFAULT_RANDOM_OPTIONS,
      DEFAULT_PRONOUNCEABLE_OPTIONS,
      DEFAULT_PASSPHRASE_OPTIONS
    )
  )

  const [candidatePassword, setCandidatePassword] = useState('')
  const [clipboardTimeout, setClipboardTimeout] = useState(DEFAULT_CLIPBOARD_TIMEOUT_SECONDS)
  const [clipboardState, setClipboardState] = useState<ClipboardGuardState>({
    active: false,
    remainingSeconds: 0,
    timeoutSeconds: DEFAULT_CLIPBOARD_TIMEOUT_SECONDS,
    lastCleared: false
  })

  // Vault state
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null)
  const [vaultEntries, setVaultEntries] = useState<VaultEntry[]>([])
  const [vaultLoading, setVaultLoading] = useState(true)
  const [profilesVersion, setProfilesVersion] = useState(0)

  // Modal state
  const [enlargeOpen, setEnlargeOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [savePrefillSecret, setSavePrefillSecret] = useState('')
  const [editingEntry, setEditingEntry] = useState<VaultEntry | null>(null)
  const [backupOpen, setBackupOpen] = useState(false)
  const [saveModalKey, setSaveModalKey] = useState(0)
  const [backupKey, setBackupKey] = useState(0)
  const [enlargeCopied, setEnlargeCopied] = useState(false)

  const clipboardGuardRef = useRef<ClipboardGuard | null>(null)

  useEffect(() => {
    const guard = new ClipboardGuard(
      {
        writeText: async (text) => {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text)
          }
        },
        readText: async () => {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
            return navigator.clipboard.readText()
          }
          return ''
        }
      },
      undefined,
      {
        defaultTimeoutSeconds: DEFAULT_CLIPBOARD_TIMEOUT_SECONDS,
        onStateChange: (next) => setClipboardState(next)
      }
    )
    clipboardGuardRef.current = guard
    return () => {
      guard.dispose()
      clipboardGuardRef.current = null
    }
  }, [])

  const refreshVaultStatus = useCallback(async (): Promise<void> => {
    try {
      const nextStatus = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS)
      setVaultStatus(nextStatus)
      if (nextStatus.unlocked) {
        const listRes = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST)
        if (listRes.ok) {
          setVaultEntries(listRes.entries)
        }
      } else {
        setVaultEntries([])
      }
    } catch {
      // IPC may be unavailable in isolated component tests without mocks
      setVaultStatus({
        initialized: false,
        unlocked: false,
        authMode: null,
        safeStorageAvailable: false,
        entryCount: 0,
        autoLockMs: 5 * 60_000
      })
    } finally {
      setVaultLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    window.api
      .invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS)
      .then(async (nextStatus) => {
        if (cancelled) return
        setVaultStatus(nextStatus)
        if (nextStatus.unlocked) {
          const listRes = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST)
          if (!cancelled && listRes.ok) {
            setVaultEntries(listRes.entries)
          }
        } else {
          setVaultEntries([])
        }
      })
      .catch(() => {
        if (cancelled) return
        setVaultStatus({
          initialized: false,
          unlocked: false,
          authMode: null,
          safeStorageAvailable: false,
          entryCount: 0,
          autoLockMs: 5 * 60_000
        })
      })
      .finally(() => {
        if (!cancelled) {
          setVaultLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const regenerateWith = useCallback(
    (
      nextSubMode: GeneratorSubMode,
      nextRandom: RandomGeneratorOptions,
      nextPronounce: PronounceableGeneratorOptions,
      nextPassphrase: PassphraseGeneratorOptions
    ): void => {
      setSecretResult(generateForMode(nextSubMode, nextRandom, nextPronounce, nextPassphrase))
    },
    []
  )

  const handlePrimaryModeChange = (nextValue: string): void => {
    const parsed = parsePrimaryMode(nextValue)
    if (!parsed) return
    setPrimaryMode(parsed)
    if (parsed === 'passphrase' && subMode !== 'diceware') {
      setSubMode('diceware')
      regenerateWith('diceware', randomOptions, pronounceOptions, passphraseOptions)
    } else if (parsed === 'generate' && subMode === 'diceware') {
      setSubMode('random')
      regenerateWith('random', randomOptions, pronounceOptions, passphraseOptions)
    } else if (parsed === 'vault') {
      void refreshVaultStatus()
    }
  }

  const handleSubModeChange = (nextSubMode: GeneratorSubMode): void => {
    setSubMode(nextSubMode)
    setPrimaryMode(nextSubMode === 'diceware' ? 'passphrase' : 'generate')
    regenerateWith(nextSubMode, randomOptions, pronounceOptions, passphraseOptions)
  }

  const handleRandomOptionsChange = (next: RandomGeneratorOptions): void => {
    setRandomOptions(next)
    regenerateWith('random', next, pronounceOptions, passphraseOptions)
  }

  const handlePronounceOptionsChange = (next: PronounceableGeneratorOptions): void => {
    setPronounceOptions(next)
    regenerateWith('pronounceable', randomOptions, next, passphraseOptions)
  }

  const handlePassphraseOptionsChange = (next: PassphraseGeneratorOptions): void => {
    setPassphraseOptions(next)
    regenerateWith('diceware', randomOptions, pronounceOptions, next)
  }

  const handleCopySecret = useCallback(
    async (secret: string, timeoutSeconds: number): Promise<void> => {
      const guard = clipboardGuardRef.current
      if (!guard) return
      try {
        await guard.copy(secret, timeoutSeconds)
      } catch {
        // Clipboard may be unavailable in headless environments
      }
    },
    []
  )

  const handleAnalyzeSecret = (secret: string): void => {
    setCandidatePassword(secret)
    setPrimaryMode('analyze')
  }

  const handleOpenSaveSecret = (secret: string): void => {
    setEditingEntry(null)
    setSavePrefillSecret(secret)
    setSaveModalKey((k) => k + 1)
    setSaveModalOpen(true)
  }

  const handleOpenAddEntry = (): void => {
    setEditingEntry(null)
    setSavePrefillSecret('')
    setSaveModalKey((k) => k + 1)
    setSaveModalOpen(true)
  }

  const handleOpenEditEntry = (entry: VaultEntry): void => {
    setEditingEntry(entry)
    setSavePrefillSecret('')
    setSaveModalKey((k) => k + 1)
    setSaveModalOpen(true)
  }

  const handleVaultEntriesSaved = (entries: VaultEntry[]): void => {
    setVaultEntries(entries)
    setVaultStatus((prev) => (prev ? { ...prev, entryCount: entries.length } : prev))
  }

  const handleBackupImported = (entries: VaultEntry[], profilesJson?: string): void => {
    handleVaultEntriesSaved(entries)
    if (profilesJson) {
      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, profilesJson)
        setProfilesVersion((v) => v + 1)
      } catch {
        // Ignore storage errors
      }
    }
  }

  const isGeneratorView = primaryMode === 'generate' || primaryMode === 'passphrase'

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight">
              Password Generator &amp; Strength Analyzer
            </h2>
            <Badge variant="secondary" className="gap-1">
              <Lock className="h-3 w-3 text-primary dark:text-sidebar-primary" aria-hidden="true" />
              <span>Offline-First · Local Evaluation</span>
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Generate high-entropy CSPRNG secrets and Diceware passphrases, or evaluate candidate
            passwords against crack-time threat models.
          </p>
        </div>

        <Tabs value={primaryMode} onValueChange={handlePrimaryModeChange} className="shrink-0">
          <TabsList aria-label="Password tool primary modes">
            <TabsTrigger value="generate">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Generate Password</span>
            </TabsTrigger>
            <TabsTrigger value="passphrase">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Generate Passphrase</span>
            </TabsTrigger>
            <TabsTrigger value="analyze">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analyze Strength</span>
            </TabsTrigger>
            <TabsTrigger value="vault">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Password List</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      {isGeneratorView && (
        <GenerateSecretPanel
          subMode={subMode}
          onSubModeChange={handleSubModeChange}
          randomOptions={randomOptions}
          onRandomOptionsChange={handleRandomOptionsChange}
          pronounceOptions={pronounceOptions}
          onPronounceOptionsChange={handlePronounceOptionsChange}
          passphraseOptions={passphraseOptions}
          onPassphraseOptionsChange={handlePassphraseOptionsChange}
          result={secretResult}
          onRegenerate={() =>
            regenerateWith(subMode, randomOptions, pronounceOptions, passphraseOptions)
          }
          onCopySecret={handleCopySecret}
          clipboardState={clipboardState}
          clipboardTimeout={clipboardTimeout}
          onClipboardTimeoutChange={setClipboardTimeout}
          onAnalyzeSecret={handleAnalyzeSecret}
          onSaveSecret={handleOpenSaveSecret}
          onOpenEnlarge={() => setEnlargeOpen(true)}
          onOpenQr={() => setQrOpen(true)}
          profilesVersion={profilesVersion}
        />
      )}

      {primaryMode === 'analyze' && (
        <AnalyzeStrengthPanel
          candidate={candidatePassword}
          onCandidateChange={setCandidatePassword}
        />
      )}

      {primaryMode === 'vault' && (
        <PasswordVaultPanel
          status={vaultStatus}
          entries={vaultEntries}
          loading={vaultLoading}
          clipboardState={clipboardState}
          clipboardTimeout={clipboardTimeout}
          onStatusChange={setVaultStatus}
          onEntriesChange={handleVaultEntriesSaved}
          onCopySecret={handleCopySecret}
          onOpenAddEntry={handleOpenAddEntry}
          onOpenEditEntry={handleOpenEditEntry}
          onOpenBackup={() => {
            setBackupKey((k) => k + 1)
            setBackupOpen(true)
          }}
        />
      )}

      <EnlargeSecretDialog
        open={enlargeOpen}
        onOpenChange={setEnlargeOpen}
        secret={secretResult.secret}
        copied={enlargeCopied}
        onCopy={() => {
          void handleCopySecret(secretResult.secret, clipboardTimeout)
          setEnlargeCopied(true)
          window.setTimeout(() => setEnlargeCopied(false), 1500)
        }}
      />

      <QrCodeDialog open={qrOpen} onOpenChange={setQrOpen} secret={secretResult.secret} />

      <SaveEntryDialog
        key={`save-${saveModalKey}`}
        open={saveModalOpen}
        onOpenChange={setSaveModalOpen}
        vaultStatus={vaultStatus}
        initialPassword={savePrefillSecret}
        editingEntry={editingEntry}
        onSaved={handleVaultEntriesSaved}
        onGoToVault={() => {
          setPrimaryMode('vault')
          void refreshVaultStatus()
        }}
      />

      <VaultBackupDialog
        key={`backup-${backupKey}`}
        open={backupOpen}
        onOpenChange={setBackupOpen}
        onImported={handleBackupImported}
      />
    </section>
  )
}
