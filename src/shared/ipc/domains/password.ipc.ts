export const PASSWORD_CHANNELS = {
  PASSWORD_CHECK_BREACH: 'password:check-breach',
  PASSWORD_VAULT_STATUS: 'password:vault-status',
  PASSWORD_VAULT_SETUP: 'password:vault-setup',
  PASSWORD_VAULT_UNLOCK: 'password:vault-unlock',
  PASSWORD_VAULT_LOCK: 'password:vault-lock',
  PASSWORD_VAULT_LIST: 'password:vault-list',
  PASSWORD_VAULT_SAVE_ENTRY: 'password:vault-save-entry',
  PASSWORD_VAULT_DELETE_ENTRY: 'password:vault-delete-entry',
  PASSWORD_VAULT_EXPORT_BACKUP: 'password:vault-export-backup',
  PASSWORD_VAULT_IMPORT_BACKUP: 'password:vault-import-backup',
  PASSWORD_VAULT_RESET: 'password:vault-reset'
} as const

export type PasswordBreachRangeResult =
  | { ok: true; prefix: string; entries: Record<string, number> }
  | { ok: false; prefix: string; offline: boolean; error: string }

export type VaultAuthMode = 'passphrase' | 'pin-safestorage'

export interface VaultStatus {
  initialized: boolean
  unlocked: boolean
  authMode: VaultAuthMode | null
  safeStorageAvailable: boolean
  entryCount: number
  autoLockMs: number
}

export interface VaultEntry {
  id: string
  name: string
  username: string
  password: string
  website: string
  tag: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface VaultEntryInput {
  id?: string
  name: string
  username: string
  password: string
  website: string
  tag: string
  note: string
}

export type VaultActionResult =
  | { ok: true; status: VaultStatus }
  | { ok: false; error: string; status: VaultStatus; retryAfterMs?: number }

export interface VaultSetupRequest {
  authMode: VaultAuthMode
  secret: string
}

export interface VaultUnlockRequest {
  secret: string
}

export type VaultListResult = { ok: true; entries: VaultEntry[] } | { ok: false; error: string }

export type VaultSaveResult =
  { ok: true; entry: VaultEntry; entries: VaultEntry[] } | { ok: false; error: string }

export interface VaultBackupExportRequest {
  sixWordCode: string
  profilesJson?: string
}

export type VaultBackupExportResult =
  { ok: true; payload: string; entryCount: number } | { ok: false; error: string }

export interface VaultBackupImportRequest {
  payload: string
  sixWordCode: string
}

export type VaultBackupImportResult =
  | { ok: true; entries: VaultEntry[]; importedCount: number; profilesJson?: string }
  | { ok: false; error: string }

export interface PasswordInvokeMap {
  [PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH]: {
    args: [prefix: string]
    return: PasswordBreachRangeResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS]: {
    args: []
    return: VaultStatus
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_SETUP]: {
    args: [request: VaultSetupRequest]
    return: VaultActionResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_UNLOCK]: {
    args: [request: VaultUnlockRequest]
    return: VaultActionResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_LOCK]: {
    args: []
    return: VaultStatus
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_LIST]: {
    args: []
    return: VaultListResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_SAVE_ENTRY]: {
    args: [input: VaultEntryInput]
    return: VaultSaveResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_DELETE_ENTRY]: {
    args: [id: string]
    return: VaultListResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_EXPORT_BACKUP]: {
    args: [request: VaultBackupExportRequest]
    return: VaultBackupExportResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_IMPORT_BACKUP]: {
    args: [request: VaultBackupImportRequest]
    return: VaultBackupImportResult
  }
  [PASSWORD_CHANNELS.PASSWORD_VAULT_RESET]: {
    args: []
    return: VaultStatus
  }
}
