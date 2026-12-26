export type {
  ActionItem,
  Decision,
  MiniLmEmbedderOptions,
  MiniLmLoadProgress,
  NoteEmbedder,
  NoteExcerpt,
  NoteProcessingResult,
  NoteProcessingStats,
  NoteTopic,
  NoteType,
  ProcessNotesOptions,
  ProcessingMode,
  RankedSentence,
  SourceSentence,
} from './types.ts'

export { processNotes } from './engine.ts'
export { extractSourceSentences } from './extractSentences.ts'
export { extractActionItems, extractDecisions, isDecisionSentence } from './actions.ts'
export { identifyTopics } from './topics.ts'
export { rankSentences } from './ranking.ts'
export {
  extractDefinitions,
  extractExamples,
  extractExplanations,
  extractReminders,
  extractUnresolvedQuestions,
} from './sections.ts'
export {
  MINILM_DTYPE,
  MINILM_MODEL_ID,
  clearMiniLmEmbedderCache,
  createMiniLmEmbedder,
} from './embeddings.ts'
export { cosineSimilarity } from './textUtils.ts'
