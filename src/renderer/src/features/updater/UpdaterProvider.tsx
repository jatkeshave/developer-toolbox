import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UpdaterPreferences, UpdaterSnapshot } from '@shared/ipc/domains/updater.ipc'
import { updaterClient } from './updater.api'
import { createSimulatedSnapshot, type SimulatedUpdaterState } from './updater.dev-simulator'
import {
  computePendingVersionBadge,
  createFallbackSnapshot,
  UpdaterContext,
  type UpdaterContextValue
} from './updater-context'

interface UpdaterProviderProps {
  children: React.ReactNode
}

interface ManualToastOverride {
  key: string
  visible: boolean
}

const SIMULATED_CHECK_DELAY_MS = 600

export function UpdaterProvider({ children }: UpdaterProviderProps): React.JSX.Element {
  const isDevSimulatorEnabled = import.meta.env.DEV
  const [liveSnapshot, setLiveSnapshot] = useState<UpdaterSnapshot>(createFallbackSnapshot)
  const [simulatedState, setSimulatedStateValue] = useState<SimulatedUpdaterState | null>(null)
  const [simulatedSnapshot, setSimulatedSnapshot] = useState<UpdaterSnapshot | null>(null)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const [manualToast, setManualToast] = useState<ManualToastOverride | null>(null)

  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearSimulatedTimer = useCallback((): void => {
    if (checkTimerRef.current !== null) {
      clearTimeout(checkTimerRef.current)
      checkTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    Promise.resolve()
      .then(() => updaterClient.getState())
      .then((next) => {
        if (!cancelled && next) {
          setLiveSnapshot(next)
        }
      })
      .catch(() => undefined)

    let unsubscribe: unknown
    try {
      unsubscribe = updaterClient.onStateChanged((next) => {
        if (!cancelled && next) {
          setLiveSnapshot(next)
        }
      })
    } catch {
      unsubscribe = undefined
    }

    return () => {
      cancelled = true
      clearSimulatedTimer()
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
    }
  }, [clearSimulatedTimer])

  const snapshot =
    simulatedState !== null && simulatedSnapshot !== null ? simulatedSnapshot : liveSnapshot

  const pendingVersionBadge = useMemo(() => computePendingVersionBadge(snapshot), [snapshot])

  const activeToastKey = useMemo(() => {
    if (pendingVersionBadge === null || !snapshot.updateInfo) {
      return null
    }
    if (
      snapshot.status !== 'available' &&
      snapshot.status !== 'downloading' &&
      snapshot.status !== 'ready'
    ) {
      return null
    }
    return `${snapshot.updateInfo.version}:${snapshot.status}`
  }, [pendingVersionBadge, snapshot.status, snapshot.updateInfo])

  const autoShowEligible =
    activeToastKey !== null &&
    (snapshot.status === 'available' || snapshot.status === 'ready') &&
    snapshot.preferences.showInAppToast

  const toastVisible = useMemo(() => {
    if (activeToastKey === null) {
      return false
    }
    if (manualToast?.key === activeToastKey) {
      return manualToast.visible
    }
    if (dismissedKey === activeToastKey) {
      return false
    }
    return autoShowEligible
  }, [activeToastKey, autoShowEligible, dismissedKey, manualToast])

  const applySimulatedState = useCallback(
    (state: SimulatedUpdaterState): void => {
      clearSimulatedTimer()
      setSimulatedStateValue(state)
      setSimulatedSnapshot((prev) => createSimulatedSnapshot(state, prev ?? liveSnapshot))
    },
    [clearSimulatedTimer, liveSnapshot]
  )

  const setSimulatedState = useCallback(
    (state: SimulatedUpdaterState): void => {
      if (!isDevSimulatorEnabled) {
        return
      }
      applySimulatedState(state)
    },
    [applySimulatedState, isDevSimulatorEnabled]
  )

  const clearSimulation = useCallback((): void => {
    clearSimulatedTimer()
    setSimulatedStateValue(null)
    setSimulatedSnapshot(null)
    setManualToast(null)
  }, [clearSimulatedTimer])

  const showToast = useCallback((): void => {
    if (!activeToastKey) {
      return
    }
    setDismissedKey((prev) => (prev === activeToastKey ? null : prev))
    setManualToast({ key: activeToastKey, visible: true })
  }, [activeToastKey])

  const dismissToast = useCallback((): void => {
    if (!activeToastKey) {
      setManualToast(null)
      return
    }
    setDismissedKey(activeToastKey)
    setManualToast({ key: activeToastKey, visible: false })
  }, [activeToastKey])

  const toggleToast = useCallback((): void => {
    if (toastVisible) {
      dismissToast()
    } else {
      showToast()
    }
  }, [dismissToast, showToast, toastVisible])

  const previewToast = useCallback((): void => {
    if (!isDevSimulatorEnabled) {
      return
    }
    clearSimulatedTimer()
    const targetState: SimulatedUpdaterState =
      simulatedState === 'available' ||
      simulatedState === 'downloading' ||
      simulatedState === 'ready'
        ? simulatedState
        : 'available'
    const base = simulatedSnapshot ?? liveSnapshot
    const nextSnapshot = createSimulatedSnapshot(targetState, base)
    if (
      nextSnapshot.updateInfo &&
      nextSnapshot.preferences.skippedVersion === nextSnapshot.updateInfo.version
    ) {
      nextSnapshot.preferences = { ...nextSnapshot.preferences, skippedVersion: null }
    }
    const nextKey = nextSnapshot.updateInfo
      ? `${nextSnapshot.updateInfo.version}:${targetState}`
      : null
    setSimulatedStateValue(targetState)
    setSimulatedSnapshot(nextSnapshot)
    if (nextKey) {
      setDismissedKey((prev) => (prev === nextKey ? null : prev))
      setManualToast({ key: nextKey, visible: true })
    }
  }, [clearSimulatedTimer, isDevSimulatorEnabled, liveSnapshot, simulatedSnapshot, simulatedState])

  const checkForUpdates = useCallback(async (): Promise<void> => {
    if (simulatedState !== null) {
      applySimulatedState('checking')
      checkTimerRef.current = setTimeout(() => {
        checkTimerRef.current = null
        setSimulatedStateValue((prev) => (prev === 'checking' ? 'available' : prev))
        setSimulatedSnapshot((prev) =>
          prev && prev.status === 'checking' ? createSimulatedSnapshot('available', prev) : prev
        )
      }, SIMULATED_CHECK_DELAY_MS)
      return
    }
    const next = await updaterClient.checkForUpdates()
    if (next) {
      setLiveSnapshot(next)
    }
  }, [applySimulatedState, simulatedState])

  const downloadUpdate = useCallback(async (): Promise<void> => {
    if (simulatedState !== null) {
      const base = simulatedSnapshot ?? liveSnapshot
      const next = createSimulatedSnapshot('downloading', base)
      clearSimulatedTimer()
      setSimulatedStateValue('downloading')
      setSimulatedSnapshot(next)
      if (toastVisible && next.updateInfo) {
        setManualToast({ key: `${next.updateInfo.version}:downloading`, visible: true })
      }
      return
    }
    const next = await updaterClient.downloadUpdate()
    if (next) {
      setLiveSnapshot(next)
      if (toastVisible && next.status === 'downloading' && next.updateInfo) {
        setManualToast({ key: `${next.updateInfo.version}:downloading`, visible: true })
      }
    }
  }, [clearSimulatedTimer, liveSnapshot, simulatedSnapshot, simulatedState, toastVisible])

  const cancelDownload = useCallback(async (): Promise<void> => {
    if (simulatedState !== null) {
      applySimulatedState('available')
      return
    }
    const next = await updaterClient.cancelDownload()
    if (next) {
      setLiveSnapshot(next)
    }
  }, [applySimulatedState, simulatedState])

  const quitAndInstall = useCallback(async (): Promise<void> => {
    if (simulatedState !== null) {
      applySimulatedState('up-to-date')
      return
    }
    await updaterClient.quitAndInstall()
  }, [applySimulatedState, simulatedState])

  const updatePreferences = useCallback(
    async (patch: Partial<UpdaterPreferences>): Promise<void> => {
      if (simulatedState !== null) {
        setSimulatedSnapshot((prev) =>
          prev
            ? {
                ...prev,
                preferences: {
                  ...prev.preferences,
                  ...patch
                }
              }
            : prev
        )
        try {
          const next = await updaterClient.updatePreferences(patch)
          if (next) {
            setLiveSnapshot(next)
          }
        } catch {
          // Ignore IPC errors while running in DEV simulation mode.
        }
        return
      }
      const next = await updaterClient.updatePreferences(patch)
      if (next) {
        setLiveSnapshot(next)
      }
    },
    [simulatedState]
  )

  const skipVersion = useCallback(
    async (version: string | null): Promise<void> => {
      if (simulatedState !== null) {
        setSimulatedSnapshot((prev) =>
          prev
            ? {
                ...prev,
                preferences: {
                  ...prev.preferences,
                  skippedVersion: version
                }
              }
            : prev
        )
        if (version && simulatedSnapshot?.updateInfo?.version === version) {
          setManualToast(null)
        }
        return
      }
      const next = await updaterClient.skipVersion(version)
      if (next) {
        setLiveSnapshot(next)
      }
    },
    [simulatedSnapshot, simulatedState]
  )

  const value = useMemo<UpdaterContextValue>(
    () => ({
      snapshot,
      pendingVersionBadge,
      toastVisible,
      isDevSimulatorEnabled,
      simulatedState,
      setSimulatedState,
      clearSimulation,
      previewToast,
      showToast,
      dismissToast,
      toggleToast,
      checkForUpdates,
      downloadUpdate,
      cancelDownload,
      quitAndInstall,
      updatePreferences,
      skipVersion
    }),
    [
      snapshot,
      pendingVersionBadge,
      toastVisible,
      isDevSimulatorEnabled,
      simulatedState,
      setSimulatedState,
      clearSimulation,
      previewToast,
      showToast,
      dismissToast,
      toggleToast,
      checkForUpdates,
      downloadUpdate,
      cancelDownload,
      quitAndInstall,
      updatePreferences,
      skipVersion
    ]
  )

  return <UpdaterContext.Provider value={value}>{children}</UpdaterContext.Provider>
}
