import { createSHA256 } from 'hash-wasm'
import type { ClipboardAdapter, TimerAdapter } from './types'

export const DEFAULT_CLIPBOARD_TIMEOUT_SECONDS = 28

const textEncoder = new TextEncoder()

export const defaultTimerAdapter: TimerAdapter = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
  clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>)
}

export async function computeSha256Hex(rawInput: string): Promise<string> {
  const bytes = textEncoder.encode(rawInput)
  try {
    const hasher = await createSHA256()
    hasher.init()
    hasher.update(bytes)
    return hasher.digest('hex')
  } finally {
    bytes.fill(0)
  }
}

export interface ClipboardGuardState {
  active: boolean
  remainingSeconds: number
  timeoutSeconds: number
  lastCleared: boolean
}

export interface ClipboardGuardOptions {
  defaultTimeoutSeconds?: number
  onStateChange?: (state: ClipboardGuardState) => void
}

export class ClipboardGuard {
  private readonly clipboard: ClipboardAdapter
  private readonly timers: TimerAdapter
  private readonly defaultTimeoutSeconds: number
  private readonly onStateChange?: (state: ClipboardGuardState) => void

  private expectedDigest: string | null = null
  private timeoutHandle: unknown = null
  private intervalHandle: unknown = null
  private generation = 0
  private disposed = false
  private state: ClipboardGuardState

  constructor(
    clipboard: ClipboardAdapter,
    timers: TimerAdapter = defaultTimerAdapter,
    options: ClipboardGuardOptions = {}
  ) {
    this.clipboard = clipboard
    this.timers = timers
    this.defaultTimeoutSeconds = Math.max(
      0,
      Math.floor(options.defaultTimeoutSeconds ?? DEFAULT_CLIPBOARD_TIMEOUT_SECONDS)
    )
    this.onStateChange = options.onStateChange
    this.state = {
      active: false,
      remainingSeconds: 0,
      timeoutSeconds: this.defaultTimeoutSeconds,
      lastCleared: false
    }
  }

  getState(): ClipboardGuardState {
    return { ...this.state }
  }

  private setState(next: ClipboardGuardState): void {
    this.state = next
    this.onStateChange?.({ ...next })
  }

  private clearHandles(): void {
    if (this.timeoutHandle !== null) {
      this.timers.clearTimeout(this.timeoutHandle)
      this.timeoutHandle = null
    }
    if (this.intervalHandle !== null) {
      this.timers.clearInterval(this.intervalHandle)
      this.intervalHandle = null
    }
  }

  async copy(secret: string, timeoutSeconds: number = this.defaultTimeoutSeconds): Promise<void> {
    if (this.disposed) {
      return
    }
    this.cancel()
    const currentGeneration = this.generation
    const effectiveTimeout = Math.max(0, Math.floor(timeoutSeconds))

    await this.clipboard.writeText(secret)
    if (this.disposed || currentGeneration !== this.generation) {
      return
    }

    if (effectiveTimeout === 0) {
      this.setState({
        active: false,
        remainingSeconds: 0,
        timeoutSeconds: 0,
        lastCleared: false
      })
      return
    }

    const digest = await computeSha256Hex(secret)
    if (this.disposed || currentGeneration !== this.generation) {
      return
    }

    this.expectedDigest = digest
    this.setState({
      active: true,
      remainingSeconds: effectiveTimeout,
      timeoutSeconds: effectiveTimeout,
      lastCleared: false
    })

    this.intervalHandle = this.timers.setInterval(() => {
      if (this.disposed || currentGeneration !== this.generation || !this.state.active) {
        return
      }
      const nextRemaining = Math.max(0, this.state.remainingSeconds - 1)
      this.setState({
        ...this.state,
        remainingSeconds: nextRemaining
      })
    }, 1000)

    this.timeoutHandle = this.timers.setTimeout(() => {
      void this.clearIfUnchanged(currentGeneration)
    }, effectiveTimeout * 1000)
  }

  private async clearIfUnchanged(expectedGeneration: number): Promise<boolean> {
    const targetDigest = this.expectedDigest
    if (this.disposed || expectedGeneration !== this.generation || targetDigest === null) {
      return false
    }

    this.clearHandles()
    this.expectedDigest = null

    let cleared = false
    try {
      const currentClipboard = await this.clipboard.readText()
      if (this.disposed || expectedGeneration !== this.generation) {
        return false
      }
      const currentDigest = await computeSha256Hex(currentClipboard)
      if (this.disposed || expectedGeneration !== this.generation) {
        return false
      }
      if (currentDigest === targetDigest) {
        await this.clipboard.writeText('')
        cleared = true
      }
    } catch {
      cleared = false
    }

    if (!this.disposed && expectedGeneration === this.generation) {
      this.setState({
        active: false,
        remainingSeconds: 0,
        timeoutSeconds: this.state.timeoutSeconds,
        lastCleared: cleared
      })
    }
    return cleared
  }

  cancel(): void {
    this.generation += 1
    this.clearHandles()
    this.expectedDigest = null
    if (this.state.active) {
      this.setState({
        active: false,
        remainingSeconds: 0,
        timeoutSeconds: this.state.timeoutSeconds,
        lastCleared: false
      })
    }
  }

  dispose(): void {
    this.disposed = true
    this.cancel()
  }
}
