export type NoteType = 'general' | 'meeting' | 'lecture'

export type ProcessingMode = 'semantic' | 'extractive-fallback'

export interface SourceSentence {
  id: string
  index: number
  /** Extractive text taken directly from the source (list markers removed). */
  text: string
  /** Character offsets into the original source text. */
  start: number
  end: number
  line: number
  isHeading: boolean
  isListItem: boolean
  sourceKind: 'heading' | 'paragraph' | 'list'
}

export interface RankedSentence extends SourceSentence {
  rank: number
  score: number
  lexicalScore: number
  semanticScore: number | null
  reasons: string[]
}

export interface NoteTopic {
  id: string
  /** Source-grounded label built from words present in the notes. */
  label: string
  keywords: string[]
  sentenceIds: string[]
  score: number
}

export interface ActionItem {
  id: string
  /** Extract of the explicit action phrase from the source sentence. */
  text: string
  /** Full source sentence containing the action. */
  sourceText: string
  sourceSentenceId: string
  /** Explicitly stated owner, or null when the notes do not name one. */
  owner: string | null
  /** Explicitly stated deadline phrase, or null when none is stated. */
  deadline: string | null
}

export interface Decision {
  id: string
  /** Extracted decision phrase taken from the source sentence. */
  text: string
  /** Full source sentence containing the decision. */
  sourceText: string
  sourceSentenceId: string
}

export interface NoteExcerpt {
  id: string
  /** Extractive text taken from the source sentence, with only explicit markers removed. */
  text: string
  /** Full source sentence containing the excerpt. */
  sourceText: string
  sourceSentenceId: string
}

export interface NoteProcessingStats {
  characterCount: number
  sentenceCount: number
  contentSentenceCount: number
  keyPointCount: number
  topicCount: number
  actionItemCount: number
  decisionCount: number
  duplicateKeyPointsRemoved: number
}

export interface NoteProcessingResult {
  noteType: NoteType
  mode: ProcessingMode
  summary: string
  keyPoints: RankedSentence[]
  topics: NoteTopic[]
  actionItems: ActionItem[]
  decisions: Decision[]
  reminders: NoteExcerpt[]
  unresolvedQuestions: NoteExcerpt[]
  definitions: NoteExcerpt[]
  explanations: NoteExcerpt[]
  examples: NoteExcerpt[]
  sentences: SourceSentence[]
  warnings: string[]
  stats: NoteProcessingStats
}

export type NoteEmbedder = (texts: string[], signal?: AbortSignal) => Promise<number[][]>

export interface ProcessNotesOptions {
  noteType?: NoteType
  maxKeyPoints?: number
  maxTopics?: number
  /** Timeout for semantic embedding work before using the extractive fallback. */
  timeoutMs?: number
  signal?: AbortSignal
  /** Override the embedder (for tests). Set to null to disable semantic processing. */
  embedder?: NoteEmbedder | null
  useEmbeddings?: boolean
  /** Cosine similarity at or above which semantically duplicated key points are skipped. */
  duplicateSimilarityThreshold?: number
}

export interface MiniLmLoadProgress {
  phase: 'loading' | 'ready'
  message: string
  percent: number | null
  file?: string
  fromCache?: boolean
}

export interface MiniLmEmbedderOptions {
  modelId?: string
  dtype?: string
  onLoadProgress?: (progress: MiniLmLoadProgress) => void
}
