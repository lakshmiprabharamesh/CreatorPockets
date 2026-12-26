import type {
  AiDevice,
  AiGenerationProgress,
  AiModelLoadProgress,
  AiQuizResult,
  QuizConfig,
} from './types'
import type { AiWorkerRequest, AiWorkerResponse } from './types'
import { pickSourceChunks } from './quickQuiz'

let sharedWorker: Worker | null = null
let activeJobId: string | null = null
let jobCounter = 0

function getOrCreateWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./aiQuiz.worker.ts', import.meta.url), { type: 'module' })
  }
  return sharedWorker
}

export function isWebGpuSupported(): Promise<boolean> {
  const nav = navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown | null> } }
  if (!nav.gpu?.requestAdapter) return Promise.resolve(false)
  return nav.gpu
    .requestAdapter()
    .then((adapter) => adapter !== null)
    .catch(() => false)
}

export function formatAiQuizError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const lower = raw.toLowerCase()
  if (lower.includes('out of memory') || lower.includes('oom') || lower.includes('allocation failed')) {
    return 'Not enough browser memory to run the AI quiz model. Try Quick Quiz, close other tabs, or use a shorter PDF.'
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed') || lower.includes('404')) {
    return 'Could not download the AI model files. Check your internet connection and try again (the first AI run requires a model download).'
  }
  if (lower.includes('webgpu') || lower.includes('adapter')) {
    return 'WebGPU could not start on this device. Try again to use the WASM fallback, or use Quick Quiz instead.'
  }
  if (lower.includes('did not return valid json') || lower.includes('json')) {
    return 'The AI model returned an unreadable response. You can try again or use Quick Quiz for a reliable local alternative.'
  }
  return raw || 'AI quiz generation failed unexpectedly.'
}

export function terminateAiQuizWorker(): void {
  activeJobId = null
  if (sharedWorker) {
    sharedWorker.terminate()
    sharedWorker = null
  }
}

export interface RunAiQuizOptions {
  config: QuizConfig
  sourceText: string
  signal?: AbortSignal
  onLoadProgress?: (progress: AiModelLoadProgress) => void
  onDeviceSelected?: (device: AiDevice, dtype: string) => void
  onGenerateProgress?: (progress: AiGenerationProgress) => void
}

export function runAiQuiz(options: RunAiQuizOptions): Promise<AiQuizResult> {
  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Quiz generation cancelled.', 'AbortError'))
  }

  const worker = getOrCreateWorker()
  jobCounter += 1
  const jobId = `quiz-job-${jobCounter}`
  activeJobId = jobId
  const sourceChunks = pickSourceChunks(options.sourceText, Math.max(2, Math.ceil(options.config.questionCount / 4)))

  return new Promise<AiQuizResult>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', handleMessage)
      worker.removeEventListener('error', handleError)
      options.signal?.removeEventListener('abort', handleAbort)
      if (activeJobId === jobId) activeJobId = null
    }

    const handleAbort = () => {
      cleanup()
      terminateAiQuizWorker()
      reject(new DOMException('Quiz generation cancelled.', 'AbortError'))
    }

    const handleError = (event: ErrorEvent) => {
      cleanup()
      terminateAiQuizWorker()
      reject(new Error(event.message || 'The AI quiz worker encountered an unexpected error.'))
    }

    const handleMessage = (event: MessageEvent<AiWorkerResponse>) => {
      const msg = event.data
      if (!msg || msg.jobId !== jobId) return
      if (msg.type === 'load-progress') {
        options.onLoadProgress?.(msg.progress)
        return
      }
      if (msg.type === 'device-selected') {
        options.onDeviceSelected?.(msg.device, msg.dtype)
        return
      }
      if (msg.type === 'generate-progress') {
        options.onGenerateProgress?.(msg.progress)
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

    const request: AiWorkerRequest = {
      type: 'generate',
      jobId,
      config: options.config,
      sourceText: options.sourceText,
      sourceChunks,
    }
    worker.postMessage(request)
  })
}

export const AI_MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct'
export const AI_MODEL_WEBGPU_FILE = 'onnx/model_q4f16.onnx (~483 MB weights)'
export const AI_MODEL_WASM_FILE = 'onnx/model_quantized.onnx (~512 MB weights)'
export const AI_MODEL_DOWNLOAD_NOTE =
  'First AI Smart Quiz run downloads the Qwen2.5 0.5B Instruct ONNX model (about 483 MB on WebGPU q4f16, or about 512 MB on WASM q8; total download may be slightly larger with config/tokenizer files). Files are cached by the browser for reuse.'
