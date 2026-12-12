import { encodeInputBytes } from './algorithms'
import { getCachedDigests, getSourceCacheId, setCachedDigests } from './hash-cache'
import { computeBlobHashes, computeBytesHashes } from './hash-engine'
import type { HashWorkerRequest, HashWorkerResponse } from './hash.worker'
import type { HashComputeOptions, HashDigestEntry, HashSourceDescriptor } from './types'

export interface RunHashRequest {
  source: HashSourceDescriptor
  algorithmIds: readonly string[]
  options?: HashComputeOptions
  onProgress?: (bytesProcessed: number, totalBytes: number) => void
  onPartialDigests?: (digests: Record<string, HashDigestEntry>) => void
}

export interface RunHashResult {
  digests: Record<string, HashDigestEntry>
  durationMs: number
  fromCache: boolean
  cancelled?: boolean
  error?: string
}

interface ActivePendingRequest {
  requestId: number
  cancel: () => void
  handleMessage: (res: HashWorkerResponse) => void
  handleError: (errorMessage: string) => void
}

let workerInstance: Worker | null = null
let nextRequestId = 1
const pendingRequests = new Map<number, ActivePendingRequest>()
const activeFallbackCancels = new Map<number, () => void>()

function cancelAllInFlightRequests(): void {
  for (const pending of Array.from(pendingRequests.values())) {
    pending.cancel()
  }
  for (const cancelFallback of Array.from(activeFallbackCancels.values())) {
    cancelFallback()
  }
}

function resetWorker(errorMessage?: string): void {
  if (workerInstance) {
    workerInstance.terminate()
    workerInstance = null
  }
  for (const pending of Array.from(pendingRequests.values())) {
    if (errorMessage) {
      pending.handleError(errorMessage)
    } else {
      pending.cancel()
    }
  }
  pendingRequests.clear()
}

function getOrCreateWorker(): Worker | null {
  if (typeof Worker === 'undefined') {
    return null
  }
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./hash.worker.ts', import.meta.url), {
        type: 'module'
      })
      workerInstance.onmessage = (event: MessageEvent<HashWorkerResponse>): void => {
        const res = event.data
        const pending = pendingRequests.get(res.requestId)
        if (!pending) {
          return
        }
        pending.handleMessage(res)
      }
      workerInstance.onerror = (): void => {
        resetWorker('Hash worker encountered an unexpected error')
      }
    } catch {
      workerInstance = null
      return null
    }
  }
  return workerInstance
}

export function terminateHashWorker(): void {
  cancelAllInFlightRequests()
  resetWorker()
}

export function runHashCalculation(req: RunHashRequest): {
  requestId: number
  promise: Promise<RunHashResult>
  cancel: () => void
} {
  cancelAllInFlightRequests()

  const requestId = nextRequestId
  nextRequestId += 1

  if (req.algorithmIds.length === 0) {
    return {
      requestId,
      promise: Promise.resolve({ digests: {}, durationMs: 0, fromCache: true }),
      cancel: () => undefined
    }
  }

  let decodedBytes: Uint8Array | null = null
  if (req.source.kind === 'text') {
    if (req.source.text === '') {
      return {
        requestId,
        promise: Promise.resolve({ digests: {}, durationMs: 0, fromCache: true }),
        cancel: () => undefined
      }
    }
    const decoded = encodeInputBytes(req.source.text, req.source.encoding)
    if (!decoded.ok) {
      return {
        requestId,
        promise: Promise.resolve({
          digests: {},
          durationMs: 0,
          fromCache: true,
          error: decoded.error
        }),
        cancel: () => undefined
      }
    }
    decodedBytes = decoded.bytes
  }

  const sourceId = getSourceCacheId(req.source)
  const { cached, missingIds } = getCachedDigests(req.algorithmIds, sourceId, req.options)
  const mergedDigests: Record<string, HashDigestEntry> = { ...cached }

  if (Object.keys(cached).length > 0) {
    req.onPartialDigests?.({ ...cached })
  }

  if (missingIds.length === 0) {
    return {
      requestId,
      promise: Promise.resolve({
        digests: mergedDigests,
        durationMs: 0,
        fromCache: true
      }),
      cancel: () => undefined
    }
  }

  const worker = getOrCreateWorker()
  if (worker) {
    let settled = false
    let cancelFn = (): void => undefined

    const promise = new Promise<RunHashResult>((resolve) => {
      const finish = (result: RunHashResult): void => {
        if (settled) {
          return
        }
        settled = true
        pendingRequests.delete(requestId)
        resolve(result)
      }

      cancelFn = (): void => {
        if (settled) {
          return
        }
        worker.postMessage({ type: 'cancel', requestId } satisfies HashWorkerRequest)
        finish({
          digests: { ...mergedDigests },
          durationMs: 0,
          fromCache: false,
          cancelled: true
        })
      }

      const pending: ActivePendingRequest = {
        requestId,
        cancel: cancelFn,
        handleError: (errorMessage: string): void => {
          finish({
            digests: { ...mergedDigests },
            durationMs: 0,
            fromCache: false,
            error: errorMessage
          })
        },
        handleMessage: (res: HashWorkerResponse): void => {
          if (settled) {
            return
          }
          if (res.type === 'progress') {
            req.onProgress?.(res.bytesProcessed, res.totalBytes)
            return
          }
          if (res.type === 'partial-result') {
            setCachedDigests(res.digests, sourceId, req.options)
            Object.assign(mergedDigests, res.digests)
            req.onPartialDigests?.({ ...mergedDigests })
            return
          }
          if (res.type === 'result') {
            setCachedDigests(res.digests, sourceId, req.options)
            Object.assign(mergedDigests, res.digests)
            finish({
              digests: { ...mergedDigests },
              durationMs: res.durationMs,
              fromCache: false
            })
            return
          }
          if (res.type === 'cancelled') {
            finish({
              digests: { ...mergedDigests },
              durationMs: 0,
              fromCache: false,
              cancelled: true
            })
            return
          }
          if (res.type === 'error') {
            finish({
              digests: { ...mergedDigests },
              durationMs: 0,
              fromCache: false,
              error: res.error
            })
          }
        }
      }

      pendingRequests.set(requestId, pending)

      if (req.source.kind === 'text' && decodedBytes) {
        worker.postMessage({
          type: 'hash-bytes',
          requestId,
          algorithmIds: missingIds,
          bytes: decodedBytes,
          options: req.options
        } satisfies HashWorkerRequest)
      } else if (req.source.kind === 'file') {
        worker.postMessage({
          type: 'hash-file',
          requestId,
          algorithmIds: missingIds,
          file: req.source.file,
          options: req.options
        } satisfies HashWorkerRequest)
      }
    })

    return {
      requestId,
      promise,
      cancel: cancelFn
    }
  }

  let isCancelled = false
  let settled = false
  const startedAt = performance.now()
  let resolveFallback: (value: RunHashResult) => void = () => undefined

  const finishFallback = (result: RunHashResult): void => {
    if (settled) {
      return
    }
    settled = true
    activeFallbackCancels.delete(requestId)
    resolveFallback(result)
  }

  const cancelFallback = (): void => {
    if (settled) {
      return
    }
    isCancelled = true
    finishFallback({
      digests: { ...mergedDigests },
      durationMs: 0,
      fromCache: false,
      cancelled: true
    })
  }

  activeFallbackCancels.set(requestId, cancelFallback)

  const promise = new Promise<RunHashResult>((resolve) => {
    resolveFallback = resolve

    const runCompute = async (): Promise<void> => {
      try {
        const computed =
          req.source.kind === 'text' && decodedBytes
            ? await computeBytesHashes(missingIds, decodedBytes, req.options, {
                shouldAbort: () => isCancelled,
                onPartialResult: (entries) => {
                  if (isCancelled) {
                    return
                  }
                  setCachedDigests(entries, sourceId, req.options)
                  Object.assign(mergedDigests, entries)
                  req.onPartialDigests?.({ ...mergedDigests })
                }
              })
            : await computeBlobHashes(
                missingIds,
                (req.source as Extract<HashSourceDescriptor, { kind: 'file' }>).file,
                req.options,
                {
                  shouldAbort: () => isCancelled,
                  onProgress: (bytesProcessed, totalBytes) => {
                    if (!isCancelled) {
                      req.onProgress?.(bytesProcessed, totalBytes)
                    }
                  },
                  onPartialResult: (entries) => {
                    if (isCancelled) {
                      return
                    }
                    setCachedDigests(entries, sourceId, req.options)
                    Object.assign(mergedDigests, entries)
                    req.onPartialDigests?.({ ...mergedDigests })
                  }
                }
              )

        if (isCancelled) {
          finishFallback({
            digests: { ...mergedDigests },
            durationMs: 0,
            fromCache: false,
            cancelled: true
          })
          return
        }

        setCachedDigests(computed, sourceId, req.options)
        Object.assign(mergedDigests, computed)
        const durationMs = Number(Math.max(0.1, performance.now() - startedAt).toFixed(2))
        finishFallback({
          digests: { ...mergedDigests },
          durationMs,
          fromCache: false
        })
      } catch (err) {
        finishFallback({
          digests: { ...mergedDigests },
          durationMs: 0,
          fromCache: false,
          error: err instanceof Error ? err.message : 'Hash computation failed'
        })
      }
    }

    void runCompute()
  })

  return {
    requestId,
    promise,
    cancel: cancelFallback
  }
}
