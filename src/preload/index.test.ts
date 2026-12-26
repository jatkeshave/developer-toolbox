import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS, PASSWORD_CHANNELS, type PreloadApi } from '@shared/ipc'

const { mockExposeInMainWorld, mockInvoke, mockSend, mockOn, mockRemoveListener, mockElectronAPI } =
  vi.hoisted(() => ({
    mockExposeInMainWorld: vi.fn(),
    mockInvoke: vi.fn(),
    mockSend: vi.fn(),
    mockOn: vi.fn(),
    mockRemoveListener: vi.fn(),
    mockElectronAPI: {
      ipcRenderer: { send: vi.fn() },
      webFrame: { setZoomFactor: vi.fn() },
      process: { versions: { node: '26.0.0' } }
    }
  }))

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: mockExposeInMainWorld
  },
  ipcRenderer: {
    invoke: mockInvoke,
    send: mockSend,
    on: mockOn,
    removeListener: mockRemoveListener
  }
}))

vi.mock('@electron-toolkit/preload', () => ({
  electronAPI: mockElectronAPI
}))

describe('preload index', () => {
  let exposed: Record<string, unknown>
  let api: PreloadApi

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    exposed = {}
    mockExposeInMainWorld.mockImplementation((key: string, value: unknown) => {
      exposed[key] = value
    })

    await import('./index')
    api = exposed.api as PreloadApi
  })

  it('exposes electronAPI and typed api via contextBridge.exposeInMainWorld', () => {
    expect(mockExposeInMainWorld).toHaveBeenCalledTimes(2)
    expect(exposed.electron).toBe(mockElectronAPI)
    expect(typeof api.invoke).toBe('function')
    expect(typeof api.send).toBe('function')
    expect(typeof api.on).toBe('function')
  })

  it('forwards allowed invoke channels and rejects disallowed channels', async () => {
    const versions = { electron: '44.0.0', chrome: '136.0.0', node: '26.0.0' }
    mockInvoke.mockResolvedValueOnce(versions)

    const result = await api.invoke(IPC_CHANNELS.APP_GET_VERSIONS)
    expect(mockInvoke).toHaveBeenCalledWith(IPC_CHANNELS.APP_GET_VERSIONS)
    expect(result).toEqual(versions)

    expect(() =>
      api.invoke('app:disallowed' as unknown as typeof IPC_CHANNELS.APP_GET_VERSIONS)
    ).toThrow('Disallowed IPC channel: app:disallowed')
    expect(mockInvoke).toHaveBeenCalledTimes(1)
  })

  it('forwards allowed send channels and rejects disallowed channels', () => {
    api.send(IPC_CHANNELS.APP_PING)
    api.send(IPC_CHANNELS.APP_EXIT)
    expect(mockSend).toHaveBeenNthCalledWith(1, IPC_CHANNELS.APP_PING)
    expect(mockSend).toHaveBeenNthCalledWith(2, IPC_CHANNELS.APP_EXIT)

    expect(() => api.send('evil:send' as unknown as typeof IPC_CHANNELS.APP_PING)).toThrow(
      'Disallowed IPC channel: evil:send'
    )
    expect(mockSend).toHaveBeenCalledTimes(2)
  })

  it('subscribes to allowed event channels, forwards payload without IpcRendererEvent, and unsubscribes', () => {
    const listener = vi.fn()
    const unsubscribe = api.on(IPC_CHANNELS.APP_STATUS_CHANGED, listener)

    expect(mockOn).toHaveBeenCalledTimes(1)
    const [registeredChannel, wrappedHandler] = mockOn.mock.calls[0] as [
      string,
      (event: unknown, payload: unknown) => void
    ]
    expect(registeredChannel).toBe(IPC_CHANNELS.APP_STATUS_CHANGED)

    const payload = { status: 'ready' as const, message: 'ok' }
    wrappedHandler({ sender: {} }, payload)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(payload)

    unsubscribe()
    expect(mockRemoveListener).toHaveBeenCalledTimes(1)
    expect(mockRemoveListener).toHaveBeenCalledWith(IPC_CHANNELS.APP_STATUS_CHANGED, wrappedHandler)

    expect(() =>
      api.on('evil:event' as unknown as typeof IPC_CHANNELS.APP_STATUS_CHANGED, listener)
    ).toThrow('Disallowed IPC channel: evil:event')
  })

  it('allowlists all PASSWORD_CHANNELS and forwards PASSWORD_CHECK_BREACH', async () => {
    const breachResult = { ok: true as const, prefix: '5BAA6', entries: { AAAA: 1 } }
    mockInvoke.mockResolvedValue(breachResult)

    const result = await api.invoke(PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH, '5BAA6')
    expect(mockInvoke).toHaveBeenCalledWith(PASSWORD_CHANNELS.PASSWORD_CHECK_BREACH, '5BAA6')
    expect(result).toEqual(breachResult)

    for (const channel of Object.values(PASSWORD_CHANNELS)) {
      expect(Object.values(IPC_CHANNELS)).toContain(channel)
      expect(() =>
        api.invoke(channel as typeof PASSWORD_CHANNELS.PASSWORD_VAULT_STATUS)
      ).not.toThrow()
    }
  })
})
