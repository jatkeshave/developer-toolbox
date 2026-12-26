import { PASSWORD_CHANNELS } from '@shared/ipc/domains/password.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import { PasswordBreachService } from './password.service'
import { PasswordVaultService } from './vault.service'

export function registerPasswordIpc(
  ipc: DomainIpcRegistrar,
  breachService = new PasswordBreachService(),
  vaultService = new PasswordVaultService()
): void {
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH, (_event, prefix) =>
    breachService.checkRange(prefix)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS, () => vaultService.getStatus())
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_SETUP, (_event, request) =>
    vaultService.setup(request)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_UNLOCK, (_event, request) =>
    vaultService.unlock(request)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_LOCK, () => vaultService.lock())
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_LIST, () => vaultService.list())
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_SAVE_ENTRY, (_event, input) =>
    vaultService.saveEntry(input)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_DELETE_ENTRY, (_event, id) =>
    vaultService.deleteEntry(id)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_EXPORT_BACKUP, (_event, request) =>
    vaultService.exportBackup(request)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_IMPORT_BACKUP, (_event, request) =>
    vaultService.importBackup(request)
  )
  ipc.handle(PASSWORD_CHANNELS.PASSWORD_VAULT_RESET, () => vaultService.reset())

  ipc.onDispose(() => vaultService.dispose())
}
