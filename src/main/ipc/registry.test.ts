import type { IpcMainEvent, IpcMainInvokeEvent, WebContents, WebFrameMain } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '@shared/ipc'
import { createIpcRegistry } from './registry'

type HandleListener = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
type SendListener = (event: IpcMainEvent, ...args: unknown[]) => void

const { handleListeners, sendListeners, mockIpcMain } = vi.hoisted(() => {
  const handleMap = new Map<string, HandleListener>()
  const sendMap = new Map<string, Set<SendListener>>()

  return {
    handleListeners: handleMap,
    sendListeners: sendMap,
    mockIpcMain: {
      handle: vi.fn((channel: string, listener: HandleListener): void => {
        handleMap.set(channel, listener)
      }),
      removeHandler: vi.fn((channel: string): void => {
        handleMap.delete(channel)
      }),
      on: vi.fn((channel: string, listener: SendListener): void => {
        const listeners = sendMap.get(channel) ?? new Set<SendListener>()
        listeners.add(listener)
        sendMap.set(channel, listeners)
      }),
      removeListener: vi.fn((channel: string, listener: SendListener): void => {
        sendMap.get(channel)?.delete(listener)
      })
    }
  }
})

vi.mock('electron', () => ({
  ipcMain: mockIpcMain
}))

function createInvokeEvent(frameUrl: string | null): IpcMainInvokeEvent {
  return {
    senderFrame: frameUrl === null ? null : ({ url: frameUrl } as WebFrameMain)
  } as IpcMainInvokeEvent
}

function createSendEvent(frameUrl: string | null): IpcMainEvent {
  return {
    senderFrame: frameUrl === null ? null : ({ url: frameUrl } as WebFrameMain)
  } as IpcMainEvent
}

function createWebContents(destroyed = false): {
  target: WebContents
  send: ReturnType<typeof vi.fn>
} {
  const send = vi.fn()
  const target = {
    isDestroyed: (): boolean => destroyed,
    send
  } as unknown as WebContents
  return { target, send }
}

describe('createIpcRegistry', () => {
  beforeEach(() => {
    handleListeners.clear()
    sendListeners.clear()
    vi.clearAllMocks()
    vi.stubEnv('ELECTRON_RENDERER_URL', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('rejects duplicate handle registrations on the same channel', () => {
    const { registrar } = createIpcRegistry()

    registrar.handle(IPC_CHANNELS.APP_GET_VERSIONS, () => ({
      electron: '1',
      chrome: '2',
      node: '3'
    }))

    expect(() =>
      registrar.handle(IPC_CHANNELS.APP_GET_VERSIONS, () => ({
        electron: '1',
        chrome: '2',
        node: '3'
      }))
    ).toThrow(`Duplicate ipcMain.handle registration: ${IPC_CHANNELS.APP_GET_VERSIONS}`)
  })

  it('allows file:// and ELECTRON_RENDERER_URL origins while blocking null and untrusted origins', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
    const { registrar } = createIpcRegistry()
    const pingSpy = vi.fn()

    registrar.handle(IPC_CHANNELS.APP_GET_VERSIONS, () => ({
      electron: '44',
      chrome: '136',
      node: '22'
    }))
    registrar.on(IPC_CHANNELS.APP_PING, pingSpy)

    const registeredHandle = handleListeners.get(IPC_CHANNELS.APP_GET_VERSIONS)
    const registeredOn = Array.from(sendListeners.get(IPC_CHANNELS.APP_PING) ?? [])[0]

    expect(registeredHandle).toBeDefined()
    expect(registeredOn).toBeDefined()

    await expect(registeredHandle!(createInvokeEvent('file:///app/index.html'))).resolves.toEqual({
      electron: '44',
      chrome: '136',
      node: '22'
    })

    await expect(
      registeredHandle!(createInvokeEvent('http://localhost:5173/index.html'))
    ).resolves.toEqual({
      electron: '44',
      chrome: '136',
      node: '22'
    })

    await expect(registeredHandle!(createInvokeEvent(null))).rejects.toThrow(
      'Blocked IPC call from destroyed frame'
    )
    await expect(registeredHandle!(createInvokeEvent('https://evil.example/page'))).rejects.toThrow(
      'Untrusted IPC sender origin: https://evil.example'
    )
    await expect(
      registeredHandle!(createInvokeEvent('http://localhost:51730/page'))
    ).rejects.toThrow('Untrusted IPC sender origin: http://localhost:51730')

    registeredOn!(createSendEvent('file:///app/index.html'))
    registeredOn!(createSendEvent('http://localhost:5173/'))
    expect(pingSpy).toHaveBeenCalledTimes(2)

    expect(() => registeredOn!(createSendEvent(null))).toThrow(
      'Blocked IPC call from destroyed frame'
    )
    expect(() => registeredOn!(createSendEvent('https://evil.example/page'))).toThrow(
      'Untrusted IPC sender origin: https://evil.example'
    )
    expect(pingSpy).toHaveBeenCalledTimes(2)
  })

  it('emits only when target WebContents is not destroyed', () => {
    const { registrar } = createIpcRegistry()
    const live = createWebContents(false)
    const destroyed = createWebContents(true)

    registrar.emit(live.target, IPC_CHANNELS.APP_STATUS_CHANGED, {
      status: 'ready',
      message: 'ok'
    })
    registrar.emit(destroyed.target, IPC_CHANNELS.APP_STATUS_CHANGED, {
      status: 'busy'
    })

    expect(live.send).toHaveBeenCalledTimes(1)
    expect(live.send).toHaveBeenCalledWith(IPC_CHANNELS.APP_STATUS_CHANGED, {
      status: 'ready',
      message: 'ok'
    })
    expect(destroyed.send).not.toHaveBeenCalled()
  })

  it('disposes handlers, listeners, and onDispose hooks in reverse order', async () => {
    const { registrar, disposeAll } = createIpcRegistry()
    const order: string[] = []

    registrar.handle(IPC_CHANNELS.APP_GET_VERSIONS, () => ({
      electron: '1',
      chrome: '2',
      node: '3'
    }))
    registrar.on(IPC_CHANNELS.APP_PING, () => {})
    registrar.onDispose(() => {
      order.push('first')
    })
    registrar.onDispose(async () => {
      order.push('second')
    })

    expect(handleListeners.has(IPC_CHANNELS.APP_GET_VERSIONS)).toBe(true)
    expect(sendListeners.get(IPC_CHANNELS.APP_PING)?.size).toBe(1)

    await disposeAll()

    expect(order).toEqual(['second', 'first'])
    expect(handleListeners.has(IPC_CHANNELS.APP_GET_VERSIONS)).toBe(false)
    expect(sendListeners.get(IPC_CHANNELS.APP_PING)?.size).toBe(0)

    expect(() =>
      registrar.handle(IPC_CHANNELS.APP_GET_VERSIONS, () => ({
        electron: '1',
        chrome: '2',
        node: '3'
      }))
    ).not.toThrow()
  })
})
