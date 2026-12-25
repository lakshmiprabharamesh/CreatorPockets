import {
  pipeline,
  type AutomaticSpeechRecognitionOutput,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers'
import { dedupeOverlapSegments } from './subtitles'
import type {
  TranscriptionDevice,
  TranscriptSegment,
  WhisperModelId,
  WorkerRequest,
  WorkerResponse,
} from './types'

const SAMPLE_RATE = 16000
const CHUNK_SECONDS = 28
const STRIDE_SECONDS = 4
const STEP_SECONDS = CHUNK_SECONDS - STRIDE_SECONDS

let loadedKey: string | null = null
let loadedDevice: TranscriptionDevice = 'wasm'
let transcriber: AutomaticSpeechRecognitionPipeline | null = null

function post(message: WorkerResponse): void {
  self.postMessage(message)
}

async function detectWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> }
    }
    if (!nav?.gpu?.requestAdapter) return false
    const adapter = await nav.gpu.requestAdapter()
    return adapter !== null
  } catch {
    return false
  }
}

interface HfProgressPayload {
  status?: string
  file?: string
  loaded?: number
  total?: number
  progress?: number
}

async function ensurePipeline(
  jobId: string,
  modelId: WhisperModelId,
): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; device: TranscriptionDevice }> {
  const webGpuAvailable = await detectWebGpu()
  const preferredKey = `${modelId}:${webGpuAvailable ? 'webgpu' : 'wasm'}`
  const fallbackKey = `${modelId}:wasm`

  if (
    transcriber &&
    (loadedKey === preferredKey || loadedKey === fallbackKey)
  ) {
    post({ type: 'device-selected', jobId, device: loadedDevice })
    post({
      type: 'load-progress',
      jobId,
      progress: {
        phase: 'ready',
        message: `Model ready (${loadedDevice.toUpperCase()}) — reused from session memory.`,
        percent: 100,
        fromCache: true,
      },
    })
    return { pipe: transcriber, device: loadedDevice }
  }

  // Dispose previous model instance when switching model
  if (transcriber) {
    await transcriber.dispose?.().catch(() => {})
    transcriber = null
    loadedKey = null
  }

  const fileTotals = new Map<string, { loaded: number; total: number }>()

  const progressCallback = (raw: unknown) => {
    const event = (raw ?? {}) as HfProgressPayload
    const file = event.file

    if (
      file &&
      typeof event.loaded === 'number' &&
      typeof event.total === 'number' &&
      event.total > 0
    ) {
      fileTotals.set(file, { loaded: event.loaded, total: event.total })
      let loadedSum = 0
      let totalSum = 0
      for (const item of fileTotals.values()) {
        loadedSum += item.loaded
        totalSum += item.total
      }
      const percent =
        totalSum > 0 ? Math.min(99, Math.round((loadedSum / totalSum) * 100)) : null
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'loading',
          message: `Downloading ${file.split('/').pop() ?? file}…`,
          percent,
          file,
        },
      })
      return
    }

    if (event.status === 'progress' && typeof event.progress === 'number') {
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'loading',
          message: file
            ? `Downloading ${file.split('/').pop() ?? file}…`
            : 'Downloading Whisper model…',
          percent: Math.min(99, Math.round(event.progress)),
          file,
        },
      })
      return
    }

    if (event.status === 'initiate') {
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'loading',
          message: file
            ? `Preparing ${file.split('/').pop() ?? file}…`
            : 'Preparing Whisper model…',
          percent: null,
          file,
        },
      })
      return
    }

    if (event.status === 'done' && file) {
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'initializing',
          message: `Cached ${file.split('/').pop() ?? file}. Initializing…`,
          percent: null,
          file,
        },
      })
    }
  }

  const attempts: TranscriptionDevice[] = webGpuAvailable
    ? ['webgpu', 'wasm']
    : ['wasm']

  let lastError: unknown = null

  for (let i = 0; i < attempts.length; i += 1) {
    const device = attempts[i]
    try {
      if (i > 0) {
        post({
          type: 'load-progress',
          jobId,
          progress: {
            phase: 'initializing',
            message: 'WebGPU unavailable — falling back to WASM…',
            percent: null,
          },
        })
      } else {
        post({
          type: 'load-progress',
          jobId,
          progress: {
            phase: 'initializing',
            message: `Loading ${modelId.split('/').pop()} (${device.toUpperCase()})…`,
            percent: null,
          },
        })
      }

      const created = await pipeline('automatic-speech-recognition', modelId, {
        device,
        dtype:
          device === 'webgpu'
            ? {
                encoder_model: 'fp32',
                decoder_model_merged: 'q4',
              }
            : {
                encoder_model: 'q8',
                decoder_model_merged: 'q8',
              },
        progress_callback: progressCallback,
      })

      transcriber = created
      loadedDevice = device
      loadedKey = `${modelId}:${device}`

      post({ type: 'device-selected', jobId, device })
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'ready',
          message: `Model ready (${device.toUpperCase()}).`,
          percent: 100,
        },
      })

      return { pipe: created, device }
    } catch (error) {
      lastError = error
    }
  }

  throw lastError ?? new Error('Unable to initialize Whisper transcription model.')
}

function buildWindowStarts(durationSeconds: number): number[] {
  if (durationSeconds <= 30) return [0]
  const starts: number[] = []
  let start = 0
  while (start < durationSeconds) {
    starts.push(start)
    if (start + CHUNK_SECONDS >= durationSeconds) break
    start += STEP_SECONDS
  }
  return starts
}

function extractSegmentsFromOutput(
  output: AutomaticSpeechRecognitionOutput,
  offsetSeconds: number,
  windowDurationSeconds: number,
): TranscriptSegment[] {
  const chunks = output.chunks
  if (Array.isArray(chunks) && chunks.length > 0) {
    const mapped: TranscriptSegment[] = []
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i]
      const text = chunk.text?.trim()
      if (!text) continue
      const rawStart =
        typeof chunk.timestamp?.[0] === 'number' ? chunk.timestamp[0] : 0
      const rawEnd =
        typeof chunk.timestamp?.[1] === 'number'
          ? chunk.timestamp[1]
          : windowDurationSeconds
      mapped.push({
        id: `raw-${offsetSeconds}-${i}`,
        start: offsetSeconds + Math.max(0, rawStart),
        end: offsetSeconds + Math.max(rawStart + 0.1, rawEnd),
        text,
      })
    }
    if (mapped.length > 0) return mapped
  }

  const fullText = output.text?.trim() ?? ''
  if (!fullText) return []
  return [
    {
      id: `raw-${offsetSeconds}-0`,
      start: offsetSeconds,
      end: offsetSeconds + Math.max(0.2, windowDurationSeconds),
      text: fullText,
    },
  ]
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data
  if (!message || message.type !== 'transcribe') return

  const { jobId, audioData, durationSeconds, modelId, language } = message

  try {
    const { pipe, device } = await ensurePipeline(jobId, modelId)

    const windowStarts = buildWindowStarts(durationSeconds)
    const collectedRaw: TranscriptSegment[] = []

    for (let i = 0; i < windowStarts.length; i += 1) {
      const startSec = windowStarts[i]
      const endSec = Math.min(durationSeconds, startSec + CHUNK_SECONDS)
      const startSample = Math.floor(startSec * SAMPLE_RATE)
      const endSample = Math.min(
        audioData.length,
        Math.ceil(endSec * SAMPLE_RATE),
      )
      const slice = audioData.subarray(startSample, endSample)

      post({
        type: 'transcribe-progress',
        jobId,
        progress: {
          chunkIndex: i + 1,
          totalChunks: windowStarts.length,
          percent: Math.round((i / windowStarts.length) * 100),
          partialSegments:
            collectedRaw.length > 0
              ? dedupeOverlapSegments(collectedRaw)
              : undefined,
        },
      })

      const options: Record<string, unknown> = {
        return_timestamps: true,
        task: 'transcribe',
      }
      if (language && language !== 'auto') {
        options.language = language
      }

      const rawResult = await pipe(slice, options)
      const single = Array.isArray(rawResult) ? rawResult[0] : rawResult
      if (single) {
        const segs = extractSegmentsFromOutput(
          single,
          startSec,
          endSec - startSec,
        )
        collectedRaw.push(...segs)
      }

      const dedupedSoFar = dedupeOverlapSegments(collectedRaw)
      post({
        type: 'transcribe-progress',
        jobId,
        progress: {
          chunkIndex: i + 1,
          totalChunks: windowStarts.length,
          percent: Math.round(((i + 1) / windowStarts.length) * 100),
          partialSegments: dedupedSoFar,
        },
      })
    }

    const finalSegments = dedupeOverlapSegments(collectedRaw)
    const finalText = finalSegments
      .map((seg) => seg.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()

    post({
      type: 'result',
      jobId,
      result: {
        text: finalText,
        segments: finalSegments,
        durationSeconds,
        language,
        modelId,
        device,
      },
    })
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error)
    post({
      type: 'error',
      jobId,
      message: raw,
    })
  }
}
