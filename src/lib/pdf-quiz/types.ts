export type QuizMode = 'quick' | 'ai'
export type QuestionType = 'multiple-choice' | 'true-false' | 'mixed'
export type QuizDifficulty = 'easy' | 'medium' | 'hard'

export interface QuizConfig {
  mode: QuizMode
  questionType: QuestionType
  difficulty: QuizDifficulty
  questionCount: 5 | 10 | 15 | 20
}

export interface QuizQuestion {
  id: string
  type: 'multiple-choice' | 'true-false'
  question: string
  options: string[]
  correctAnswer: string
  explanation: string
  evidence: string
}

export interface QuizGenerationResult {
  questions: QuizQuestion[]
  warnings: string[]
  mode: QuizMode
}

export interface QuizProgress {
  phase: 'extracting' | 'loading-model' | 'generating' | 'validating'
  message: string
  percent: number | null
  current?: number
  total?: number
}

export interface AiModelLoadProgress {
  phase: 'loading' | 'initializing' | 'ready'
  message: string
  percent: number | null
  file?: string
  fromCache?: boolean
}

export interface AiGenerationProgress {
  batchIndex: number
  totalBatches: number
  percent: number
  acceptedCount: number
}

export type AiDevice = 'webgpu' | 'wasm'

export interface AiQuizResult {
  questions: QuizQuestion[]
  device: AiDevice
  modelId: string
  dtype: string
}

export type AiWorkerRequest = {
  type: 'generate'
  jobId: string
  config: QuizConfig
  sourceText: string
  sourceChunks: string[]
}

export type AiWorkerResponse =
  | { type: 'load-progress'; jobId: string; progress: AiModelLoadProgress }
  | { type: 'device-selected'; jobId: string; device: AiDevice; dtype: string }
  | { type: 'generate-progress'; jobId: string; progress: AiGenerationProgress }
  | { type: 'result'; jobId: string; result: AiQuizResult }
  | { type: 'error'; jobId: string; message: string }
