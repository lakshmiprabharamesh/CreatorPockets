export type WhisperModelId =
  | 'onnx-community/whisper-base'
  | 'onnx-community/whisper-tiny'

export type TranscriptionDevice = 'webgpu' | 'wasm'

export interface WhisperModelOption {
  id: WhisperModelId
  label: string
  description: string
}

export const WHISPER_MODELS: WhisperModelOption[] = [
  {
    id: 'onnx-community/whisper-base',
    label: 'Whisper Base (Balanced)',
    description: 'Better accuracy across languages · recommended for desktop',
  },
  {
    id: 'onnx-community/whisper-tiny',
    label: 'Whisper Tiny (Fastest)',
    description: 'Smaller download & faster on laptops or lower-memory devices',
  },
]

export interface LanguageOption {
  code: string // 'auto' or Whisper language name
  label: string
}

export const WHISPER_LANGUAGES: LanguageOption[] = [
  { code: 'auto', label: 'Auto-detect language' },
  { code: 'english', label: 'English' },
  { code: 'spanish', label: 'Spanish' },
  { code: 'french', label: 'French' },
  { code: 'german', label: 'German' },
  { code: 'italian', label: 'Italian' },
  { code: 'portuguese', label: 'Portuguese' },
  { code: 'dutch', label: 'Dutch' },
  { code: 'polish', label: 'Polish' },
  { code: 'russian', label: 'Russian' },
  { code: 'turkish', label: 'Turkish' },
  { code: 'arabic', label: 'Arabic' },
  { code: 'hindi', label: 'Hindi' },
  { code: 'tamil', label: 'Tamil' },
  { code: 'telugu', label: 'Telugu' },
  { code: 'bengali', label: 'Bengali' },
  { code: 'chinese', label: 'Chinese' },
  { code: 'japanese', label: 'Japanese' },
  { code: 'korean', label: 'Korean' },
  { code: 'indonesian', label: 'Indonesian' },
  { code: 'vietnamese', label: 'Vietnamese' },
  { code: 'thai', label: 'Thai' },
]

export interface TranscriptSegment {
  id: string
  start: number
  end: number
  text: string
}

export interface TranscriptionResult {
  text: string
  segments: TranscriptSegment[]
  durationSeconds: number
  language: string
  modelId: WhisperModelId
  device: TranscriptionDevice
}

export interface ModelLoadProgress {
  phase: 'loading' | 'initializing' | 'ready'
  message: string
  percent: number | null
  file?: string
  fromCache?: boolean
}

export interface TranscriptionProgress {
  chunkIndex: number
  totalChunks: number
  percent: number
  partialSegments?: TranscriptSegment[]
}

export type WorkerRequest = {
  type: 'transcribe'
  jobId: string
  audioData: Float32Array
  durationSeconds: number
  modelId: WhisperModelId
  language: string // 'auto' or Whisper language name
}

export type WorkerResponse =
  | {
      type: 'load-progress'
      jobId: string
      progress: ModelLoadProgress
    }
  | {
      type: 'device-selected'
      jobId: string
      device: TranscriptionDevice
    }
  | {
      type: 'transcribe-progress'
      jobId: string
      progress: TranscriptionProgress
    }
  | {
      type: 'result'
      jobId: string
      result: TranscriptionResult
    }
  | {
      type: 'error'
      jobId: string
      message: string
    }
