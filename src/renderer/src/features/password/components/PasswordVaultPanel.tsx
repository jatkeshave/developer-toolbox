import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  Shield,
  Trash2,
  Unlock
} from 'lucide-react'
import {
  PASSWORD_CHANNELS,
  type VaultAuthMode,
  type VaultEntry,
  type VaultStatus
} from '@shared/ipc'
import type { ClipboardGuardState } from '../clipboard-guard'
import { cn } from '@renderer/shadcn/lib/utils'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@renderer/shadcn/ui/alert-dialog'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import { Card, CardContent } from '@renderer/shadcn/ui/card'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/shadcn/ui/empty'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { ScrollArea } from '@renderer/shadcn/ui/scroll-area'
import { Spinner } from '@renderer/shadcn/ui/spinner'

const DEFAULT_FILTER_TAGS = ['Banking', 'Wi-Fi', 'Work'] as const

interface PasswordVaultPanelProps {
  status: VaultStatus | null
  entries: VaultEntry[]
  loading: boolean
  clipboardState: ClipboardGuardState
  clipboardTimeout: number
  onStatusChange: (status: VaultStatus) => void
  onEntriesChange: (entries: VaultEntry[]) => void
  onCopySecret: (secret: string, timeoutSeconds: number) => Promise<void>
  onOpenAddEntry: () => void
  onOpenEditEntry: (entry: VaultEntry) => void
  onOpenBackup: () => void
}

export function PasswordVaultPanel({
  status,
  entries,
  loading,
  clipboardState,
  clipboardTimeout,
  onStatusChange,
  onEntriesChange,
  onCopySecret,
  onOpenAddEntry,
  onOpenEditEntry,
  onOpenBackup
}: PasswordVaultPanelProps): React.JSX.Element {
  // Setup state
  const [setupMode, setSetupMode] = useState<VaultAuthMode>('passphrase')
  const [setupSecret, setSetupSecret] = useState('')
  const [setupConfirm, setSetupConfirm] = useState('')
  const [setupError, setSetupError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Unlock state
  const [unlockSecret, setUnlockSecret] = useState('')
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)

  // Unlocked view state
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string>('All')
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set())
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [vaultError, setVaultError] = useState<string | null>(null)

  const dynamicTags = useMemo(() => {
    const seen = new Set<string>(DEFAULT_FILTER_TAGS)
    const extras: string[] = []
    for (const entry of entries) {
      if (entry.tag && !seen.has(entry.tag)) {
        seen.add(entry.tag)
        extras.push(entry.tag)
      }
    }
    return ['All', ...DEFAULT_FILTER_TAGS, ...extras]
  }, [entries])

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return entries.filter((entry) => {
      if (activeTag !== 'All' && entry.tag !== activeTag) {
        return false
      }
      if (!query) {
        return true
      }
      return (
        entry.name.toLowerCase().includes(query) ||
        entry.username.toLowerCase().includes(query) ||
        entry.website.toLowerCase().includes(query) ||
        entry.tag.toLowerCase().includes(query)
      )
    })
  }, [entries, activeTag, searchQuery])

  const handleSetup = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setSetupError(null)
    if (setupMode === 'passphrase' && setupSecret.length < 8) {
      setSetupError('Master passphrase must be at least 8 characters.')
      return
    }
    if (setupMode === 'pin-safestorage' && !/^\d{5,8}$/.test(setupSecret)) {
      setSetupError('PIN must be 5 to 8 numeric digits.')
      return
    }
    if (setupSecret !== setupConfirm) {
      setSetupError('Confirmation does not match.')
      return
    }

    setSubmitting(true)
    try {
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_SETUP, {
        authMode: setupMode,
        secret: setupSecret
      })
      onStatusChange(result.status)
      if (!result.ok) {
        setSetupError(result.error)
        return
      }
      setSetupSecret('')
      setSetupConfirm('')
      const listRes = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST)
      if (listRes.ok) {
        onEntriesChange(listRes.entries)
      }
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Failed to create encrypted vault.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUnlock = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!unlockSecret) {
      setUnlockError('Enter your passphrase or PIN to unlock.')
      return
    }
    setSubmitting(true)
    setUnlockError(null)
    try {
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_UNLOCK, {
        secret: unlockSecret
      })
      onStatusChange(result.status)
      if (!result.ok) {
        const retryMsg =
          result.retryAfterMs && result.retryAfterMs > 0
            ? ` Try again in ${Math.ceil(result.retryAfterMs / 1000)}s.`
            : ''
        setUnlockError(`${result.error}${retryMsg}`)
        return
      }
      setUnlockSecret('')
      const listRes = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST)
      if (listRes.ok) {
        onEntriesChange(listRes.entries)
      } else {
        setVaultError(listRes.error)
      }
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Failed to unlock vault.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleLock = async (): Promise<void> => {
    try {
      const nextStatus = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_LOCK)
      onStatusChange(nextStatus)
      onEntriesChange([])
      setRevealedIds(new Set())
      setCopiedId(null)
      setVaultError(null)
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Failed to lock vault.')
    }
  }

  const handleResetVault = async (): Promise<void> => {
    try {
      const nextStatus = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_RESET)
      onStatusChange(nextStatus)
      onEntriesChange([])
      setRevealedIds(new Set())
      setUnlockSecret('')
      setUnlockError(null)
      setResetOpen(false)
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Failed to reset vault.')
    }
  }

  const handleDeleteEntry = async (id: string): Promise<void> => {
    setVaultError(null)
    try {
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_DELETE_ENTRY, id)
      if (!result.ok) {
        setVaultError(result.error)
        return
      }
      onEntriesChange(result.entries)
      setRevealedIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Failed to delete entry.')
    }
  }

  const handleToggleReveal = (id: string): void => {
    setRevealedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleCopyEntryPassword = async (entry: VaultEntry): Promise<void> => {
    await onCopySecret(entry.password, clipboardTimeout)
    setCopiedId(entry.id)
    window.setTimeout(() => {
      setCopiedId((current) => (current === entry.id ? null : current))
    }, 1500)
  }

  if (loading || !status) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Spinner className="size-4 text-primary dark:text-sidebar-primary" />
          <span>Loading encrypted vault status…</span>
        </CardContent>
      </Card>
    )
  }

  // Uninitialized / First-Time Setup
  if (!status.initialized) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-medium text-foreground">
                Create Encrypted Password List
              </h3>
              <Badge variant="secondary" className="gap-1">
                <Shield
                  className="h-3 w-3 text-primary dark:text-sidebar-primary"
                  aria-hidden="true"
                />
                <span>AES-256-GCM + Argon2id</span>
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Your password list is stored strictly on this device with zero plaintext on disk and
              auto-locks after 5 minutes of inactivity.
            </p>
          </div>

          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            role="radiogroup"
            aria-label="Vault authentication mode"
          >
            <button
              type="button"
              role="radio"
              aria-checked={setupMode === 'passphrase'}
              onClick={() => {
                setSetupMode('passphrase')
                setSetupError(null)
              }}
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                setupMode === 'passphrase'
                  ? 'border-primary bg-primary/10 dark:border-sidebar-primary dark:bg-sidebar-primary/15'
                  : 'border-border bg-background hover:bg-muted/50'
              )}
            >
              <span className="text-sm font-medium text-foreground">Master Passphrase</span>
              <span className="text-xs text-muted-foreground">Minimum 8 characters</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={setupMode === 'pin-safestorage'}
              disabled={!status.safeStorageAvailable}
              onClick={() => {
                setSetupMode('pin-safestorage')
                setSetupError(null)
              }}
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                setupMode === 'pin-safestorage'
                  ? 'border-primary bg-primary/10 dark:border-sidebar-primary dark:bg-sidebar-primary/15'
                  : 'border-border bg-background hover:bg-muted/50'
              )}
            >
              <span className="text-sm font-medium text-foreground">
                PIN + OS Keyring (safeStorage)
              </span>
              <span className="text-xs text-muted-foreground">
                {status.safeStorageAvailable
                  ? '5–8 numeric digits bound to OS keyring'
                  : 'Unavailable: OS keyring encryption is disabled on this system'}
              </span>
            </button>
          </div>

          <form onSubmit={(e) => void handleSetup(e)} className="space-y-3">
            {setupError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="vault-setup-secret" className="text-xs">
                {setupMode === 'passphrase'
                  ? 'Master Passphrase (min 8 chars)'
                  : 'PIN (5–8 numeric digits)'}
              </Label>
              <Input
                id="vault-setup-secret"
                type="password"
                inputMode={setupMode === 'pin-safestorage' ? 'numeric' : 'text'}
                value={setupSecret}
                onChange={(e) => setSetupSecret(e.target.value)}
                placeholder={
                  setupMode === 'passphrase'
                    ? 'Enter a strong passphrase...'
                    : 'Enter 5–8 digit PIN...'
                }
                autoComplete="new-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vault-setup-confirm" className="text-xs">
                Confirm {setupMode === 'passphrase' ? 'Passphrase' : 'PIN'}
              </Label>
              <Input
                id="vault-setup-confirm"
                type="password"
                inputMode={setupMode === 'pin-safestorage' ? 'numeric' : 'text'}
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Re-enter to confirm..."
                autoComplete="new-password"
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting && <Spinner className="size-3.5" />}
              <span>Create Encrypted Vault</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    )
  }

  // Locked State
  if (!status.unlocked) {
    const isPinMode = status.authMode === 'pin-safestorage'
    return (
      <Card className="mx-auto max-w-md">
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary dark:text-sidebar-primary" aria-hidden="true" />
              <h3 className="text-base font-medium text-foreground">Password List Locked</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {isPinMode
                ? 'Enter your OS Keyring PIN to decrypt your local password list.'
                : 'Enter your Master Passphrase to decrypt your local password list.'}{' '}
              {status.entryCount > 0 && (
                <span>
                  ({status.entryCount} encrypted {status.entryCount === 1 ? 'entry' : 'entries'})
                </span>
              )}
            </p>
          </div>

          <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3">
            {unlockError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{unlockError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="vault-unlock-secret" className="text-xs">
                {isPinMode ? 'PIN' : 'Master Passphrase'}
              </Label>
              <Input
                id="vault-unlock-secret"
                type="password"
                inputMode={isPinMode ? 'numeric' : 'text'}
                value={unlockSecret}
                onChange={(e) => setUnlockSecret(e.target.value)}
                placeholder={isPinMode ? 'Enter PIN...' : 'Enter Master Passphrase...'}
                autoComplete="current-password"
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? (
                <Spinner className="size-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Unlock Vault</span>
            </Button>
          </form>

          <div className="flex items-center justify-between border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">Forgot your credential?</span>
            <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
              <AlertDialogTrigger render={<Button type="button" variant="destructive" size="xs" />}>
                Reset Vault
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset encrypted vault?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently deletes the local encrypted vault file and all saved entries.
                    This action cannot be undone unless you have an encrypted 6-word backup.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void handleResetVault()}>
                    Delete &amp; Reset Vault
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
    )
  }

  // Unlocked State
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-medium text-foreground">Protected Password List</h3>
                <Badge variant="secondary" className="gap-1">
                  <Shield
                    className="h-3 w-3 text-primary dark:text-sidebar-primary"
                    aria-hidden="true"
                  />
                  <span>Local Device Only · AES-256-GCM + Argon2id</span>
                </Badge>
                <Badge variant="outline" className="text-[11px] text-muted-foreground">
                  5-min idle auto-lock
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Encrypted locally on your device. Passwords stay masked until you click the eye
                icon.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {clipboardState.active && (
                <Badge
                  variant="outline"
                  role="status"
                  className="border-primary bg-primary/10 text-primary tabular-nums dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary"
                >
                  Auto-clears in {clipboardState.remainingSeconds}s
                </Badge>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => void handleLock()}>
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lock List</span>
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onOpenBackup}>
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Encrypted Backup</span>
              </Button>
              <Button type="button" size="sm" onClick={onOpenAddEntry}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Entry</span>
              </Button>
            </div>
          </div>

          {vaultError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{vaultError}</span>
            </div>
          )}

          {/* Search & Dynamic Tag Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
            <div className="relative flex min-w-56 flex-1 items-center sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search entries..."
                aria-label="Search vault entries"
                className="pl-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter entries by tag">
              {dynamicTags.map((tag) => {
                const active = activeTag === tag
                return (
                  <Button
                    key={tag}
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-pressed={active}
                    onClick={() => setActiveTag(tag)}
                    className={cn(
                      'rounded-full',
                      active &&
                        'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                    )}
                  >
                    {tag}
                  </Button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Entries List */}
      {filteredEntries.length === 0 ? (
        <Card>
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRound className="h-4 w-4 text-primary dark:text-sidebar-primary" />
              </EmptyMedia>
              <EmptyTitle>
                {entries.length === 0 ? 'No saved entries yet' : 'No matching entries'}
              </EmptyTitle>
              <EmptyDescription>
                {entries.length === 0
                  ? 'Generate a password and click Save, or add a new entry directly to your encrypted local list.'
                  : 'Try adjusting your search query or selecting a different tag filter.'}
              </EmptyDescription>
            </EmptyHeader>
            {entries.length === 0 && (
              <EmptyContent>
                <Button type="button" size="sm" onClick={onOpenAddEntry}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Entry</span>
                </Button>
              </EmptyContent>
            )}
          </Empty>
        </Card>
      ) : (
        <Card className="overflow-hidden py-0">
          <ScrollArea className="max-h-[420px]">
            <div className="divide-y divide-border">
              {filteredEntries.map((entry) => {
                const isRevealed = revealedIds.has(entry.id)
                const isCopied = copiedId === entry.id
                return (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/30"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {entry.name}
                        </span>
                        <Badge variant="secondary" className="text-[11px]">
                          {entry.tag}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {entry.username && <span className="font-mono">{entry.username}</span>}
                        {entry.website && <span className="truncate">{entry.website}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <code
                        className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground select-all"
                        data-testid={`vault-password-${entry.id}`}
                      >
                        {isRevealed ? entry.password : '••••••••••••'}
                      </code>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={
                          isRevealed
                            ? `Hide password for ${entry.name}`
                            : `Reveal password for ${entry.name}`
                        }
                        onClick={() => handleToggleReveal(entry.id)}
                      >
                        {isRevealed ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Copy password for ${entry.name}`}
                        onClick={() => void handleCopyEntryPassword(entry)}
                      >
                        {isCopied ? (
                          <Check
                            className="h-3.5 w-3.5 text-primary dark:text-sidebar-primary"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Edit ${entry.name}`}
                        onClick={() => onOpenEditEntry(entry)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Delete ${entry.name}`}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => void handleDeleteEntry(entry.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </ScrollArea>
        </Card>
      )}
    </div>
  )
}
