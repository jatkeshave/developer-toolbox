import { getHashAlgorithmById } from './algorithms'
import type { HashAlgorithm, HashComputeOptions, HashDigestEntry, StreamingHasher } from './types'

export const DEFAULT_STREAM_CHUNK_BYTES = 2 * 1024 * 1024
export const MAX_KDF_FILE_BYTES = 1024 * 1024

const HMAC_SKIPPED_REASON = 'HMAC is not supported for this algorithm'
const KDF_SIZE_SKIPPED_REASON = 'Password KDFs run on text or files up to 1 MB'

export interface ComputeBytesHooks {
  shouldAbort?: () => boolean
  onPartialResult?: (entries: Record<string, HashDigestEntry>) => void
}

export interface ComputeBlobHooks {
  chunkSize?: number
  shouldAbort?: () => boolean
  onProgress?: (bytesProcessed: number, totalBytes: number) => void
  onPartialResult?: (entries: Record<string, HashDigestEntry>) => void
}

interface PartitionedAlgorithms {
  skipped: Record<string, HashDigestEntry>
  streaming: HashAlgorithm[]
  kdf: HashAlgorithm[]
}

function partitionAlgorithms(
  algorithmIds: readonly string[],
  options?: HashComputeOptions
): PartitionedAlgorithms {
  const skipped: Record<string, HashDigestEntry> = {}
  const streaming: HashAlgorithm[] = []
  const kdf: HashAlgorithm[] = []
  const seen = new Set<string>()

  for (const id of algorithmIds) {
    const algo = getHashAlgorithmById(id)
    if (seen.has(algo.id)) {
      continue
    }
    seen.add(algo.id)

    if (options?.hmacEnabled && !algo.supportsHmac) {
      skipped[algo.id] = {
        algorithmId: algo.id,
        hex: '',
        hmacApplied: false,
        skippedReason: HMAC_SKIPPED_REASON
      }
      continue
    }

    if (algo.executionKind === 'streaming') {
      streaming.push(algo)
    } else {
      kdf.push(algo)
    }
  }

  return { skipped, streaming, kdf }
}

async function createStreamingHashers(
  algorithms: readonly HashAlgorithm[],
  options?: HashComputeOptions
): Promise<Array<{ algo: HashAlgorithm; hasher: StreamingHasher }>> {
  return Promise.all(
    algorithms.map(async (algo) => {
      if (!algo.createHasher) {
        throw new Error(`Streaming algorithm ${algo.id} is missing createHasher`)
      }
      const hasher = await algo.createHasher(options)
      return { algo, hasher }
    })
  )
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

async function runKdfAlgorithms(
  kdfAlgorithms: readonly HashAlgorithm[],
  data: Uint8Array,
  options: HashComputeOptions | undefined,
  results: Record<string, HashDigestEntry>,
  shouldAbort?: () => boolean
): Promise<void> {
  for (let i = 0; i < kdfAlgorithms.length; i += 1) {
    if (shouldAbort?.()) {
      return
    }
    if (i > 0) {
      await yieldToEventLoop()
      if (shouldAbort?.()) {
        return
      }
    }

    const algo = kdfAlgorithms[i]
    if (!algo.computeKdf) {
      throw new Error(`KDF algorithm ${algo.id} is missing computeKdf`)
    }
    const kdfResult = await algo.computeKdf(data, options)
    if (shouldAbort?.()) {
      return
    }

    results[algo.id] = {
      algorithmId: algo.id,
      hex: kdfResult.hex,
      encoded: kdfResult.encoded,
      hmacApplied: false,
      note: kdfResult.note
    }
  }
}

export async function computeBytesHashes(
  algorithmIds: readonly string[],
  data: Uint8Array,
  options?: HashComputeOptions,
  hooks?: ComputeBytesHooks
): Promise<Record<string, HashDigestEntry>> {
  if (hooks?.shouldAbort?.()) {
    return {}
  }

  const { skipped, streaming, kdf } = partitionAlgorithms(algorithmIds, options)
  const results: Record<string, HashDigestEntry> = { ...skipped }

  if (streaming.length > 0) {
    const activeHashers = await createStreamingHashers(streaming, options)
    if (hooks?.shouldAbort?.()) {
      return {}
    }

    if (data.byteLength > 0) {
      for (let offset = 0; offset < data.byteLength; offset += DEFAULT_STREAM_CHUNK_BYTES) {
        if (hooks?.shouldAbort?.()) {
          return {}
        }
        const end = Math.min(data.byteLength, offset + DEFAULT_STREAM_CHUNK_BYTES)
        const slice = offset === 0 && end === data.byteLength ? data : data.subarray(offset, end)
        for (const item of activeHashers) {
          item.hasher.update(slice)
        }
      }
    }

    if (hooks?.shouldAbort?.()) {
      return {}
    }

    const streamingResults: Record<string, HashDigestEntry> = { ...skipped }
    for (const { algo, hasher } of activeHashers) {
      streamingResults[algo.id] = {
        algorithmId: algo.id,
        hex: hasher.digestHex(),
        hmacApplied: hasher.hmacApplied
      }
    }

    Object.assign(results, streamingResults)
    hooks?.onPartialResult?.({ ...streamingResults })
  } else if (Object.keys(skipped).length > 0 && kdf.length > 0) {
    hooks?.onPartialResult?.({ ...skipped })
  }

  if (kdf.length > 0) {
    await runKdfAlgorithms(kdf, data, options, results, hooks?.shouldAbort)
  }

  return results
}

export async function computeBlobHashes(
  algorithmIds: readonly string[],
  blob: Blob,
  options?: HashComputeOptions,
  hooks?: ComputeBlobHooks
): Promise<Record<string, HashDigestEntry>> {
  if (hooks?.shouldAbort?.()) {
    return {}
  }

  const { skipped, streaming, kdf } = partitionAlgorithms(algorithmIds, options)
  const results: Record<string, HashDigestEntry> = { ...skipped }
  const chunkSize = Math.max(1, Math.floor(hooks?.chunkSize ?? DEFAULT_STREAM_CHUNK_BYTES))
  const totalBytes = blob.size

  if (streaming.length > 0) {
    const activeHashers = await createStreamingHashers(streaming, options)
    if (hooks?.shouldAbort?.()) {
      return {}
    }

    if (totalBytes === 0) {
      hooks?.onProgress?.(0, 0)
    } else {
      let offset = 0
      while (offset < totalBytes) {
        if (hooks?.shouldAbort?.()) {
          return {}
        }
        const end = Math.min(totalBytes, offset + chunkSize)
        const buffer = await blob.slice(offset, end).arrayBuffer()
        if (hooks?.shouldAbort?.()) {
          return {}
        }
        const chunk = new Uint8Array(buffer)
        for (const item of activeHashers) {
          item.hasher.update(chunk)
        }
        offset = end
        hooks?.onProgress?.(offset, totalBytes)
      }
    }

    if (hooks?.shouldAbort?.()) {
      return {}
    }

    const streamingResults: Record<string, HashDigestEntry> = { ...skipped }
    for (const { algo, hasher } of activeHashers) {
      streamingResults[algo.id] = {
        algorithmId: algo.id,
        hex: hasher.digestHex(),
        hmacApplied: hasher.hmacApplied
      }
    }

    Object.assign(results, streamingResults)
    hooks?.onPartialResult?.({ ...streamingResults })
  } else if (Object.keys(skipped).length > 0 && kdf.length > 0) {
    hooks?.onPartialResult?.({ ...skipped })
  }

  if (kdf.length > 0) {
    if (hooks?.shouldAbort?.()) {
      return results
    }

    if (totalBytes > MAX_KDF_FILE_BYTES) {
      if (streaming.length === 0) {
        hooks?.onProgress?.(totalBytes, totalBytes)
      }
      for (const algo of kdf) {
        if (hooks?.shouldAbort?.()) {
          return results
        }
        results[algo.id] = {
          algorithmId: algo.id,
          hex: '',
          hmacApplied: false,
          skippedReason: KDF_SIZE_SKIPPED_REASON
        }
      }
    } else {
      const buffer = await blob.arrayBuffer()
      if (hooks?.shouldAbort?.()) {
        return results
      }
      if (streaming.length === 0) {
        hooks?.onProgress?.(totalBytes, totalBytes)
      }
      const data = new Uint8Array(buffer)
      await runKdfAlgorithms(kdf, data, options, results, hooks?.shouldAbort)
    }
  }

  return results
}
