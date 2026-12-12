# Typed IPC Architecture

All IPC communication between `main`, `preload`, and `renderer` is strongly typed through contracts in `src/shared/ipc`.

## Overview

There are three channel directions:

| Type       | Direction                          | Main (`DomainIpcRegistrar`)                       | Renderer (`window.api`)               | Contract Map |
| ---------- | ---------------------------------- | ------------------------------------------------- | ------------------------------------- | ------------ |
| **Invoke** | Renderer → Main (request/response) | `ipc.handle(channel, (event, ...args) => result)` | `window.api.invoke(channel, ...args)` | `*InvokeMap` |
| **Send**   | Renderer → Main (fire-and-forget)  | `ipc.on(channel, (event, ...args) => void)`       | `window.api.send(channel, ...args)`   | `*SendMap`   |
| **Event**  | Main → Renderer (push signal)      | `ipc.emit(webContents, channel, payload)`         | `window.api.on(channel, listener)`    | `*EventMap`  |

`src/preload/index.ts` automatically builds its channel allow-list from `IPC_CHANNELS` (`Object.values(IPC_CHANNELS)`), and `src/main/ipc/registry.ts` enforces trusted sender origin checks and automatic handler cleanup on dispose. **You do not need to edit `src/preload/index.ts` when adding channels or domains.**

---

## Adding to an Existing Domain

Using the `app` domain as an example:

### 1. Add a Request/Response Method (`Invoke`)

1. **Declare channel and types** in `src/shared/ipc/domains/app.ipc.ts`:

   ```ts
   export const APP_CHANNELS = {
     APP_PING: 'app:ping',
     APP_GET_VERSIONS: 'app:get-versions',
     APP_STATUS_CHANGED: 'app:status-changed',
     APP_EXIT: 'app:exit',
     APP_GET_PLATFORM: 'app:get-platform'
   } as const

   export interface AppInvokeMap {
     [APP_CHANNELS.APP_GET_VERSIONS]: {
       args: []
       return: AppVersions
     }
     [APP_CHANNELS.APP_GET_PLATFORM]: {
       args: [includeArch?: boolean]
       return: string
     }
   }
   ```

2. **Implement in the service** (`src/main/domains/app/app.service.ts`) and **register the handler** (`src/main/domains/app/app.ipc.ts`):

   ```ts
   // app.ipc.ts
   ipc.handle(APP_CHANNELS.APP_GET_PLATFORM, (_event, includeArch) =>
     service.getPlatform(includeArch)
   )
   ```

3. **Expose to renderer features** (`src/renderer/src/features/app/app.api.ts`):

   ```ts
   getPlatform: (includeArch?: boolean): Promise<string> =>
     window.api.invoke(APP_CHANNELS.APP_GET_PLATFORM, includeArch),
   ```

### 2. Add a One-Way Command (`Send`)

1. **Declare channel and argument tuple** in `src/shared/ipc/domains/app.ipc.ts`:

   ```ts
   export const APP_CHANNELS = {
     // ...
     APP_LOG: 'app:log'
   } as const

   export interface AppSendMap {
     [APP_CHANNELS.APP_PING]: []
     [APP_CHANNELS.APP_EXIT]: []
     [APP_CHANNELS.APP_LOG]: [message: string]
   }
   ```

2. **Register the listener** in `src/main/domains/app/app.ipc.ts`:

   ```ts
   ipc.on(APP_CHANNELS.APP_LOG, (_event, message) => service.log(message))
   ```

3. **Expose in the renderer API** (`src/renderer/src/features/app/app.api.ts`):

   ```ts
   log: (message: string): void => window.api.send(APP_CHANNELS.APP_LOG, message),
   ```

### 3. Add a Main → Renderer Signal (`Event`)

1. **Declare channel and payload type** in `src/shared/ipc/domains/app.ipc.ts`:

   ```ts
   export interface AppUpdatePayload {
     version: string
   }

   export interface AppEventMap {
     [APP_CHANNELS.APP_STATUS_CHANGED]: AppStatusPayload
     [APP_CHANNELS.APP_UPDATE_AVAILABLE]: AppUpdatePayload
   }
   ```

2. **Emit from main** using `ipc.emit(targetWebContents, channel, payload)`:

   ```ts
   ipc.emit(mainWindow.webContents, APP_CHANNELS.APP_UPDATE_AVAILABLE, { version: '1.2.0' })
   ```

3. **Subscribe in the renderer API** (`src/renderer/src/features/app/app.api.ts`) — `window.api.on` returns an unsubscribe function:

   ```ts
   onUpdateAvailable: (listener: (payload: AppUpdatePayload) => void): (() => void) =>
     window.api.on(APP_CHANNELS.APP_UPDATE_AVAILABLE, listener),
   ```

---

## Adding a New Domain

For example, adding a `settings` domain:

### 1. Define the Shared Contract

Create `src/shared/ipc/domains/settings.ipc.ts`:

```ts
export const SETTINGS_CHANNELS = {
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  SETTINGS_CHANGED: 'settings:changed'
} as const

export interface SettingsData {
  theme: 'dark' | 'light' | 'system'
}

export interface SettingsInvokeMap {
  [SETTINGS_CHANNELS.SETTINGS_GET]: {
    args: []
    return: SettingsData
  }
}

export interface SettingsSendMap {
  [SETTINGS_CHANNELS.SETTINGS_SET]: [patch: Partial<SettingsData>]
}

export interface SettingsEventMap {
  [SETTINGS_CHANNELS.SETTINGS_CHANGED]: SettingsData
}
```

### 2. Wire the Domain into `src/shared/ipc/index.ts`

Import the new domain's channels and maps, re-export them, include them in `IPC_CHANNELS` and `IPC_DOMAINS`, and intersect them into the aggregate maps:

```ts
import {
  APP_CHANNELS,
  type AppEventMap,
  type AppInvokeMap,
  type AppSendMap
} from './domains/app.ipc'
import {
  SETTINGS_CHANNELS,
  type SettingsEventMap,
  type SettingsInvokeMap,
  type SettingsSendMap
} from './domains/settings.ipc'

export * from './domains/app.ipc'
export * from './domains/settings.ipc'

export const IPC_CHANNELS = {
  ...APP_CHANNELS,
  ...SETTINGS_CHANNELS
} as const

export const IPC_DOMAINS = {
  app: APP_CHANNELS,
  settings: SETTINGS_CHANNELS
} as const

export type IpcInvokeMap = AppInvokeMap & SettingsInvokeMap
export type IpcSendMap = AppSendMap & SettingsSendMap
export type IpcEventMap = AppEventMap & SettingsEventMap
```

> If a domain doesn't need one of the three maps (for example, no events), you can omit its `*EventMap` or define it as `Record<never, never>`.

### 3. Implement the Main Domain Service and Registrar

Create `src/main/domains/settings/settings.service.ts` and `src/main/domains/settings/settings.ipc.ts`:

```ts
import { SETTINGS_CHANNELS } from '@shared/ipc/domains/settings.ipc'
import type { DomainIpcRegistrar } from '@main/ipc/registry'
import { SettingsService } from './settings.service'

export function registerSettingsIpc(
  ipc: DomainIpcRegistrar,
  service = new SettingsService()
): void {
  ipc.handle(SETTINGS_CHANNELS.SETTINGS_GET, () => service.get())
  ipc.on(SETTINGS_CHANNELS.SETTINGS_SET, (_event, patch) => service.set(patch))

  // Optional: register teardown hooks run by disposeAll()
  ipc.onDispose(() => service.dispose())
}
```

### 4. Register the Domain in `src/main/ipc/index.ts`

```ts
import { createIpcRegistry } from './registry'
import { registerAppIpc } from '../domains/app/app.ipc'
import { registerSettingsIpc } from '../domains/settings/settings.ipc'

export function registerAllIpc(): { disposeAll: () => Promise<void> } {
  const { registrar, disposeAll } = createIpcRegistry()

  registerAppIpc(registrar)
  registerSettingsIpc(registrar)

  return { disposeAll }
}
```

### 5. Add the Renderer Feature Client

Create `src/renderer/src/features/settings/settings.api.ts`:

```ts
import { SETTINGS_CHANNELS, type SettingsData } from '@shared/ipc/domains/settings.ipc'

export const settingsClient = {
  get: (): Promise<SettingsData> => window.api.invoke(SETTINGS_CHANNELS.SETTINGS_GET),
  set: (patch: Partial<SettingsData>): void =>
    window.api.send(SETTINGS_CHANNELS.SETTINGS_SET, patch),
  onChanged: (listener: (payload: SettingsData) => void): (() => void) =>
    window.api.on(SETTINGS_CHANNELS.SETTINGS_CHANGED, listener)
}
```

---

## Common Pitfalls

- **TypeScript error (`Argument of type '"..."' is not assignable to parameter of type ...`)**: You added a channel constant to `*_CHANNELS` without adding its entry to the matching `*InvokeMap`, `*SendMap`, or `*EventMap` (or forgot to intersect that map in `src/shared/ipc/index.ts`).
- **Runtime error (`Disallowed IPC channel: ...`)**: You forgot to spread the domain's `*_CHANNELS` into `IPC_CHANNELS` in `src/shared/ipc/index.ts`.
- **Duplicate handler error (`Duplicate ipcMain.handle registration`)**: Two `ipc.handle` registrations use the same channel string. Keep channel names prefixed with `<domain>:<action>`.
