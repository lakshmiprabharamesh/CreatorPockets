import type {
  ModelLoadProgress,
  TranscriptionDevice,
  TranscriptionProgress,
  TranscriptionResult,
  WhisperModelId,
  WorkerRequest,
  WorkerResponse,
} from './types'

let sharedWorker: Worker | null = null
let activeJobId: string | null = null
let jobCounter = 0

function getOrCreateWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL('./whisper.worker.ts', import.meta.url),
      { type: 'module' },
    )
  }
  return sharedWorker
}

export function formatTranscriptionError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const lower = raw.toLowerCase()

  if (
    lower.includes('out of memory') ||
    lower.includes('oom') ||
    lower.includes('cannot allocate') ||
    lower.includes('allocation failed')
  ) {
    return 'Not enough browser memory for this model or recording. Try switching to Whisper Tiny (Fastest) or using a shorter clip.'
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('404') ||
    lower.includes('503')
  ) {
    return 'Could not download the Whisper model files. Check your internet connection and try again.'
  }

  if (lower.includes('webgpu') || lower.includes('adapter')) {
    return 'WebGPU could not start on this device. Retry to use the WASM fallback, or switch to Whisper Tiny.'
  }

  return raw || 'Transcription failed unexpectedly. Please try again.'
}

export function terminateTranscriptionWorker(): void {
  activeJobId = null
  if (sharedWorker) {
    sharedWorker.terminate()
    sharedWorker = null
  }
}

export interface RunTranscriptionOptions {
  audioData: Float32Array
  durationSeconds: number
  modelId: WhisperModelId
  language: string
  signal?: AbortSignal
  onLoadProgress?: (progress: ModelLoadProgress) => void
  onDeviceSelected?: (device: TranscriptionDevice) => void
  onTranscribeProgress?: (progress: TranscriptionProgress) => void
}

/**
 * Run Whisper transcription inside a shared Web Worker.
 * Reuses the loaded model across jobs in the same session, and cleanly
 * terminates the worker if cancelled so heavy inference stops immediately.
 */
export function runTranscription(
  options: RunTranscriptionOptions,
): Promise<TranscriptionResult> {
  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Transcription cancelled.', 'AbortError'))
  }

  const worker = getOrCreateWorker()
  jobCounter += 1
  const jobId = `job-${jobCounter}`
  activeJobId = jobId

  return new Promise<TranscriptionResult>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', handleMessage)
      worker.removeEventListener('error', handleError)
      options.signal?.removeEventListener('abort', handleAbort)
      if (activeJobId === jobId) activeJobId = null
    }

    const handleAbort = () => {
      cleanup()
      // Terminate worker to immediately stop in-flight WASM/WebGPU compute
      // (Downloaded model files remain safely cached in the browser Cache API.)
      terminateTranscriptionWorker()
      reject(new DOMException('Transcription cancelled.', 'AbortError'))
    }

    const handleError = (event: ErrorEvent) => {
      cleanup()
      terminateTranscriptionWorker()
      reject(new Error(event.message || 'The transcription worker encountered an unexpected error.'))
    }

    const handleMessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data
      if (!msg || msg.jobId !== jobId) return

      if (msg.type === 'load-progress') {
        options.onLoadProgress?.(msg.progress)
        return
      }
      if (msg.type === 'device-selected') {
        options.onDeviceSelected?.(msg.device)
        return
      }
      if (msg.type === 'transcribe-progress') {
        options.onTranscribeProgress?.(msg.progress)
        return
      }
      if (msg.type === 'result') {
        cleanup()
        resolve(msg.result)
        return
      }
      if (msg.type === 'error') {
        cleanup()
        reject(new Error(msg.message))
      }
    }

    worker.addEventListener('message', handleMessage)
    worker.addEventListener('error', handleError)
    options.signal?.addEventListener('abort', handleAbort, { once: true })

    // Clone buffer so transferring it to the worker does not detach the caller's decoded copy
    const transferCopy = new Float32Array(options.audioData)
    const request: WorkerRequest = {
      type: 'transcribe',
      jobId,
      audioData: transferCopy,
      durationSeconds: options.durationSeconds,
      modelId: options.modelId,
      language: options.language,
    }
    worker.postMessage(request, [transferCopy.buffer])
  })
}
