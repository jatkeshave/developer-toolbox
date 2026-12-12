import { describe, expect, it } from 'vitest'
import { DEFAULT_REMOTE_DEBUGGING_PORT, ensureDevRemoteDebuggingPort } from './dev-debug'

describe('dev-debug', () => {
  it('uses 19222 as the default remote debugging port', () => {
    expect(DEFAULT_REMOTE_DEBUGGING_PORT).toBe('19222')
  })

  it('sets REMOTE_DEBUGGING_PORT to 19222 in serve mode when unset', () => {
    const env: NodeJS.ProcessEnv = {}
    const port = ensureDevRemoteDebuggingPort('serve', env)
    expect(port).toBe('19222')
    expect(env.REMOTE_DEBUGGING_PORT).toBe('19222')
  })

  it('sets REMOTE_DEBUGGING_PORT to 19222 in serve mode when blank', () => {
    const env: NodeJS.ProcessEnv = { REMOTE_DEBUGGING_PORT: '   ' }
    const port = ensureDevRemoteDebuggingPort('serve', env)
    expect(port).toBe('19222')
    expect(env.REMOTE_DEBUGGING_PORT).toBe('19222')
  })

  it('preserves an explicit REMOTE_DEBUGGING_PORT in serve mode', () => {
    const env: NodeJS.ProcessEnv = { REMOTE_DEBUGGING_PORT: '19999' }
    const port = ensureDevRemoteDebuggingPort('serve', env)
    expect(port).toBe('19999')
    expect(env.REMOTE_DEBUGGING_PORT).toBe('19999')
  })

  it('does not mutate REMOTE_DEBUGGING_PORT in build mode', () => {
    const env: NodeJS.ProcessEnv = {}
    const port = ensureDevRemoteDebuggingPort('build', env)
    expect(port).toBeUndefined()
    expect(env.REMOTE_DEBUGGING_PORT).toBeUndefined()
  })

  it('clears ELECTRON_RUN_AS_NODE in serve mode', () => {
    const env: NodeJS.ProcessEnv = { ELECTRON_RUN_AS_NODE: '1' }
    ensureDevRemoteDebuggingPort('serve', env)
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined()
  })

  it('does not clear ELECTRON_RUN_AS_NODE in build mode', () => {
    const env: NodeJS.ProcessEnv = { ELECTRON_RUN_AS_NODE: '1' }
    ensureDevRemoteDebuggingPort('build', env)
    expect(env.ELECTRON_RUN_AS_NODE).toBe('1')
  })
})
