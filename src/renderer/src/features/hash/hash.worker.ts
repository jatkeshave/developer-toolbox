import { computeBlobHashes, computeBytesHashes } from './hash-engine'
import type { HashComputeOptions, HashDigestEntry } from './types'

export type HashWorkerRequest =
  | {
      type: 'hash-bytes'
      requestId: number
      algorithmIds: string[]
      bytes: Uint8Array
      options?: HashComputeOptions
    }
  | {
      type: 'hash-file'
      requestId: number
      algorithmIds: string[]
      file: Blob
      options?: HashComputeOptions
      chunkSize?: number
    }
  | {
      type: 'cancel'
      requestId: number
    }

export type HashWorkerResponse =
  | {
      type: 'progress'
      requestId: number
      bytesProcessed: number
      totalBytes: number
    }
  | {
      type: 'partial-result'
      requestId: number
      digests: Record<string, HashDigestEntry>
    }
  | {
      type: 'result'
      requestId: number
      digests: Record<string, HashDigestEntry>
      durationMs: number
    }
  | {
      type: 'cancelled'
      requestId: number
    }
  | {
      type: 'error'
      requestId: number
      error: string
    }

const activeRequests = new Set<number>()
const cancelledRequests = new Set<number>()

function postWorkerMessage(message: HashWorkerResponse): void {
  self.postMessage(message)
}

async function handleHashBytes(
  req: Extract<HashWorkerRequest, { type: 'hash-bytes' }>
): Promise<void> {
  const startedAt = performance.now()
  activeRequests.add(req.requestId)

  try {
    const digests = await computeBytesHashes(req.algorithmIds, req.bytes, req.options, {
      shouldAbort: () => cancelledRequests.has(req.requestId),
      onPartialResult: (partialDigests) => {
        if (!cancelledRequests.has(req.requestId)) {
          postWorkerMessage({
            type: 'partial-result',
            requestId: req.requestId,
            digests: partialDigests
          })
        }
      }
    })

    if (cancelledRequests.has(req.requestId)) {
      postWorkerMessage({
        type: 'cancelled',
        requestId: req.requestId
      })
      return
    }

    const durationMs = Number(Math.max(0.1, performance.now() - startedAt).toFixed(2))
    postWorkerMessage({
      type: 'result',
      requestId: req.requestId,
      digests,
      durationMs
    })
  } catch (err) {
    postWorkerMessage({
      type: 'error',
      requestId: req.requestId,
      error: err instanceof Error ? err.message : 'Hash computation failed'
    })
  } finally {
    activeRequests.delete(req.requestId)
    cancelledRequests.delete(req.requestId)
  }
}

async function handleHashFile(
  req: Extract<HashWorkerRequest, { type: 'hash-file' }>
): Promise<void> {
  const startedAt = performance.now()
  activeRequests.add(req.requestId)

  try {
    const digests = await computeBlobHashes(req.algorithmIds, req.file, req.options, {
      chunkSize: req.chunkSize,
      shouldAbort: () => cancelledRequests.has(req.requestId),
      onProgress: (bytesProcessed, totalBytes) => {
        if (!cancelledRequests.has(req.requestId)) {
          postWorkerMessage({
            type: 'progress',
            requestId: req.requestId,
            bytesProcessed,
            totalBytes
          })
        }
      },
      onPartialResult: (partialDigests) => {
        if (!cancelledRequests.has(req.requestId)) {
          postWorkerMessage({
            type: 'partial-result',
            requestId: req.requestId,
            digests: partialDigests
          })
        }
      }
    })

    if (cancelledRequests.has(req.requestId)) {
      postWorkerMessage({
        type: 'cancelled',
        requestId: req.requestId
      })
      return
    }

    const durationMs = Number(Math.max(0.1, performance.now() - startedAt).toFixed(2))
    postWorkerMessage({
      type: 'result',
      requestId: req.requestId,
      digests,
      durationMs
    })
  } catch (err) {
    postWorkerMessage({
      type: 'error',
      requestId: req.requestId,
      error: err instanceof Error ? err.message : 'File hash computation failed'
    })
  } finally {
    activeRequests.delete(req.requestId)
    cancelledRequests.delete(req.requestId)
  }
}

if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<HashWorkerRequest>): void => {
    const req = event.data
    if (req.type === 'cancel') {
      if (activeRequests.has(req.requestId)) {
        cancelledRequests.add(req.requestId)
      }
      return
    }

    if (req.type === 'hash-bytes') {
      void handleHashBytes(req)
    } else if (req.type === 'hash-file') {
      void handleHashFile(req)
    }
  }
}
