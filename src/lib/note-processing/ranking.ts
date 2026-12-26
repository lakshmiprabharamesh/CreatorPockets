import type { NoteType, RankedSentence, SourceSentence } from './types.ts'
import {
  cosineSimilarity,
  countWords,
  jaccardSimilarity,
  normalizeComparisonText,
  roundScore,
  tokenize,
  tokenSet,
  topicKeywordsFromText,
} from './textUtils.ts'

export interface RankSentencesOptions {
  sentences: SourceSentence[]
  noteType: NoteType
  maxKeyPoints: number
  embeddings?: Map<string, number[]> | null
  actionIds?: Set<string>
  decisionIds?: Set<string>
  duplicateSimilarityThreshold?: number
}

export interface RankSentencesResult {
  keyPoints: RankedSentence[]
  summary: string
  duplicatesRemoved: number
}

const GENERAL_CUES = [
  /\b(?:key|main|important|primary|critical|essential|overall|summary|goal|objective|purpose|result|outcome|because|therefore|means|refers to|includes?|requires?|allows?|supports?|enables?)\b/i,
  /\b\d+(?:\.\d+)?%?\b/,
]

const MEETING_CUES = [
  /\b(?:decided|agreed|decision|approved|resolved|concluded|consensus|final)\b/i,
  /\b(?:action|owner|assigned|responsible|deadline|due|blocker|blocked|risk|issue|dependency|next step|follow[\s-]?up|milestone|launch|budget|timeline)\b/i,
  /\b(?:completed|status|progress|pending|delayed|postponed)\b/i,
]

const LECTURE_CUES = [
  /\b(?:defined as|refers to|means|is called|known as|consists of|includes?|process|principle|theorem|formula|law|theory|hypothesis|concept|function|structure|because|therefore|thus|results? in|causes?)\b/i,
  /\b(?:for example|for instance|such as|e\.g\.|i\.e\.)\b/i,
  /\b(?:first|second|third|next|then|finally|steps?)\b/i,
  /\b\d+(?:\.\d+)?%?\b/,
]

function cuePatternsFor(noteType: NoteType): RegExp[] {
  if (noteType === 'meeting') return MEETING_CUES
  if (noteType === 'lecture') return LECTURE_CUES
  return GENERAL_CUES
}

function normalizeByMax(values: number[]): number[] {
  const max = Math.max(0, ...values)
  if (max <= 0) return values.map(() => 0)
  return values.map((value) => value / max)
}

function hasConsistentEmbeddings(
  content: SourceSentence[],
  embeddings: Map<string, number[]> | null | undefined,
): Map<string, number[]> | null {
  if (!embeddings || embeddings.size === 0) return null
  let dimension = 0
  for (const sentence of content) {
    const vector = embeddings.get(sentence.id)
    if (!Array.isArray(vector) || vector.length === 0) return null
    if (vector.some((value) => !Number.isFinite(value))) return null
    if (dimension === 0) dimension = vector.length
    else if (vector.length !== dimension) return null
  }
  return embeddings
}

function buildCentroid(content: SourceSentence[], embeddings: Map<string, number[]>): number[] {
  const dimension = embeddings.get(content[0].id)?.length ?? 0
  const centroid = new Array<number>(dimension).fill(0)
  for (const sentence of content) {
    const vector = embeddings.get(sentence.id)
    if (!vector) continue
    for (let i = 0; i < dimension; i += 1) {
      centroid[i] += vector[i]
    }
  }
  return centroid
}

function isDuplicateText(
  candidateText: string,
  candidateTokens: Set<string>,
  candidateEmbedding: number[] | undefined,
  existing: { text: string; tokens: Set<string>; embedding: number[] | undefined },
  semanticThreshold: number,
): boolean {
  if (normalizeComparisonText(candidateText) === normalizeComparisonText(existing.text)) return true

  if (candidateEmbedding && existing.embedding && semanticThreshold > 0) {
    if (cosineSimilarity(candidateEmbedding, existing.embedding) >= semanticThreshold) return true
  }

  const smaller = candidateTokens.size <= existing.tokens.size ? candidateTokens : existing.tokens
  const larger = smaller === candidateTokens ? existing.tokens : candidateTokens
  if (smaller.size === 0) return false
  let intersection = 0
  for (const token of smaller) {
    if (larger.has(token)) intersection += 1
  }
  if (intersection >= 2 && intersection === smaller.size && smaller.size >= 4 && (larger.size - smaller.size) <= 1) {
    return true
  }
  return jaccardSimilarity(candidateTokens, existing.tokens) >= 0.75
}

export function rankSentences(options: RankSentencesOptions): RankSentencesResult {
  const content = options.sentences.filter((sentence) => !sentence.isHeading)
  if (content.length === 0) {
    return { keyPoints: [], summary: '', duplicatesRemoved: 0 }
  }

  const tokensById = new Map<string, string[]>()
  const tokenSetById = new Map<string, Set<string>>()
  const docFrequency = new Map<string, number>()
  const headingTokens = new Set<string>()

  for (const sentence of options.sentences) {
    if (sentence.isHeading) {
      for (const token of topicKeywordsFromText(sentence.text)) headingTokens.add(token)
    }
  }

  for (const sentence of content) {
    const tokens = tokenize(sentence.text)
    tokensById.set(sentence.id, tokens)
    tokenSetById.set(sentence.id, tokenSet(tokens))
    const unique = new Set(tokens)
    for (const token of unique) docFrequency.set(token, (docFrequency.get(token) ?? 0) + 1)
  }

  const termRawScores: number[] = []
  const cueRawScores: number[] = []
  const headingMatchCounts: number[] = []
  const positionScores: number[] = []
  const embeddingMap = hasConsistentEmbeddings(content, options.embeddings)
  const centroid = embeddingMap ? buildCentroid(content, embeddingMap) : null
  const cues = cuePatternsFor(options.noteType)
  const actionIds = options.actionIds ?? new Set<string>()
  const decisionIds = options.decisionIds ?? new Set<string>()

  for (let index = 0; index < content.length; index += 1) {
    const sentence = content[index]
    const tokens = tokensById.get(sentence.id) ?? []
    let termScore = 0
    for (const token of tokens) {
      const df = docFrequency.get(token) ?? 0
      const idf = Math.log(1 + content.length / (df + 1))
      termScore += idf
    }
    const words = countWords(sentence.text)
    if (words > 45) termScore *= 0.8
    termRawScores.push(termScore)

    let cueScore = 0
    for (const pattern of cues) {
      if (pattern.test(sentence.text)) cueScore += 1
    }
    if (options.noteType === 'meeting') {
      if (decisionIds.has(sentence.id)) cueScore += 1.5
      if (actionIds.has(sentence.id)) cueScore += 0.5
    } else if (options.noteType === 'general') {
      if (decisionIds.has(sentence.id) || actionIds.has(sentence.id)) cueScore += 0.4
    } else if (actionIds.has(sentence.id) || decisionIds.has(sentence.id)) {
      cueScore += 0.2
    }
    cueRawScores.push(cueScore)

    let headingMatches = 0
    const tokenSetForSentence = tokenSetById.get(sentence.id) ?? new Set<string>()
    for (const token of tokenSetForSentence) {
      if (headingTokens.has(token)) headingMatches += 1
    }
    headingMatchCounts.push(headingMatches)

    const position = content.length > 1 ? 1 - index / (content.length - 1) : 1
    positionScores.push(position)
  }

  const normalizedTerms = normalizeByMax(termRawScores)
  const normalizedCues = normalizeByMax(cueRawScores)
  const normalizedHeading = normalizeByMax(headingMatchCounts)
  const duplicateSemanticThreshold = options.duplicateSimilarityThreshold ?? 0.9

  const candidates: RankedSentence[] = content.map((sentence, index) => {
    const vector = embeddingMap?.get(sentence.id)
    let semanticScore: number | null = null
    if (vector && centroid) {
      semanticScore = Math.max(0, Math.min(1, cosineSimilarity(vector, centroid)))
    }

    const lexicalScore =
      0.5 * normalizedTerms[index] +
      0.25 * normalizedCues[index] +
      0.1 * normalizedHeading[index] +
      0.15 * positionScores[index]
    const finalScore =
      semanticScore !== null ? 0.6 * semanticScore + 0.4 * lexicalScore : lexicalScore

    const reasons: string[] = []
    if (semanticScore !== null) reasons.push('semantic relevance')
    if (termRawScores[index] > 0) reasons.push('key terms')
    if (cueRawScores[index] > 0) {
      if (options.noteType === 'meeting') reasons.push('meeting cue')
      else if (options.noteType === 'lecture') reasons.push('explanation cue')
      else reasons.push('summary cue')
    }
    if (headingMatchCounts[index] > 0) reasons.push('matches heading')

    return {
      ...sentence,
      rank: 0,
      score: roundScore(finalScore),
      lexicalScore: roundScore(lexicalScore),
      semanticScore: semanticScore === null ? null : roundScore(semanticScore),
      reasons,
    }
  })

  const sorted = [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.index - b.index
  })

  const selected: RankedSentence[] = []
  let duplicatesRemoved = 0
  const existing: Array<{ text: string; tokens: Set<string>; embedding: number[] | undefined }> = []

  for (const candidate of sorted) {
    if (selected.length >= options.maxKeyPoints) break
    const candidateTokens = tokenSetById.get(candidate.id) ?? new Set<string>()
    const candidateEmbedding = embeddingMap?.get(candidate.id)
    const duplicate = existing.some((item) =>
      isDuplicateText(candidate.text, candidateTokens, candidateEmbedding, item, duplicateSemanticThreshold),
    )
    if (duplicate) {
      duplicatesRemoved += 1
      continue
    }
    const ranked: RankedSentence = { ...candidate, rank: selected.length + 1 }
    selected.push(ranked)
    existing.push({ text: candidate.text, tokens: candidateTokens, embedding: candidateEmbedding })
  }

  const summary = [...selected]
    .sort((a, b) => a.index - b.index)
    .map((sentence) => sentence.text)
    .join(' ')

  return { keyPoints: selected, summary, duplicatesRemoved }
}
