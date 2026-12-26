import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw
} from 'lucide-react'
import {
  PASSWORD_CHANNELS,
  type VaultEntry,
  type VaultEntryInput,
  type VaultStatus
} from '@shared/ipc'
import {
  classifySecretCharacters,
  generateSixWordBackupCode,
  groupIntoBlocksOfFour
} from '../generator'
import { PROFILE_STORAGE_KEY } from '../profiles'
import { generateQrSvg } from '../qr'
import type { SecretCharKind } from '../types'
import { cn } from '@renderer/shadcn/lib/utils'
import { Badge } from '@renderer/shadcn/ui/badge'
import { Button } from '@renderer/shadcn/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/shadcn/ui/dialog'
import { Input } from '@renderer/shadcn/ui/input'
import { Label } from '@renderer/shadcn/ui/label'
import { NativeSelect, NativeSelectOption } from '@renderer/shadcn/ui/native-select'
import { Spinner } from '@renderer/shadcn/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/shadcn/ui/tabs'
import { Textarea } from '@renderer/shadcn/ui/textarea'

const DEFAULT_TAG_OPTIONS = ['Banking', 'Wi-Fi', 'Work', 'Personal', 'General'] as const

function getSecretCharColorClass(kind: SecretCharKind): string {
  switch (kind) {
    case 'digit':
      return 'text-primary dark:text-sidebar-primary'
    case 'symbol':
      return 'text-destructive'
    case 'separator':
      return 'text-muted-foreground'
    default:
      return 'text-foreground'
  }
}

export function SecretTokenSpan({ text }: { text: string }): React.JSX.Element {
  const classified = classifySecretCharacters(text)
  return (
    <>
      {classified.map((item, idx) => (
        <span key={idx} className={getSecretCharColorClass(item.kind)}>
          {item.char}
        </span>
      ))}
    </>
  )
}

interface EnlargeSecretDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  secret: string
  onCopy: () => void
  copied: boolean
}

export function EnlargeSecretDialog({
  open,
  onOpenChange,
  secret,
  onCopy,
  copied
}: EnlargeSecretDialogProps): React.JSX.Element {
  const blocks = groupIntoBlocksOfFour(secret)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enlarge Secret (Blocks of 4)</DialogTitle>
          <DialogDescription>
            Grouped in 4-character blocks for easier visual verification and manual entry.
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex flex-wrap gap-2 rounded-lg border border-border bg-muted/40 p-4 font-mono text-xl leading-relaxed tracking-wider select-all"
          data-testid="enlarge-blocks-well"
        >
          {blocks.map((block, index) => (
            <span
              key={index}
              className="inline-flex items-center rounded-md border border-border bg-background px-2.5 py-1 shadow-xs"
            >
              <SecretTokenSpan text={block} />
            </span>
          ))}
        </div>

        <DialogFooter showCloseButton>
          <Button type="button" onClick={onCopy}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Secret</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface QrCodeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  secret: string
}

export function QrCodeDialog({ open, onOpenChange, secret }: QrCodeDialogProps): React.JSX.Element {
  const [qrResult, setQrResult] = useState<{
    secret: string
    svgDataUrl: string | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    if (!open || !secret) {
      return
    }
    let cancelled = false
    generateQrSvg(secret)
      .then((svg) => {
        if (!cancelled) {
          setQrResult({
            secret,
            svgDataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
            error: null
          })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrResult({
            secret,
            svgDataUrl: null,
            error: err instanceof Error ? err.message : 'Failed to generate QR code.'
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, secret])

  const activeResult = qrResult && qrResult.secret === secret ? qrResult : null
  const error = !secret ? 'No secret available to encode.' : (activeResult?.error ?? null)
  const svgDataUrl = activeResult?.svgDataUrl ?? null
  const loading = open && Boolean(secret) && !activeResult

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-primary dark:text-sidebar-primary" aria-hidden="true" />
            <span>QR Code Transfer</span>
          </DialogTitle>
          <DialogDescription>
            Generated completely offline. Scan with a trusted device to transfer this secret.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3 py-2">
          <div className="flex h-56 w-56 items-center justify-center rounded-xl border border-border bg-white p-3 shadow-xs">
            {loading && <Spinner className="size-6 text-primary" />}
            {!loading && error && <p className="text-center text-xs text-destructive">{error}</p>}
            {!loading && !error && svgDataUrl && (
              <img
                src={svgDataUrl}
                alt="QR code for generated secret"
                className="h-full w-full object-contain"
              />
            )}
          </div>
          <div className="w-full rounded-md border border-border bg-muted/40 px-3 py-2 text-center font-mono text-xs break-all select-all">
            <SecretTokenSpan text={secret} />
          </div>
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  )
}

interface SaveEntryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vaultStatus: VaultStatus | null
  initialPassword?: string
  editingEntry?: VaultEntry | null
  onSaved: (entries: VaultEntry[]) => void
  onGoToVault: () => void
}

export function SaveEntryDialog({
  open,
  onOpenChange,
  vaultStatus,
  initialPassword = '',
  editingEntry = null,
  onSaved,
  onGoToVault
}: SaveEntryDialogProps): React.JSX.Element {
  const initialIsCustom = Boolean(
    editingEntry && !(DEFAULT_TAG_OPTIONS as readonly string[]).includes(editingEntry.tag)
  )
  const [name, setName] = useState(() => editingEntry?.name ?? '')
  const [username, setUsername] = useState(() => editingEntry?.username ?? '')
  const [password, setPassword] = useState(() => editingEntry?.password ?? initialPassword)
  const [website, setWebsite] = useState(() => editingEntry?.website ?? '')
  const [tag, setTag] = useState(() =>
    editingEntry ? (initialIsCustom ? '__custom__' : editingEntry.tag) : 'General'
  )
  const [customTag, setCustomTag] = useState(() =>
    editingEntry && initialIsCustom ? editingEntry.tag : ''
  )
  const [note, setNote] = useState(() => editingEntry?.note ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const vaultReady = Boolean(vaultStatus?.initialized && vaultStatus.unlocked)

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!vaultReady) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Entry name is required.')
      return
    }
    if (!password) {
      setError('Password is required.')
      return
    }

    const effectiveTag = tag === '__custom__' ? customTag.trim() || 'General' : tag
    const payload: VaultEntryInput = {
      ...(editingEntry ? { id: editingEntry.id } : {}),
      name: trimmedName,
      username: username.trim(),
      password,
      website: website.trim(),
      tag: effectiveTag,
      note: note.trim()
    }

    setSaving(true)
    setError(null)
    try {
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_SAVE_ENTRY, payload)
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSaved(result.entries)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound
              className="h-4 w-4 text-primary dark:text-sidebar-primary"
              aria-hidden="true"
            />
            <span>{editingEntry ? 'Edit Password Entry' : 'Save to Password List'}</span>
          </DialogTitle>
          <DialogDescription>
            Stored exclusively as AES-256-GCM ciphertext in your local encrypted vault.
          </DialogDescription>
        </DialogHeader>

        {!vaultReady ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/50 p-3 text-sm">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary dark:text-sidebar-primary" />
              <div className="space-y-1">
                <p className="font-medium text-foreground">
                  {vaultStatus?.initialized
                    ? 'Password List is locked'
                    : 'Set up your encrypted Password List first'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {vaultStatus?.initialized
                    ? 'Unlock your local vault in the Password List tab before saving entries.'
                    : 'Create a Master Passphrase or OS Keyring PIN in the Password List tab to encrypt entries on disk.'}
                </p>
              </div>
            </div>
            <DialogFooter showCloseButton>
              <Button
                type="button"
                onClick={() => {
                  onOpenChange(false)
                  onGoToVault()
                }}
              >
                Open Password List
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="vault-entry-name" className="text-xs">
                Entry Name *
              </Label>
              <Input
                id="vault-entry-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. GitHub Production"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="vault-entry-username" className="text-xs">
                  Username / Email
                </Label>
                <Input
                  id="vault-entry-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="alex@example.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vault-entry-tag" className="text-xs">
                  Category Tag
                </Label>
                <NativeSelect
                  id="vault-entry-tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  className="w-full"
                >
                  {DEFAULT_TAG_OPTIONS.map((option) => (
                    <NativeSelectOption key={option} value={option}>
                      {option}
                    </NativeSelectOption>
                  ))}
                  <NativeSelectOption value="__custom__">Custom tag...</NativeSelectOption>
                </NativeSelect>
              </div>
            </div>

            {tag === '__custom__' && (
              <div className="space-y-1.5">
                <Label htmlFor="vault-entry-custom-tag" className="text-xs">
                  Custom Tag
                </Label>
                <Input
                  id="vault-entry-custom-tag"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  placeholder="e.g. Infrastructure"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="vault-entry-password" className="text-xs">
                Password *
              </Label>
              <Input
                id="vault-entry-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Secret value"
                className="font-mono text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vault-entry-website" className="text-xs">
                Website / Host
              </Label>
              <Input
                id="vault-entry-website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vault-entry-note" className="text-xs">
                Notes
              </Label>
              <Textarea
                id="vault-entry-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional recovery details or context..."
                rows={2}
                className="text-xs"
              />
            </div>

            <DialogFooter showCloseButton>
              <Button type="submit" disabled={saving}>
                {saving && <Spinner className="size-3.5" />}
                <span>{editingEntry ? 'Save Changes' : 'Save Entry'}</span>
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

interface VaultBackupDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (entries: VaultEntry[], profilesJson?: string) => void
}

export function VaultBackupDialog({
  open,
  onOpenChange,
  onImported
}: VaultBackupDialogProps): React.JSX.Element {
  const [tab, setTab] = useState<'export' | 'restore'>('export')
  const [backupCode, setBackupCode] = useState(() => generateSixWordBackupCode())
  const [exportPayload, setExportPayload] = useState('')
  const [exportCount, setExportCount] = useState<number | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [copiedPayload, setCopiedPayload] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)

  const [restorePayload, setRestorePayload] = useState('')
  const [restoreCode, setRestoreCode] = useState('')
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)

  const handleRegenerateCode = (): void => {
    setBackupCode(generateSixWordBackupCode())
    setExportPayload('')
    setExportCount(null)
    setExportError(null)
  }

  const handleExport = async (): Promise<void> => {
    setExporting(true)
    setExportError(null)
    try {
      let profilesJson: string | undefined
      try {
        const stored = window.localStorage.getItem(PROFILE_STORAGE_KEY)
        if (stored) profilesJson = stored
      } catch {
        // localStorage unavailable
      }
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_EXPORT_BACKUP, {
        sixWordCode: backupCode,
        ...(profilesJson ? { profilesJson } : {})
      })
      if (!result.ok) {
        setExportError(result.error)
        return
      }
      setExportPayload(result.payload)
      setExportCount(result.entryCount)
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export backup.')
    } finally {
      setExporting(false)
    }
  }

  const handleCopyText = async (text: string, target: 'code' | 'payload'): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      if (target === 'code') {
        setCopiedCode(true)
        window.setTimeout(() => setCopiedCode(false), 1500)
      } else {
        setCopiedPayload(true)
        window.setTimeout(() => setCopiedPayload(false), 1500)
      }
    } catch {
      // Clipboard may be unavailable
    }
  }

  const handleRestore = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!restorePayload.trim() || !restoreCode.trim()) {
      setRestoreError('Both backup payload and 6-word recovery code are required.')
      return
    }
    setRestoring(true)
    setRestoreError(null)
    setRestoreSuccess(null)
    try {
      const result = await window.api.invoke(PASSWORD_CHANNELS.PASSWORD_VAULT_IMPORT_BACKUP, {
        payload: restorePayload.trim(),
        sixWordCode: restoreCode.trim()
      })
      if (!result.ok) {
        setRestoreError(result.error)
        return
      }
      onImported(result.entries, result.profilesJson)
      setRestoreSuccess(
        `Restored ${result.importedCount} ${result.importedCount === 1 ? 'entry' : 'entries'} into your vault.`
      )
      setRestorePayload('')
      setRestoreCode('')
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to restore backup.')
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Archive
              className="h-4 w-4 text-primary dark:text-sidebar-primary"
              aria-hidden="true"
            />
            <span>Encrypted Backup &amp; Restore</span>
          </DialogTitle>
          <DialogDescription>
            Export or import an AES-256-GCM + Argon2id portable backup encrypted with a 6-word EFF
            Diceware recovery code.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (next === 'export' || next === 'restore') setTab(next)
          }}
          className="space-y-3"
        >
          <TabsList className="w-full">
            <TabsTrigger value="export">Export Backup</TabsTrigger>
            <TabsTrigger value="restore">Restore Backup</TabsTrigger>
          </TabsList>

          <TabsContent value="export" className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="backup-six-word-code" className="text-xs">
                  6-Word Recovery Code (~77.5 bits)
                </Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={handleRegenerateCode}
                    aria-label="Regenerate 6-word recovery code"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>New Code</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => void handleCopyText(backupCode, 'code')}
                  >
                    {copiedCode ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </Button>
                </div>
              </div>
              <Input
                id="backup-six-word-code"
                value={backupCode}
                readOnly
                className="font-mono text-xs select-all"
              />
              <p className="text-[11px] text-muted-foreground">
                Write this 6-word code down separately. Without it, the encrypted backup cannot be
                decrypted.
              </p>
            </div>

            {exportError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {exportError}
              </div>
            )}

            <Button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="w-full"
            >
              {exporting && <Spinner className="size-3.5" />}
              <span>Generate Encrypted Backup</span>
            </Button>

            {exportPayload && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                <div className="flex items-center justify-between">
                  <Badge
                    variant="outline"
                    className={cn(
                      'border-primary bg-primary/10 text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary'
                    )}
                  >
                    Encrypted ({exportCount ?? 0} {exportCount === 1 ? 'entry' : 'entries'})
                  </Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void handleCopyText(exportPayload, 'payload')}
                  >
                    {copiedPayload ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{copiedPayload ? 'Copied Payload' : 'Copy Payload'}</span>
                  </Button>
                </div>
                <Textarea
                  readOnly
                  value={exportPayload}
                  rows={4}
                  aria-label="Encrypted backup payload"
                  className="font-mono text-[11px] break-all select-all"
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="restore" className="space-y-3">
            <form onSubmit={(e) => void handleRestore(e)} className="space-y-3">
              {restoreError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {restoreError}
                </div>
              )}
              {restoreSuccess && (
                <div
                  role="status"
                  className="rounded-lg border border-primary bg-primary/10 px-3 py-2 text-xs text-primary dark:border-sidebar-primary dark:bg-sidebar-primary/15 dark:text-sidebar-primary"
                >
                  {restoreSuccess}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="restore-backup-payload" className="text-xs">
                  Encrypted Backup Payload
                </Label>
                <Textarea
                  id="restore-backup-payload"
                  value={restorePayload}
                  onChange={(e) => setRestorePayload(e.target.value)}
                  placeholder="DEVTOOLBOX-VAULT-V1::..."
                  rows={4}
                  className="font-mono text-[11px]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="restore-six-word-code" className="text-xs">
                  6-Word Recovery Code
                </Label>
                <Input
                  id="restore-six-word-code"
                  value={restoreCode}
                  onChange={(e) => setRestoreCode(e.target.value)}
                  placeholder="word1-word2-word3-word4-word5-word6"
                  className="font-mono text-xs"
                />
              </div>

              <Button type="submit" disabled={restoring} className="w-full">
                {restoring && <Spinner className="size-3.5" />}
                <span>Decrypt &amp; Import Entries</span>
              </Button>
            </form>
          </TabsContent>
        </Tabs>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  )
}
