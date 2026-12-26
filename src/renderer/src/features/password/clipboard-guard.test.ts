import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ClipboardGuard,
  DEFAULT_CLIPBOARD_TIMEOUT_SECONDS,
  computeSha256Hex
} from './clipboard-guard'
import type { ClipboardAdapter, TimerAdapter } from './types'

function createFakeClipboard(initial = ''): ClipboardAdapter & { value: string } {
  const adapter = {
    value: initial,
    writeText: vi.fn(async (text: string) => {
      adapter.value = text
    }),
    readText: vi.fn(async () => adapter.value)
  }
  return adapter
}

function createFakeTimers(): TimerAdapter {
  return {
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    setInterval: (cb, ms) => setInterval(cb, ms),
    clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>)
  }
}

describe('ClipboardGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('uses SHA-256 digest and clears clipboard after default 28s when unchanged', async () => {
    expect(DEFAULT_CLIPBOARD_TIMEOUT_SECONDS).toBe(28)
    expect(await computeSha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    )

    const clipboard = createFakeClipboard()
    const states: number[] = []
    const guard = new ClipboardGuard(clipboard, createFakeTimers(), {
      onStateChange: (state) => {
        if (state.active) {
          states.push(state.remainingSeconds)
        }
      }
    })

    await guard.copy('my-super-secret-value')
    expect(clipboard.value).toBe('my-super-secret-value')
    expect(guard.getState()).toMatchObject({
      active: true,
      remainingSeconds: 28,
      timeoutSeconds: 28
    })

    await vi.advanceTimersByTimeAsync(1000)
    expect(guard.getState().remainingSeconds).toBe(27)
    expect(states[0]).toBe(28)

    await vi.advanceTimersByTimeAsync(27_000)
    expect(clipboard.value).toBe('')
    expect(guard.getState()).toMatchObject({
      active: false,
      remainingSeconds: 0,
      lastCleared: true
    })
  })

  it('preserves clipboard contents when user copied something else before timeout', async () => {
    const clipboard = createFakeClipboard()
    const guard = new ClipboardGuard(clipboard, createFakeTimers(), { defaultTimeoutSeconds: 15 })

    await guard.copy('original-secret')
    clipboard.value = 'user-new-clipboard-text'

    await vi.advanceTimersByTimeAsync(15_000)
    expect(clipboard.value).toBe('user-new-clipboard-text')
    expect(guard.getState()).toMatchObject({ active: false, lastCleared: false })
  })

  it('disables auto-clear when timeout is 0', async () => {
    const clipboard = createFakeClipboard()
    const guard = new ClipboardGuard(clipboard, createFakeTimers())

    await guard.copy('keep-me', 0)
    expect(clipboard.value).toBe('keep-me')
    expect(guard.getState()).toMatchObject({ active: false, timeoutSeconds: 0 })

    await vi.advanceTimersByTimeAsync(60_000)
    expect(clipboard.value).toBe('keep-me')
  })

  it('cancels pending clear and stops further actions on dispose', async () => {
    const clipboard = createFakeClipboard()
    const guard = new ClipboardGuard(clipboard, createFakeTimers(), { defaultTimeoutSeconds: 10 })

    await guard.copy('secret-one')
    guard.cancel()
    expect(guard.getState().active).toBe(false)

    await vi.advanceTimersByTimeAsync(15_000)
    expect(clipboard.value).toBe('secret-one')

    await guard.copy('secret-two')
    guard.dispose()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(clipboard.value).toBe('secret-two')

    await guard.copy('ignored-after-dispose')
    expect(clipboard.value).toBe('secret-two')
  })

  it('uses defaultTimerAdapter when no timer adapter is injected', async () => {
    const clipboard = createFakeClipboard()
    const guard = new ClipboardGuard(clipboard, undefined, { defaultTimeoutSeconds: 4 })

    await guard.copy('default-timer-secret')
    await vi.advanceTimersByTimeAsync(1000)
    expect(guard.getState().remainingSeconds).toBe(3)

    await vi.advanceTimersByTimeAsync(3000)
    expect(clipboard.value).toBe('')
    expect(guard.getState()).toMatchObject({ active: false, lastCleared: true })
  })

  it('handles clipboard read failures gracefully on expiry', async () => {
    const clipboard = createFakeClipboard()
    clipboard.readText = vi.fn(async () => {
      throw new Error('Clipboard permission denied')
    })
    const guard = new ClipboardGuard(clipboard, createFakeTimers(), { defaultTimeoutSeconds: 5 })

    await guard.copy('secret')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(guard.getState()).toMatchObject({ active: false, lastCleared: false })
  })
})
