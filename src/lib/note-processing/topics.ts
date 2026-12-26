import type { NoteTopic, SourceSentence } from './types.ts'
import {
  normalizeToken,
  roundScore,
  titleCaseFirst,
  topicKeywordsFromText,
} from './textUtils.ts'

interface KeywordStat {
  token: string
  score: number
  firstOrder: number
}

interface TopicDraft {
  keywords: KeywordStat[]
  sentenceIds: string[]
  sentenceSet: Set<string>
  score: number
}

interface RawToken {
  raw: string
  canonical: string
}

interface Analysis {
  sentence: SourceSentence
  tokenSet: Set<string>
}

function isTopicEligible(rawToken: string, canonical: string): boolean {
  if (canonical.length < 3 || /^\d+$/.test(canonical)) return false
  const eligible = topicKeywordsFromText(rawToken)
  return eligible.length > 0 && eligible[0] === canonical
}

function splitEligibleRuns(text: string): RawToken[][] {
  const runs: RawToken[][] = []
  let current: RawToken[] = []
  const regex = /[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g
  let match: RegExpExecArray | null = regex.exec(text)
  while (match) {
    const raw = match[0]
    const canonical = normalizeToken(raw)
    if (isTopicEligible(raw, canonical)) {
      current.push({ raw: raw.toLowerCase(), canonical })
    } else if (current.length > 0) {
      runs.push(current)
      current = []
    }
    match = regex.exec(text)
  }
  if (current.length > 0) runs.push(current)
  return runs
}

function findTopicLabel(draft: TopicDraft, analyses: Map<string, Analysis>): string {
  const primary = draft.keywords[0]?.token
  if (!primary) return 'Topic'

  const phraseCounts = new Map<string, { count: number; display: string; firstIndex: number }>()
  const orderedIds = [...draft.sentenceSet].sort((a, b) => {
    return (analyses.get(a)?.sentence.index ?? 0) - (analyses.get(b)?.sentence.index ?? 0)
  })

  for (const id of orderedIds) {
    const analysis = analyses.get(id)
    if (!analysis) continue
    const runs = splitEligibleRuns(analysis.sentence.text)
    for (const run of runs) {
      for (let i = 0; i + 1 < run.length; i += 1) {
        const left = run[i]
        const right = run[i + 1]
        if (left.canonical !== primary && right.canonical !== primary) continue
        const key = `${left.canonical} ${right.canonical}`
        const display = `${left.raw} ${right.raw}`
        const existing = phraseCounts.get(key)
        if (existing) {
          existing.count += 1
        } else {
          phraseCounts.set(key, {
            count: 1,
            display,
            firstIndex: analysis.sentence.index,
          })
        }
      }
    }
  }

  const candidates = [...phraseCounts.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    if (a.firstIndex !== b.firstIndex) return a.firstIndex - b.firstIndex
    return a.display.localeCompare(b.display)
  })

  if (candidates.length > 0) {
    return titleCaseFirst(candidates[0].display)
  }
  return titleCaseFirst(primary)
}

export function identifyTopics(
  sentences: SourceSentence[],
  maxTopics = 5,
  excludeTokens: Iterable<string> = [],
): NoteTopic[] {
  if (sentences.length === 0 || maxTopics <= 0) return []

  const excluded = new Set<string>()
  for (const token of excludeTokens) {
    const canonical = normalizeToken(token)
    if (canonical) excluded.add(canonical)
  }

  const analyses = new Map<string, Analysis>()
  for (const sentence of sentences) {
    const tokens = topicKeywordsFromText(sentence.text).filter((token) => !excluded.has(token))
    analyses.set(sentence.id, { sentence, tokenSet: new Set(tokens) })
  }

  const content = sentences.filter((sentence) => !sentence.isHeading)
  const headings = sentences.filter((sentence) => sentence.isHeading)
  const headingWeight = 0.75
  const totalDocs = Math.max(1, content.length + headings.length * 0.5)

  const contentTf = new Map<string, number>()
  const headingTf = new Map<string, number>()
  const contentDf = new Map<string, number>()
  const headingDf = new Map<string, number>()
  const firstOrder = new Map<string, number>()
  let tokenOrderCounter = 0

  const recordTokens = (
    tokens: string[],
    tf: Map<string, number>,
    df: Map<string, number>,
    weight: number,
  ): void => {
    const unique = new Set(tokens)
    for (const token of tokens) {
      if (excluded.has(token)) continue
      tf.set(token, (tf.get(token) ?? 0) + weight)
      if (!firstOrder.has(token)) {
        firstOrder.set(token, tokenOrderCounter)
        tokenOrderCounter += 1
      }
    }
    for (const token of unique) {
      if (excluded.has(token)) continue
      df.set(token, (df.get(token) ?? 0) + weight)
    }
  }

  for (const sentence of sentences) {
    const tokens = topicKeywordsFromText(sentence.text).filter((token) => !excluded.has(token))
    if (sentence.isHeading) {
      recordTokens(tokens, headingTf, headingDf, headingWeight)
    } else {
      recordTokens(tokens, contentTf, contentDf, 1)
    }
  }

  const keywords: KeywordStat[] = []
  const allTokens = new Set([...contentTf.keys(), ...headingTf.keys()])
  for (const token of allTokens) {
    const tf = (contentTf.get(token) ?? 0) + (headingTf.get(token) ?? 0) * headingWeight
    const df = (contentDf.get(token) ?? 0) + (headingDf.get(token) ?? 0) * headingWeight * 0.5
    const idf = Math.log(1 + totalDocs / Math.max(0.5, df))
    const score = tf * (idf + 0.35)
    if (score <= 0) continue
    keywords.push({ token, score, firstOrder: firstOrder.get(token) ?? Number.MAX_SAFE_INTEGER })
  }

  keywords.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.firstOrder !== b.firstOrder) return a.firstOrder - b.firstOrder
    return a.token.localeCompare(b.token)
  })

  const drafts: TopicDraft[] = []
  const keywordLimit = Math.max(30, maxTopics * 6)

  for (const keyword of keywords.slice(0, keywordLimit)) {
    const supportIds = new Set<string>()
    for (const [id, analysis] of analyses) {
      if (analysis.tokenSet.has(keyword.token)) supportIds.add(id)
    }
    if (supportIds.size === 0) continue

    let target: TopicDraft | null = null
    let bestSimilarity = 0
    for (const draft of drafts) {
      let intersection = 0
      for (const id of supportIds) {
        if (draft.sentenceSet.has(id)) intersection += 1
      }
      if (intersection === 0) continue
      const union = supportIds.size + draft.sentenceSet.size - intersection
      const similarity = union > 0 ? intersection / union : 0
      const containment = intersection / Math.min(supportIds.size, draft.sentenceSet.size)
      const singleContained =
        supportIds.size === 1 && intersection === 1 && draft.sentenceSet.has([...supportIds][0])
      const shouldMerge =
        singleContained || similarity >= 0.5 || (containment >= 0.8 && intersection >= 2)
      if (shouldMerge && (target === null || similarity > bestSimilarity)) {
        bestSimilarity = similarity
        target = draft
      }
    }

    if (target) {
      target.keywords.push(keyword)
      target.score += keyword.score
      for (const id of supportIds) {
        if (!target.sentenceSet.has(id)) {
          target.sentenceSet.add(id)
          target.sentenceIds.push(id)
        }
      }
    } else {
      drafts.push({
        keywords: [keyword],
        sentenceIds: [...supportIds],
        sentenceSet: supportIds,
        score: keyword.score,
      })
    }
  }

  const sortedDrafts = drafts
    .map((draft) => ({
      draft,
      firstSentenceIndex: Math.min(
        ...draft.sentenceIds.map((id) => analyses.get(id)?.sentence.index ?? Number.MAX_SAFE_INTEGER),
      ),
    }))
    .sort((a, b) => {
      if (b.draft.score !== a.draft.score) return b.draft.score - a.draft.score
      return a.firstSentenceIndex - b.firstSentenceIndex
    })
    .slice(0, maxTopics)

  return sortedDrafts.map(({ draft }, index) => {
    const topicKeywords = draft.keywords.slice(0, 6).map((keyword) => keyword.token)
    const sentenceIds = [...draft.sentenceIds].sort((a, b) => {
      return (analyses.get(a)?.sentence.index ?? 0) - (analyses.get(b)?.sentence.index ?? 0)
    })
    return {
      id: `topic-${index + 1}`,
      label: findTopicLabel(draft, analyses),
      keywords: topicKeywords,
      sentenceIds,
      score: roundScore(draft.score),
    }
  })
}
