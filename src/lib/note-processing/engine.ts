import type {
  NoteProcessingResult,
  NoteType,
  ProcessNotesOptions,
  ProcessingMode,
  SourceSentence,
} from './types.ts'
import { createAbortError, createTimeoutError, isAbortError, isTimeoutError, throwIfAborted } from './errors.ts'
import { extractSourceSentences } from './extractSentences.ts'
import { extractActionItems, extractDecisions } from './actions.ts'
import { identifyTopics } from './topics.ts'
import { rankSentences } from './ranking.ts'
import { createMiniLmEmbedder } from './embeddings.ts'
import {
  extractDefinitions,
  extractExamples,
  extractExplanations,
  extractReminders,
  extractUnresolvedQuestions,
} from './sections.ts'
import { tokenize } from './textUtils.ts'

const DEFAULT_MAX_KEY_POINTS = 5
const DEFAULT_MAX_TOPICS = 5
const DEFAULT_TIMEOUT_MS = 15000

function normalizeLimit(value: number | undefined, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  if (value < 0) return 0
  return Math.min(max, Math.floor(value))
}

function validateEmbeddings(vectors: number[][], expectedCount: number): void {
  if (!Array.isArray(vectors) || vectors.length !== expectedCount) {
    throw new Error(
      `embedding provider returned ${Array.isArray(vectors) ? vectors.length : 'invalid'} vectors for ${expectedCount} sentences.`,
    )
  }
  let dimension = 0
  for (const vector of vectors) {
    if (!Array.isArray(vector) || vector.length === 0) {
      throw new Error('embedding provider returned an empty vector.')
    }
    if (dimension === 0) dimension = vector.length
    else if (vector.length !== dimension) {
      throw new Error('embedding provider returned vectors with inconsistent dimensions.')
    }
    if (vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('embedding provider returned a non-finite value.')
    }
  }
}

function runEmbedderWithTimeout(
  embedder: (texts: string[], signal?: AbortSignal) => Promise<number[][]>,
  texts: string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<number[][]> {
  return new Promise<number[][]>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    if (timeoutMs <= 0) {
      reject(createTimeoutError(`Note processing timed out after ${timeoutMs}ms while computing embeddings.`))
      return
    }

    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const cleanup = (): void => {
      if (timer !== undefined) clearTimeout(timer)
      signal?.removeEventListener('abort', handleAbort)
    }
    const settle = (callback: () => void): void => {
      if (settled) return
      settled = true
      cleanup()
      callback()
    }
    const handleAbort = (): void => {
      settle(() => reject(createAbortError()))
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
    if (Number.isFinite(timeoutMs)) {
      timer = setTimeout(() => {
        settle(() =>
          reject(
            createTimeoutError(
              `Note processing timed out after ${timeoutMs}ms while computing embeddings.`,
            ),
          ),
        )
      }, timeoutMs)
    }

    Promise.resolve()
      .then(() => embedder(texts, signal))
      .then((vectors) => {
        settle(() => resolve(vectors))
      })
      .catch((error: unknown) => {
        settle(() => reject(error))
      })
  })
}

function normalizeNoteType(value: NoteType | undefined): NoteType {
  if (value === 'meeting' || value === 'lecture') return value
  return 'general'
}

function ownerExclusionTokens(owners: Array<string | null>): string[] {
  const tokens: string[] = []
  for (const owner of owners) {
    if (!owner) continue
    for (const token of tokenize(owner)) {
      tokens.push(token)
    }
  }
  return tokens
}

export async function processNotes(
  sourceText: string,
  options: ProcessNotesOptions = {},
): Promise<NoteProcessingResult> {
  const source = typeof sourceText === 'string' ? sourceText : ''
  const signal = options.signal
  throwIfAborted(signal)

  const noteType = normalizeNoteType(options.noteType)
  const maxKeyPoints = normalizeLimit(options.maxKeyPoints, DEFAULT_MAX_KEY_POINTS, 20)
  const maxTopics = normalizeLimit(options.maxTopics, DEFAULT_MAX_TOPICS, 12)
  const timeoutMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs)
      ? Math.max(0, options.timeoutMs)
      : DEFAULT_TIMEOUT_MS

  const warnings: string[] = []
  const sentences: SourceSentence[] = extractSourceSentences(source)
  const contentSentences = sentences.filter((sentence) => !sentence.isHeading)

  const actionItems = extractActionItems(sentences)
  const decisions = extractDecisions(sentences)
  const reminders = extractReminders(sentences)
  const unresolvedQuestions = extractUnresolvedQuestions(sentences)
  const definitions = extractDefinitions(sentences)
  const examples = extractExamples(sentences)
  const explanations = extractExplanations(sentences)
  const topics = identifyTopics(
    sentences,
    maxTopics,
    ownerExclusionTokens(actionItems.map((item) => item.owner)),
  )

  let mode: ProcessingMode = 'extractive-fallback'
  let embeddings: Map<string, number[]> | null = null
  const semanticRequested = options.useEmbeddings !== false && options.embedder !== null

  if (contentSentences.length > 0) {
    if (!semanticRequested) {
      warnings.push('Semantic embeddings disabled; used extractive fallback.')
    } else {
      const embedder = options.embedder ?? createMiniLmEmbedder()
      try {
        const vectors = await runEmbedderWithTimeout(
          embedder,
          contentSentences.map((sentence) => sentence.text),
          timeoutMs,
          signal,
        )
        throwIfAborted(signal)
        validateEmbeddings(vectors, contentSentences.length)
        embeddings = new Map(
          contentSentences.map((sentence, index) => [sentence.id, vectors[index]]),
        )
        mode = 'semantic'
      } catch (error) {
        if (isAbortError(error)) throw error
        embeddings = null
        mode = 'extractive-fallback'
        if (isTimeoutError(error)) {
          warnings.push(
            `Semantic ranking timed out after ${timeoutMs}ms; used extractive fallback.`,
          )
        } else {
          const detail = error instanceof Error ? error.message : String(error)
          warnings.push(`Semantic ranking unavailable (${detail}); used extractive fallback.`)
        }
      }
    }
  }

  throwIfAborted(signal)

  const ranked = rankSentences({
    sentences,
    noteType,
    maxKeyPoints,
    embeddings,
    actionIds: new Set(actionItems.map((item) => item.sourceSentenceId)),
    decisionIds: new Set(decisions.map((item) => item.sourceSentenceId)),
    duplicateSimilarityThreshold: options.duplicateSimilarityThreshold,
  })

  return {
    noteType,
    mode,
    summary: ranked.summary,
    keyPoints: ranked.keyPoints,
    topics,
    actionItems,
    decisions,
    reminders,
    unresolvedQuestions,
    definitions,
    explanations,
    examples,
    sentences,
    warnings,
    stats: {
      characterCount: source.length,
      sentenceCount: sentences.length,
      contentSentenceCount: contentSentences.length,
      keyPointCount: ranked.keyPoints.length,
      topicCount: topics.length,
      actionItemCount: actionItems.length,
      decisionCount: decisions.length,
      duplicateKeyPointsRemoved: ranked.duplicatesRemoved,
    },
  }
}
