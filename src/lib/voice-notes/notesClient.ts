import type { NoteProcessingResult, NoteType } from '../note-processing/index.ts'
import type {
  NoteProcessingProgress,
  NotesWorkerRequest,
  NotesWorkerResponse,
} from './types.ts'

let noteJobCounter = 0

export interface RunNoteProcessingOptions {
  transcript: string
  noteType: NoteType
  timeoutMs: number
  signal?: AbortSignal
  onProgress?: (progress: NoteProcessingProgress) => void
}

export function formatNoteProcessingError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const lower = raw.toLowerCase()
  if (
    lower.includes('out of memory') ||
    lower.includes('oom') ||
    lower.includes('cannot allocate') ||
    lower.includes('allocation failed')
  ) {
    return 'Not enough browser memory to finish notes. Close other tabs or try a shorter transcript.'
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('404') ||
    lower.includes('503')
  ) {
    return 'The MiniLM semantic model could not be loaded from the network. Check your connection and try again; note generation can still fall back to extractive notes.'
  }
  if (lower.includes('worker') && lower.includes('error')) {
    return 'The local note-processing worker stopped unexpectedly. Your transcript is still here — try generating notes again.'
  }
  return raw || 'Note generation failed unexpectedly. Your transcript is still available.'
}

export async function runNoteProcessing(
  options: RunNoteProcessingOptions,
): Promise<NoteProcessingResult> {
  if (!options.transcript.trim()) {
    throw new Error('Add or transcribe some text before generating notes.')
  }
  try {
    return await runWorker(options)
  } catch (error) {
    if (options.signal?.aborted) throw error
    // A blocked WASM call cannot service the worker's own timeout. Restart
    // once in a clean worker without loading the model.
    const reason = error instanceof Error && error.name === 'TimeoutError'
      ? 'Semantic ranking timed out. Notes use keyword ranking instead.'
      : 'The semantic worker stopped. Notes use keyword ranking instead.'
    options.onProgress?.({ phase: 'fallback', message: reason, percent: null })
    return runWorker(options, reason)
  }
}

function runWorker(options: RunNoteProcessingOptions, fallbackReason?: string): Promise<NoteProcessingResult> {
  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Note generation cancelled.', 'AbortError'))
  }

  noteJobCounter += 1
  const jobId = `notes-job-${noteJobCounter}`
  let worker: Worker
  try {
    worker = new Worker(new URL('./notes.worker.ts', import.meta.url), {
      type: 'module',
    })
  } catch (error) {
    return Promise.reject(
      new Error(
        error instanceof Error
          ? error.message
          : 'Could not start the local note-processing worker.',
      ),
    )
  }

  return new Promise<NoteProcessingResult>((resolve, reject) => {
    let settled = false

    const cleanup = (): void => {
      clearTimeout(watchdog)
      worker.removeEventListener('message', handleMessage)
      worker.removeEventListener('error', handleError)
      worker.removeEventListener('messageerror', handleMessageError)
      options.signal?.removeEventListener('abort', handleAbort)
      worker.terminate()
    }

    const finish = (callback: () => void): void => {
      if (settled) return
      settled = true
      cleanup()
      callback()
    }

    const handleAbort = (): void => {
      finish(() => reject(new DOMException('Note generation cancelled.', 'AbortError')))
    }

    const handleError = (event: ErrorEvent): void => {
      finish(() =>
        reject(
          new Error(
            event.message ||
              'The note-processing worker encountered an unexpected error.',
          ),
        ),
      )
    }

    const handleMessageError = (): void => {
      finish(() =>
        reject(new Error('The note-processing worker could not transfer its result.')),
      )
    }

    const handleMessage = (event: MessageEvent<NotesWorkerResponse>): void => {
      const message = event.data
      if (!message || message.jobId !== jobId) return
      if (message.type === 'progress') {
        options.onProgress?.(message.progress)
        return
      }
      if (message.type === 'result') {
        finish(() => resolve(message.result))
        return
      }
      if (message.type === 'error') {
        finish(() => reject(new Error(message.message)))
      }
    }

    const watchdog = setTimeout(() => {
      finish(() => reject(new DOMException('Note generation timed out. Try a shorter transcript.', 'TimeoutError')))
    }, fallbackReason ? 10000 : options.timeoutMs)
    worker.addEventListener('message', handleMessage)
    worker.addEventListener('error', handleError)
    worker.addEventListener('messageerror', handleMessageError)
    options.signal?.addEventListener('abort', handleAbort, { once: true })

    const request: NotesWorkerRequest = {
      type: 'process-notes',
      jobId,
      transcript: options.transcript,
      noteType: options.noteType,
      timeoutMs: options.timeoutMs,
      fallbackReason,
    }
    try {
      worker.postMessage(request)
    } catch (error) {
      finish(() => reject(error))
    }
  })
}
