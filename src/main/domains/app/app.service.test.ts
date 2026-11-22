import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppService } from './app.service'

describe('AppService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns runtime versions from process.versions', () => {
    const service = new AppService()

    expect(service.getVersions()).toEqual({
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node
    })
  })

  it('logs pong on ping', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const service = new AppService()

    service.ping()

    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(logSpy).toHaveBeenCalledWith('pong')
  })
})
