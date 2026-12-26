import type { NoteProcessingResult, NoteType } from '../note-processing/index.ts'

export type NoteProcessingPhase =
  | 'preparing'
  | 'loading-model'
  | 'embedding'
  | 'ranking'
  | 'fallback'

export interface NoteProcessingProgress {
  phase: NoteProcessingPhase
  message: string
  percent: number | null
}

export const NOTE_SEMANTIC_TIMEOUT_MS = 30000
export const MINILM_DOWNLOAD_NOTE =
  'MiniLM (about 23 MB) ranks sentences from your transcript. If it fails or takes over 30 seconds, notes use keyword ranking instead.'

export interface NotesWorkerRequest {
  type: 'process-notes'
  jobId: string
  transcript: string
  noteType: NoteType
  timeoutMs: number
  fallbackReason?: string
}

export type NotesWorkerResponse =
  | {
      type: 'progress'
      jobId: string
      progress: NoteProcessingProgress
    }
  | {
      type: 'result'
      jobId: string
      result: NoteProcessingResult
    }
  | {
      type: 'error'
      jobId: string
      message: string
    }
