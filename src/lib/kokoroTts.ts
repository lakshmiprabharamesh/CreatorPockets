import { splitTextIntoChunks } from './textChunker'
import { encodeWavFromFloat32Chunks } from './wavEncoder'

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX'

export type KokoroDevice = 'webgpu' | 'wasm'
export type KokoroDtype = 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16'

export type KokoroProfileId = 'auto' | 'wasm-q8' | 'wasm-q4' | 'webgpu-fp32'

export interface KokoroVoiceOption {
  id: KokoroVoiceId
  name: string
  language: 'en-us' | 'en-gb'
  gender: 'Female' | 'Male'
  grade?: string
}

export type KokoroVoiceId =
  | 'af_heart'
  | 'af_bella'
  | 'af_nicole'
  | 'af_sarah'
  | 'af_aoede'
  | 'af_kore'
  | 'af_nova'
  | 'af_sky'
  | 'af_alloy'
  | 'af_jessica'
  | 'af_river'
  | 'am_adam'
  | 'am_michael'
  | 'am_fenrir'
  | 'am_puck'
  | 'am_echo'
  | 'am_eric'
  | 'am_liam'
  | 'am_onyx'
  | 'bf_emma'
  | 'bf_isabella'
  | 'bf_alice'
  | 'bf_lily'
  | 'bm_george'
  | 'bm_lewis'
  | 'bm_fable'
  | 'bm_daniel'

export const KOKORO_VOICES: KokoroVoiceOption[] = [
  { id: 'af_heart', name: 'Heart', language: 'en-us', gender: 'Female', grade: 'A' },
  { id: 'af_bella', name: 'Bella', language: 'en-us', gender: 'Female', grade: 'A-' },
  { id: 'af_nicole', name: 'Nicole', language: 'en-us', gender: 'Female', grade: 'B-' },
  { id: 'af_sarah', name: 'Sarah', language: 'en-us', gender: 'Female', grade: 'C+' },
  { id: 'af_aoede', name: 'Aoede', language: 'en-us', gender: 'Female', grade: 'C+' },
  { id: 'af_kore', name: 'Kore', language: 'en-us', gender: 'Female', grade: 'C+' },
  { id: 'af_nova', name: 'Nova', language: 'en-us', gender: 'Female', grade: 'C' },
  { id: 'af_sky', name: 'Sky', language: 'en-us', gender: 'Female', grade: 'C-' },
  { id: 'af_alloy', name: 'Alloy', language: 'en-us', gender: 'Female', grade: 'C' },
  { id: 'am_michael', name: 'Michael', language: 'en-us', gender: 'Male', grade: 'C+' },
  { id: 'am_fenrir', name: 'Fenrir', language: 'en-us', gender: 'Male', grade: 'C+' },
  { id: 'am_puck', name: 'Puck', language: 'en-us', gender: 'Male', grade: 'C+' },
  { id: 'am_adam', name: 'Adam', language: 'en-us', gender: 'Male' },
  { id: 'am_echo', name: 'Echo', language: 'en-us', gender: 'Male' },
  { id: 'am_eric', name: 'Eric', language: 'en-us', gender: 'Male' },
  { id: 'am_liam', name: 'Liam', language: 'en-us', gender: 'Male' },
  { id: 'am_onyx', name: 'Onyx', language: 'en-us', gender: 'Male' },
  { id: 'bf_emma', name: 'Emma', language: 'en-gb', gender: 'Female', grade: 'B-' },
  { id: 'bf_isabella', name: 'Isabella', language: 'en-gb', gender: 'Female', grade: 'C' },
  { id: 'bf_alice', name: 'Alice', language: 'en-gb', gender: 'Female' },
  { id: 'bf_lily', name: 'Lily', language: 'en-gb', gender: 'Female' },
  { id: 'bm_george', name: 'George', language: 'en-gb', gender: 'Male', grade: 'C' },
  { id: 'bm_lewis', name: 'Lewis', language: 'en-gb', gender: 'Male', grade: 'D+' },
  { id: 'bm_fable', name: 'Fable', language: 'en-gb', gender: 'Male', grade: 'C' },
  { id: 'bm_daniel', name: 'Daniel', language: 'en-gb', gender: 'Male' },
]

export interface KokoroLoadProgress {
  phase: 'loading' | 'initializing' | 'ready'
  message: string
  /** 0..100 when available */
  percent: number | null
  file?: string
  fromCache?: boolean
}

export interface KokoroGenerateProgress {
  chunkIndex: number
  totalChunks: number
  percent: number
}

export interface KokoroGeneratedAudio {
  wavBlob: Blob
  sampleRate: number
  durationSeconds: number
  chunkCount: number
  device: KokoroDevice
  dtype: KokoroDtype
}

type KokoroModule = typeof import('kokoro-js')
type KokoroInstance = Awaited<ReturnType<KokoroModule['KokoroTTS']['from_pretrained']>>

let cachedInstance: {
  key: string
  tts: KokoroInstance
  device: KokoroDevice
  dtype: KokoroDtype
} | null = null

export async function isWebGpuSupported(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  const navWithGpu = navigator as Navigator & {
    gpu?: { requestAdapter?: () => Promise<unknown | null> }
  }
  if (!navWithGpu.gpu?.requestAdapter) return false
  try {
    const adapter = await navWithGpu.gpu.requestAdapter()
    return adapter !== null
  } catch {
    return false
  }
}

export function isCacheApiSupported(): boolean {
  return typeof window !== 'undefined' && 'caches' in window
}

export function isWebAssemblySupported(): boolean {
  return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function'
}

export async function resolveKokoroProfile(
  profile: KokoroProfileId,
): Promise<{ device: KokoroDevice; dtype: KokoroDtype }> {
  if (profile === 'wasm-q8') return { device: 'wasm', dtype: 'q8' }
  if (profile === 'wasm-q4') return { device: 'wasm', dtype: 'q4' }
  if (profile === 'webgpu-fp32') {
    const supported = await isWebGpuSupported()
    if (!supported) {
      throw new Error(
        'WebGPU is not available in this browser or device. Please choose Auto or WASM (q8 / q4) instead.',
      )
    }
    return { device: 'webgpu', dtype: 'fp32' }
  }

  // Auto: prefer WebGPU (fp32) when available, otherwise balanced WASM (q8)
  const webGpu = await isWebGpuSupported()
  return webGpu
    ? { device: 'webgpu', dtype: 'fp32' }
    : { device: 'wasm', dtype: 'q8' }
}

export function getCachedKokoroInfo(): {
  device: KokoroDevice
  dtype: KokoroDtype
} | null {
  if (!cachedInstance) return null
  return { device: cachedInstance.device, dtype: cachedInstance.dtype }
}

export function disposeCachedKokoro(): void {
  cachedInstance = null
}

/**
 * Normalize errors from model loading or inference into friendly, actionable messages.
 */
export function formatKokoroError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const lower = raw.toLowerCase()

  if (
    lower.includes('out of memory') ||
    lower.includes('oom') ||
    lower.includes('abort') ||
    lower.includes('allocation failed') ||
    lower.includes('cannot allocate')
  ) {
    return 'Not enough browser memory to run this model profile. Try switching to WASM (q4) for lower memory use, shortening the text, or using Quick Listen.'
  }

  if (
    lower.includes('webgpu') ||
    lower.includes('gpu') ||
    lower.includes('adapter')
  ) {
    return 'WebGPU could not initialize on this device. Try selecting WASM (q8) or WASM (q4), or use Quick Listen.'
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('404') ||
    lower.includes('503')
  ) {
    return 'Could not download the Kokoro voice model. Check your internet connection and try again, or use Quick Listen right away without downloading.'
  }

  if (lower.includes('wasm') && lower.includes('compile')) {
    return 'Your browser could not compile the WebAssembly runtime required for Kokoro.js. You can use Quick Listen instead.'
  }

  return raw || 'Unable to generate audio with Kokoro.js. Please try again or use Quick Listen.'
}

interface HfProgressEvent {
  status?: string
  file?: string
  loaded?: number
  total?: number
  progress?: number
}

/**
 * Lazy-load kokoro-js and initialize the Kokoro-82M model in the browser.
 * Only called when the user explicitly enters/uses Generate & Download Audio.
 */
export async function loadKokoroModel(
  profile: KokoroProfileId,
  onProgress?: (progress: KokoroLoadProgress) => void,
): Promise<{ tts: KokoroInstance; device: KokoroDevice; dtype: KokoroDtype }> {
  if (!isWebAssemblySupported()) {
    throw new Error(
      'WebAssembly is not supported in this browser, so Kokoro.js cannot run locally. Please use Quick Listen.',
    )
  }

  const { device, dtype } = await resolveKokoroProfile(profile)
  const cacheKey = `${KOKORO_MODEL_ID}:${device}:${dtype}`

  if (cachedInstance && cachedInstance.key === cacheKey) {
    onProgress?.({
      phase: 'ready',
      message: `Kokoro model ready (${device.toUpperCase()} · ${dtype}) — reused from session memory.`,
      percent: 100,
      fromCache: true,
    })
    return {
      tts: cachedInstance.tts,
      device: cachedInstance.device,
      dtype: cachedInstance.dtype,
    }
  }

  onProgress?.({
    phase: 'initializing',
    message: 'Loading Kokoro.js engine…',
    percent: null,
  })

  const { KokoroTTS } = await import('kokoro-js')

  const fileProgress = new Map<string, { loaded: number; total: number }>()

  const handleProgress = (rawEvent: unknown) => {
    const event = (rawEvent ?? {}) as HfProgressEvent
    const status = event.status ?? ''
    const file = event.file

    if (file && typeof event.loaded === 'number' && typeof event.total === 'number' && event.total > 0) {
      fileProgress.set(file, { loaded: event.loaded, total: event.total })
      let totalLoaded = 0
      let totalSize = 0
      for (const entry of fileProgress.values()) {
        totalLoaded += entry.loaded
        totalSize += entry.total
      }
      const percent = totalSize > 0 ? Math.min(99, Math.round((totalLoaded / totalSize) * 100)) : null
      onProgress?.({
        phase: 'loading',
        message: `Downloading model files (${file.split('/').pop() ?? file})…`,
        percent,
        file,
      })
      return
    }

    if (status === 'progress' && typeof event.progress === 'number') {
      onProgress?.({
        phase: 'loading',
        message: file
          ? `Downloading ${file.split('/').pop() ?? file}…`
          : 'Downloading Kokoro model…',
        percent: Math.min(99, Math.round(event.progress)),
        file,
      })
      return
    }

    if (status === 'initiate') {
      onProgress?.({
        phase: 'loading',
        message: file
          ? `Preparing ${file.split('/').pop() ?? file}…`
          : 'Preparing Kokoro model…',
        percent: null,
        file,
      })
      return
    }

    if (status === 'done' && file) {
      const existing = fileProgress.get(file)
      if (existing) {
        fileProgress.set(file, { loaded: existing.total, total: existing.total })
      }
      onProgress?.({
        phase: 'initializing',
        message: `Cached ${file.split('/').pop() ?? file}. Initializing model…`,
        percent: null,
        file,
      })
    }
  }

  // If user chose 'auto' and WebGPU fails during init, fall back gracefully to WASM (q8)
  const attempts: { device: KokoroDevice; dtype: KokoroDtype }[] =
    profile === 'auto' && device === 'webgpu'
      ? [
          { device: 'webgpu', dtype: 'fp32' },
          { device: 'wasm', dtype: 'q8' },
        ]
      : [{ device, dtype }]

  let lastError: unknown = null

  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i]
    try {
      if (i > 0) {
        onProgress?.({
          phase: 'initializing',
          message: 'WebGPU unavailable — falling back to WASM (q8)…',
          percent: null,
        })
      }

      const tts = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype: attempt.dtype,
        device: attempt.device,
        progress_callback: handleProgress,
      })

      const finalKey = `${KOKORO_MODEL_ID}:${attempt.device}:${attempt.dtype}`
      cachedInstance = {
        key: finalKey,
        tts,
        device: attempt.device,
        dtype: attempt.dtype,
      }

      onProgress?.({
        phase: 'ready',
        message: `Kokoro model ready (${attempt.device.toUpperCase()} · ${attempt.dtype}).`,
        percent: 100,
      })

      return { tts, device: attempt.device, dtype: attempt.dtype }
    } catch (error) {
      lastError = error
    }
  }

  throw lastError ?? new Error('Could not initialize Kokoro.js model.')
}

export interface GenerateKokoroWavOptions {
  text: string
  voice: KokoroVoiceId
  speed: number
  profile: KokoroProfileId
  signal?: AbortSignal
  onLoadProgress?: (progress: KokoroLoadProgress) => void
  onGenerateProgress?: (progress: KokoroGenerateProgress) => void
}

/**
 * Split text into safe chunks, generate each chunk with Kokoro.js, and stitch
 * the resulting Float32Array waveforms into a single valid WAV Blob.
 */
export async function generateKokoroWav(
  options: GenerateKokoroWavOptions,
): Promise<KokoroGeneratedAudio> {
  const chunks = splitTextIntoChunks(options.text, 260)
  if (chunks.length === 0) {
    throw new Error('There is no readable text to convert to audio.')
  }

  const { tts, device, dtype } = await loadKokoroModel(
    options.profile,
    options.onLoadProgress,
  )

  if (options.signal?.aborted) {
    throw new DOMException('Audio generation cancelled.', 'AbortError')
  }

  const pcmChunks: Float32Array[] = []
  let sampleRate = 24000
  let totalSamples = 0

  for (let i = 0; i < chunks.length; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Audio generation cancelled.', 'AbortError')
    }

    options.onGenerateProgress?.({
      chunkIndex: i + 1,
      totalChunks: chunks.length,
      percent: Math.round((i / chunks.length) * 100),
    })

    const rawAudio = await tts.generate(chunks[i], {
      voice: options.voice,
      speed: options.speed,
    })

    if (options.signal?.aborted) {
      throw new DOMException('Audio generation cancelled.', 'AbortError')
    }

    const floatData = rawAudio.audio instanceof Float32Array
      ? new Float32Array(rawAudio.audio)
      : new Float32Array(rawAudio.audio)

    sampleRate = rawAudio.sampling_rate || sampleRate
    pcmChunks.push(floatData)
    totalSamples += floatData.length

    options.onGenerateProgress?.({
      chunkIndex: i + 1,
      totalChunks: chunks.length,
      percent: Math.round(((i + 1) / chunks.length) * 100),
    })
  }

  const gapSeconds = 0.22
  const wavBlob = encodeWavFromFloat32Chunks(pcmChunks, sampleRate, gapSeconds)
  const durationSeconds =
    totalSamples / sampleRate + Math.max(0, pcmChunks.length - 1) * gapSeconds

  return {
    wavBlob,
    sampleRate,
    durationSeconds,
    chunkCount: chunks.length,
    device,
    dtype,
  }
}
