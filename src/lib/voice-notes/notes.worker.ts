import {
  createMiniLmEmbedder,
  processNotes,
} from '../note-processing/index.ts'
import type { NotesWorkerRequest, NotesWorkerResponse } from './types.ts'

function post(message: NotesWorkerResponse): void {
  self.postMessage(message)
}

self.onmessage = async (event: MessageEvent<NotesWorkerRequest>) => {
  const message = event.data
  if (!message || message.type !== 'process-notes') return
  const { jobId, transcript, noteType, timeoutMs } = message

  try {
    post({
      type: 'progress',
      jobId,
      progress: {
        phase: 'preparing',
        message: 'Preparing the local note-processing engine…',
        percent: 5,
      },
    })

    let modelReady = false
    const embed = createMiniLmEmbedder({
      onLoadProgress: (progress) => {
        if (modelReady) return
        if (progress.phase === 'ready') {
          modelReady = true
          post({
            type: 'progress',
            jobId,
            progress: {
              phase: 'embedding',
              message: 'MiniLM model ready. Computing semantic relevance…',
              percent: 55,
            },
          })
          return
        }
        post({
          type: 'progress',
          jobId,
          progress: {
            phase: 'loading-model',
            message: progress.message,
            percent:
              progress.percent === null
                ? null
                : 10 + Math.round(progress.percent * 0.45),
          },
        })
      },
    })

    // Bound padding and intermediate tensor memory on longer recordings.
    async function embedBatches(texts: string[], signal?: AbortSignal) {
      const vectors: number[][] = []
      const batchSize = 16
      for (let start = 0; start < texts.length; start += batchSize) {
        vectors.push(...await embed(texts.slice(start, start + batchSize), signal))
        post({
          type: 'progress', jobId,
          progress: {
            phase: 'embedding',
            message: `Processed ${vectors.length} of ${texts.length} sentences with MiniLM…`,
            percent: 55 + Math.round(35 * vectors.length / texts.length),
          },
        })
      }
      return vectors
    }

    const result = await processNotes(transcript, {
      noteType,
      embedder: message.fallbackReason ? null : embedBatches,
      timeoutMs,
    })
    if (message.fallbackReason) result.warnings = [message.fallbackReason]

    post({
      type: 'progress',
      jobId,
      progress: {
        phase: result.mode === 'semantic' ? 'ranking' : 'fallback',
        message:
          result.mode === 'semantic'
            ? 'Ranking and composing source-grounded notes…'
            : 'Semantic ranking unavailable — composing extractive fallback notes…',
        percent: 92,
      },
    })

    post({ type: 'result', jobId, result })
  } catch (error) {
    post({
      type: 'error',
      jobId,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
