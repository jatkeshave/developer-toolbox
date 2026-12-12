import { computeReplacePreview, executeRegex } from './engine'
import type { Pcre2WorkerRequest, Pcre2WorkerResponse } from './pcre2.worker'
import type { RegexExecutionResult, ReplacePreviewResult } from './types'

interface PendingRequest<T> {
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
  timer: ReturnType<typeof setTimeout>
}

let workerInstance: Worker | null = null
let nextRequestId = 1
const pendingRequests = new Map<number, PendingRequest<Pcre2WorkerResponse>>()

function resetWorker(): void {
  if (workerInstance) {
    workerInstance.terminate()
    workerInstance = null
  }
  for (const [, pending] of pendingRequests.entries()) {
    clearTimeout(pending.timer)
    pending.reject(new Error('PCRE2 worker terminated'))
  }
  pendingRequests.clear()
}

function getOrCreateWorker(): Worker | null {
  if (typeof Worker === 'undefined') {
    return null
  }
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./pcre2.worker.ts', import.meta.url), {
        type: 'module'
      })
      workerInstance.onmessage = (event: MessageEvent<Pcre2WorkerResponse>): void => {
        const res = event.data
        const pending = pendingRequests.get(res.requestId)
        if (!pending) return
        clearTimeout(pending.timer)
        pendingRequests.delete(res.requestId)
        pending.resolve(res)
      }
      workerInstance.onerror = (): void => {
        resetWorker()
      }
    } catch {
      workerInstance = null
      return null
    }
  }
  return workerInstance
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

function sendWorkerRequest(
  request: DistributiveOmit<Pcre2WorkerRequest, 'requestId'>,
  timeoutMs: number
): Promise<Pcre2WorkerResponse> {
  const worker = getOrCreateWorker()
  if (!worker) {
    return Promise.reject(new Error('Web Worker unavailable'))
  }

  const requestId = nextRequestId
  nextRequestId += 1

  return new Promise<Pcre2WorkerResponse>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId)
      resetWorker()
      reject(new Error(`PCRE2 execution timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    pendingRequests.set(requestId, { resolve, reject, timer })
    worker.postMessage({ ...request, requestId } as Pcre2WorkerRequest)
  })
}

export function terminatePcre2Worker(): void {
  resetWorker()
}

export async function executePcre2Async(opts: {
  pattern: string
  flags: string
  input: string
  timeoutMs?: number
}): Promise<RegexExecutionResult> {
  const timeoutMs = opts.timeoutMs ?? 2000
  try {
    const response = await sendWorkerRequest(
      {
        type: 'execute',
        pattern: opts.pattern,
        flags: opts.flags,
        input: opts.input
      },
      timeoutMs
    )
    if (response.type === 'execute') {
      return response.result
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message.includes('timed out')) {
      return {
        ok: false,
        error: message,
        durationMs: timeoutMs,
        matches: [],
        groupDefs: [],
        warnings: ['Execution aborted to prevent catastrophic backtracking (ReDoS).'],
        engineUsed: 'pcre2-wasm'
      }
    }
  }

  const fallback = executeRegex({
    pattern: opts.pattern,
    flags: opts.flags,
    input: opts.input,
    engine: 'pcre2'
  })
  return {
    ...fallback,
    engineUsed: 'pcre2-fallback'
  }
}

export async function replacePcre2Async(opts: {
  pattern: string
  flags: string
  input: string
  replacement: string
  timeoutMs?: number
}): Promise<ReplacePreviewResult> {
  const timeoutMs = opts.timeoutMs ?? 2000
  try {
    const response = await sendWorkerRequest(
      {
        type: 'replace',
        pattern: opts.pattern,
        flags: opts.flags,
        input: opts.input,
        replacement: opts.replacement
      },
      timeoutMs
    )
    if (response.type === 'replace') {
      return response.result
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message.includes('timed out')) {
      return {
        ok: false,
        error: message,
        output: opts.input,
        diffLines: []
      }
    }
  }

  return computeReplacePreview({
    pattern: opts.pattern,
    flags: opts.flags,
    input: opts.input,
    replacement: opts.replacement,
    engine: 'pcre2'
  })
}
