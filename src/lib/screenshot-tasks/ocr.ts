export type OcrStage = 'engine' | 'language' | 'setup' | 'recognizing'

export interface OcrProgress {
  stage: OcrStage
  message: string
  percent: number
}

export interface OcrResult {
  text: string
  confidence: number
}

export interface RecognizeScreenshotOptions {
  signal?: AbortSignal
  onProgress?: (progress: OcrProgress) => void
}

export type OcrErrorCode =
  | 'unsupported'
  | 'engine-load'
  | 'language-load'
  | 'memory'
  | 'engine-init'
  | 'recognition'

export class OcrError extends Error {
  code: OcrErrorCode

  constructor(code: OcrErrorCode, message: string) {
    super(message)
    this.name = 'OcrError'
    this.code = code
  }
}

interface TesseractLoggerMessage {
  status?: string
  progress?: number
}

interface TesseractRecognizeResult {
  data?: {
    text?: string
    confidence?: number
  }
}

interface TesseractWorkerLike {
  recognize: (image: Blob) => Promise<TesseractRecognizeResult>
  terminate: () => Promise<unknown>
}

type CreateTesseractWorker = (
  langs: string,
  oem: number,
  options: {
    logger: (message: TesseractLoggerMessage) => void
    errorHandler: (error: unknown) => void
  },
) => Promise<TesseractWorkerLike>

interface TesseractModuleLike {
  createWorker?: CreateTesseractWorker
  default?: {
    createWorker?: CreateTesseractWorker
  }
}

const OCR_LANGUAGE = 'eng'
const LSTM_ONLY_OEM = 1

function createAbortError(): DOMException {
  return new DOMException('OCR cancelled.', 'AbortError')
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function createAbortGate(signal?: AbortSignal): {
  promise: Promise<never>
  cleanup: () => void
} {
  let cleanup = () => {}
  const promise = new Promise<never>((_, reject) => {
    if (!signal) return
    if (signal.aborted) {
      reject(createAbortError())
      return
    }
    const onAbort = () => reject(createAbortError())
    signal.addEventListener('abort', onAbort, { once: true })
    cleanup = () => signal.removeEventListener('abort', onAbort)
  })
  return { promise, cleanup }
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function mapStatus(
  status: string,
  progress: number,
): { stage: OcrStage; message: string; percent: number } | null {
  const normalized = status.trim().toLowerCase()
  const value = clampUnit(progress)

  if (normalized.includes('loading tesseract core')) {
    return {
      stage: 'engine',
      message: 'Loading the OCR engine…',
      percent: value * 20,
    }
  }

  if (normalized.includes('initializing tesseract')) {
    return {
      stage: 'engine',
      message: 'Starting the OCR engine…',
      percent: 20 + value * 2,
    }
  }

  if (normalized.includes('loading language')) {
    return {
      stage: 'language',
      message: 'Loading English OCR data…',
      percent: 24 + value * 36,
    }
  }

  if (normalized.includes('initializing api') || normalized.includes('initializing')) {
    return {
      stage: 'setup',
      message: 'Preparing text recognition…',
      percent: 60 + value * 10,
    }
  }

  if (normalized.includes('recognizing text')) {
    return {
      stage: 'recognizing',
      message: 'Reading text from your screenshot…',
      percent: 70 + value * 30,
    }
  }

  return null
}

function createProgressReporter(
  onProgress?: (progress: OcrProgress) => void,
): (message: TesseractLoggerMessage) => void {
  let highestPercent = 0

  return (message) => {
    if (!onProgress) return
    const status = typeof message.status === 'string' ? message.status : ''
    const rawProgress = typeof message.progress === 'number' ? message.progress : 0
    const mapped = mapStatus(status, rawProgress)
    if (!mapped) return

    highestPercent = Math.max(highestPercent, mapped.percent)
    onProgress({
      stage: mapped.stage,
      message: mapped.message,
      percent: Math.min(100, Math.round(highestPercent)),
    })
  }
}

function rawErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; data?: unknown }
    if (typeof record.message === 'string') return record.message
    if (typeof record.data === 'string') return record.data
  }
  return ''
}

function classifyOcrFailure(error: unknown, phase: 'load' | 'recognize'): OcrError {
  const raw = rawErrorMessage(error)
  const lower = raw.toLowerCase()

  if (
    lower.includes('memory') ||
    lower.includes('allocation') ||
    lower.includes('out of memory') ||
    lower.includes('oom')
  ) {
    return new OcrError(
      'memory',
      'Not enough browser memory to read this image. Try a smaller or cropped screenshot, close other tabs, and try again.',
    )
  }

  if (
    lower.includes('traineddata') ||
    lower.includes('language') ||
    lower.includes('langpath')
  ) {
    return new OcrError(
      'language-load',
      'Could not load the English OCR language data. Check your internet connection and any content blockers, then try again. Successful downloads are cached by your browser.',
    )
  }

  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('failed to load') ||
    lower.includes('importscripts') ||
    lower.includes('tesseractcore') ||
    lower.includes('worker') ||
    lower.includes('cdn') ||
    lower.includes('404') ||
    lower.includes('cors') ||
    lower.includes('dynamically imported')
  ) {
    return new OcrError(
      'engine-load',
      'Could not load the local OCR engine. This tool downloads the Tesseract.js engine from a CDN on first use. Check your internet connection and any content blockers, then try again.',
    )
  }

  if (phase === 'load') {
    return new OcrError(
      'engine-init',
      'The local OCR engine could not start in this browser. Close other tabs, reload the page, and try again.',
    )
  }

  return new OcrError(
    'recognition',
    raw
      ? `Text recognition failed: ${raw.slice(0, 180)}`
      : 'Text recognition failed unexpectedly. Try another screenshot or reload the page.',
  )
}

export function formatOcrError(error: unknown): string {
  if (error instanceof OcrError) return error.message
  if (isAbortError(error)) return 'OCR was cancelled.'
  return classifyOcrFailure(error, 'recognize').message
}

export function normalizeOcrText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function safeTerminate(worker: TesseractWorkerLike): void {
  void worker.terminate().catch(() => undefined)
}

export async function recognizeScreenshot(
  image: Blob,
  options: RecognizeScreenshotOptions = {},
): Promise<OcrResult> {
  const { signal } = options

  if (signal?.aborted) throw createAbortError()

  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    throw new OcrError(
      'unsupported',
      'Local OCR is not available in this browser. Use a current version of Chrome, Edge, Firefox, or Safari.',
    )
  }

  const abortGate = createAbortGate(signal)
  const reportProgress = createProgressReporter(options.onProgress)
  let worker: TesseractWorkerLike | null = null
  let settled = false
  let rejectInitFailure = (_error: OcrError) => {}
  const initFailure = new Promise<never>((_, reject) => {
    rejectInitFailure = reject
  })

  try {
    const imported = await Promise.race([
      import('tesseract.js') as Promise<TesseractModuleLike>,
      abortGate.promise,
    ])
    const createWorker = imported.createWorker ?? imported.default?.createWorker
    if (!createWorker) {
      throw new OcrError(
        'engine-load',
        'The OCR engine could not be loaded. Reload the page and try again.',
      )
    }

    if (signal?.aborted) throw createAbortError()

    reportProgress({ status: 'loading tesseract core', progress: 0 })

    const workerPromise = createWorker(OCR_LANGUAGE, LSTM_ONLY_OEM, {
      logger: reportProgress,
      errorHandler: (error) => {
        rejectInitFailure(classifyOcrFailure(error, 'load'))
      },
    })

    void workerPromise
      .then((readyWorker) => {
        if (settled) {
          safeTerminate(readyWorker)
        } else {
          worker = readyWorker
        }
      })
      .catch(() => undefined)

    try {
      worker = await Promise.race([workerPromise, initFailure, abortGate.promise])
    } catch (error) {
      settled = true
      if (isAbortError(error)) throw error
      if (error instanceof OcrError) throw error
      throw classifyOcrFailure(error, 'load')
    }
    settled = true

    if (signal?.aborted) throw createAbortError()

    let result: TesseractRecognizeResult
    try {
      const recognition = worker.recognize(image)
      result = await Promise.race([recognition, abortGate.promise, initFailure])
    } catch (error) {
      if (isAbortError(error)) throw error
      if (error instanceof OcrError) throw error
      throw classifyOcrFailure(error, 'recognize')
    }

    const text = normalizeOcrText(result.data?.text ?? '')
    const rawConfidence = result.data?.confidence
    const confidence =
      typeof rawConfidence === 'number' && Number.isFinite(rawConfidence)
        ? Math.max(0, Math.min(100, Math.round(rawConfidence)))
        : 0

    return { text, confidence }
  } catch (error) {
    if (isAbortError(error)) throw createAbortError()
    if (error instanceof OcrError) throw error
    throw classifyOcrFailure(error, 'load')
  } finally {
    abortGate.cleanup()
    if (worker) {
      safeTerminate(worker)
    }
  }
}
