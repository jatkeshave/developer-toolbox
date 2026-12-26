import { createContext, useContext } from 'react'
import type { UpdaterPreferences, UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import type { SimulatedUpdaterState } from './updater.dev-simulator'

export interface UpdaterContextValue {
  snapshot: UpdaterSnapshot
  pendingVersionBadge: string | null
  toastVisible: boolean
  isDevSimulatorEnabled: boolean
  simulatedState: SimulatedUpdaterState | null
  setSimulatedState: (state: SimulatedUpdaterState) => void
  clearSimulation: () => void
  previewToast: () => void
  showToast: () => void
  dismissToast: () => void
  toggleToast: () => void
  checkForUpdates: () => Promise<void>
  downloadUpdate: () => Promise<void>
  cancelDownload: () => Promise<void>
  quitAndInstall: () => Promise<void>
  updatePreferences: (patch: Partial<UpdaterPreferences>) => Promise<void>
  skipVersion: (version: string | null) => Promise<void>
}

export function createFallbackSnapshot(): UpdaterSnapshot {
  return {
    status: 'idle',
    unsupportedReason: null,
    currentVersion: '0.1.0',
    platform: 'linux',
    arch: 'x64',
    lastCheckedAt: null,
    updateInfo: null,
    progress: null,
    error: null,
    preferences: {
      channel: 'stable',
      checkFrequency: '4h',
      autoDownload: true,
      installOnQuit: true,
      showInAppToast: true,
      skippedVersion: null
    }
  }
}

export function computePendingVersionBadge(snapshot: UpdaterSnapshot): string | null {
  const { status, updateInfo, preferences } = snapshot
  if (!updateInfo) {
    return null
  }
  if (status !== 'available' && status !== 'downloading' && status !== 'ready') {
    return null
  }
  if (preferences.skippedVersion === updateInfo.version) {
    return null
  }
  return `v${updateInfo.version}`
}

const noopAsync = async (): Promise<void> => undefined

const defaultContextValue: UpdaterContextValue = {
  snapshot: createFallbackSnapshot(),
  pendingVersionBadge: null,
  toastVisible: false,
  isDevSimulatorEnabled: false,
  simulatedState: null,
  setSimulatedState: () => undefined,
  clearSimulation: () => undefined,
  previewToast: () => undefined,
  showToast: () => undefined,
  dismissToast: () => undefined,
  toggleToast: () => undefined,
  checkForUpdates: noopAsync,
  downloadUpdate: noopAsync,
  cancelDownload: noopAsync,
  quitAndInstall: noopAsync,
  updatePreferences: noopAsync,
  skipVersion: noopAsync
}

export const UpdaterContext = createContext<UpdaterContextValue>(defaultContextValue)

export function useUpdater(): UpdaterContextValue {
  return useContext(UpdaterContext)
}
