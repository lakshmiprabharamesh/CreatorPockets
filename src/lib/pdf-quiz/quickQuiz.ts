import type {
  QuizConfig,
  QuizDifficulty,
  QuizGenerationResult,
  QuizQuestion,
} from './types'

interface SentenceItem {
  text: string
  normalized: string
  tokens: string[]
  score: number
  index: number
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'has', 'was', 'were', 'are',
  'but', 'not', 'you', 'your', 'their', 'its', 'into', 'about', 'than', 'then', 'them',
  'they', 'when', 'what', 'which', 'while', 'where', 'who', 'will', 'would', 'can', 'could',
  'should', 'may', 'might', 'also', 'such', 'more', 'most', 'other', 'some', 'many', 'each',
  'over', 'under', 'between', 'within', 'through', 'during', 'using', 'used', 'use', 'based',
  'these', 'those', 'there', 'here', 'been', 'being', 'does', 'did', 'done', 'had', 'per',
  'via', 'one', 'two', 'three', 'four', 'five', 'pdf', 'page', 'pages',
])

function normalizeWhitespace(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenize(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t))
}

function splitSentences(text: string): string[] {
  const cleaned = normalizeWhitespace(text)
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  const matches = cleaned.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)
  if (!matches) return [cleaned]
  return matches.map((s) => s.trim()).filter(Boolean)
}

function isGoodSentence(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length < 8 || words.length > 36) return false
  if (text.length < 45 || text.length > 280) return false
  if (/^\s*[-*•]/.test(text)) return false
  if ((text.match(/[,:;]/g) ?? []).length > 5) return false
  if (/https?:\/\/|www\./i.test(text)) return false
  const letters = (text.match(/[A-Za-z]/g) ?? []).length
  if (letters < text.length * 0.55) return false
  // Avoid lines that look like headings/toc noise
  if (/^[A-Z0-9\s\-:]{8,}$/.test(text) && words.length < 12) return false
  return true
}

function scoreSentence(text: string, tokens: string[], freq: Map<string, number>): number {
  let score = 0
  const unique = new Set(tokens)
  for (const token of unique) score += Math.min(freq.get(token) ?? 0, 6)
  if (/\b(is|are|was|were|means|refers to|defined as|consists of|includes|involves|causes|leads to|results in)\b/i.test(text)) score += 4
  if (/\b\d+(?:\.\d+)?%?\b/.test(text)) score += 2
  if (/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\b/.test(text)) score += 1
  if (text.length > 180) score -= 2
  return score
}

function pickTopSentences(sentences: SentenceItem[], limit: number): SentenceItem[] {
  const picked: SentenceItem[] = []
  const usedTokens = new Set<string>()
  for (const sentence of sentences) {
    if (picked.length >= limit) break
    const overlap = sentence.tokens.filter((t) => usedTokens.has(t)).length
    if (picked.length > 0 && overlap > Math.max(2, Math.floor(sentence.tokens.length * 0.6))) continue
    picked.push(sentence)
    for (const token of sentence.tokens) usedTokens.add(token)
  }
  // Fill if overlap filter removed too many
  for (const sentence of sentences) {
    if (picked.length >= limit) break
    if (!picked.some((p) => p.normalized === sentence.normalized)) picked.push(sentence)
  }
  return picked
}

function truncate(text: string, max = 180): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 1).trimEnd()}…`
}

function cleanOptionText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().replace(/[.]+$/g, '')
}

function buildKeywordDistractors(
  correctTokens: string[],
  pool: string[],
  count: number,
  avoid: Set<string>,
): string[] {
  const distractors: string[] = []
  for (const candidate of pool) {
    const normalized = normalizeForMatch(candidate)
    if (!normalized || avoid.has(normalized)) continue
    if (correctTokens.some((t) => normalized.includes(t) || t.includes(normalized))) continue
    distractors.push(cleanOptionText(candidate))
    avoid.add(normalized)
    if (distractors.length >= count) break
  }
  return distractors
}

function makeDefinitionQuestion(sentence: SentenceItem, fallbackTerms: string[]): QuizQuestion | null {
  const patterns = [
    /^(?<term>[A-Z][A-Za-z0-9\- ]{2,60}?)\s+(?:is|are|refers to|means|is defined as)\s+(?<def>.+)$/i,
    /^(?<term>[A-Z][A-Za-z0-9\- ]{2,60}?)\s*[:\-–]\s*(?<def>.+)$/i,
  ]
  for (const pattern of patterns) {
    const match = sentence.text.match(pattern)
    const term = cleanOptionText(match?.groups?.term ?? '')
    const definition = cleanOptionText(match?.groups?.def ?? '')
    if (!term || !definition) continue
    const termWords = term.split(/\s+/).filter(Boolean)
    if (termWords.length < 1 || termWords.length > 7) continue
    if (definition.split(/\s+/).length < 5) continue
    const distractors = buildKeywordDistractors(tokenize(term), fallbackTerms, 3, new Set([normalizeForMatch(term)]))
    if (distractors.length < 3) continue
    const options = shuffle([term, ...distractors]).slice(0, 4)
    return {
      id: '',
      type: 'multiple-choice',
      question: `Which term is best described by: "${truncate(definition, 160)}"?`,
      options,
      correctAnswer: term,
      explanation: `The source states that ${term} ${sentence.text.slice(term.length).trim()}`,
      evidence: sentence.text,
    }
  }
  return null
}

function makeFactualMcq(
  sentence: SentenceItem,
  allSentences: SentenceItem[],
  termPool: string[],
): QuizQuestion | null {
  const tokens = sentence.tokens.filter((t) => t.length >= 4)
  if (tokens.length === 0) return null
  // Prefer a capitalized term or a distinctive token
  const capitalized = sentence.text.match(/\b[A-Z][a-z][A-Za-z0-9-]{2,}\b/g)?.find((w) => !STOP_WORDS.has(w.toLowerCase())) ?? null
  const answer = cleanOptionText(capitalized ?? tokens.sort((a, b) => b.length - a.length)[0])
  if (!answer || answer.length < 3) return null

  const answerNorm = normalizeForMatch(answer)
  const questionText = sentence.text.replace(new RegExp(`\\b${escapeRegExp(answer)}\\b`, 'i'), '_____')
  if (questionText === sentence.text) {
    // fallback: ask about sentence main point
    const distractorSentences = allSentences
      .filter((s) => s.normalized !== sentence.normalized)
      .slice(0, 12)
      .map((s) => truncate(s.text, 110))
    const distractors = distractorSentences.filter((d) => normalizeForMatch(d) !== normalizeForMatch(truncate(sentence.text, 110))).slice(0, 3)
    if (distractors.length < 3) return null
    const correct = truncate(sentence.text, 110)
    const options = shuffle([correct, ...distractors]).slice(0, 4)
    return {
      id: '',
      type: 'multiple-choice',
      question: 'Which statement is supported by the document?',
      options,
      correctAnswer: correct,
      explanation: 'This statement appears directly in the uploaded PDF.',
      evidence: sentence.text,
    }
  }

  const distractors = buildKeywordDistractors([answerNorm], termPool, 3, new Set([answerNorm]))
  if (distractors.length < 3) return null
  const options = shuffle([answer, ...distractors]).slice(0, 4)
  return {
    id: '',
    type: 'multiple-choice',
    question: `Complete the statement from the document: ${truncate(questionText, 180)}`,
    options,
    correctAnswer: answer,
    explanation: `The document uses "${answer}" in this context.`,
    evidence: sentence.text,
  }
}

function mutateSentence(sentence: SentenceItem, replacementPool: string[]): string | null {
  let mutated = sentence.text
  let changed = false

  // Numeric mutation
  mutated = mutated.replace(/\b(\d+(?:\.\d+)?)\b/, (_m, num: string) => {
    const n = Number(num)
    if (!Number.isFinite(n)) return _m
    changed = true
    if (n === 0) return '1'
    if (n <= 10) return String(n + 1)
    return String(Math.max(1, Math.round(n * 0.8)))
  })

  // Negation/antonym-lite mutation
  if (!changed) {
    const swaps: Array<[RegExp, string]> = [
      [/\bcan\b/i, 'cannot'],
      [/\bcannot\b/i, 'can'],
      [/\balways\b/i, 'never'],
      [/\bnever\b/i, 'always'],
      [/\bincreases\b/i, 'decreases'],
      [/\bdecreases\b/i, 'increases'],
      [/\bimproves\b/i, 'worsens'],
      [/\breduces\b/i, 'increases'],
      [/\btrue\b/i, 'false'],
      [/\bfalse\b/i, 'true'],
    ]
    for (const [pattern, replacement] of swaps) {
      if (pattern.test(mutated)) {
        mutated = mutated.replace(pattern, replacement)
        changed = true
        break
      }
    }
  }

  // Keyword replacement mutation
  if (!changed) {
    const candidate = sentence.tokens.find((t) => t.length >= 5)
    const replacement = replacementPool.find((t) => {
      const n = normalizeForMatch(t)
      return n && !sentence.tokens.includes(n) && n !== normalizeForMatch(candidate ?? '')
    })
    if (candidate && replacement) {
      mutated = mutated.replace(new RegExp(`\\b${escapeRegExp(candidate)}\\b`, 'i'), replacement)
      changed = mutated !== sentence.text
    }
  }

  if (!changed) return null
  mutated = mutated.replace(/\s+/g, ' ').trim()
  if (normalizeForMatch(mutated) === sentence.normalized) return null
  return mutated
}

function makeTrueFalseQuestion(
  sentence: SentenceItem,
  shouldBeTrue: boolean,
  replacementPool: string[],
): QuizQuestion | null {
  let statement = sentence.text
  let correct: 'True' | 'False' = 'True'
  if (shouldBeTrue) {
    correct = 'True'
  } else {
    const mutated = mutateSentence(sentence, replacementPool)
    if (!mutated) return null
    statement = mutated
    correct = 'False'
  }
  return {
    id: '',
    type: 'true-false',
    question: `True or False: ${truncate(statement, 220)}`,
    options: ['True', 'False'],
    correctAnswer: correct,
    explanation:
      correct === 'True'
        ? 'This statement matches information stated in the document.'
        : 'This statement conflicts with the document evidence shown below.',
    evidence: sentence.text,
  }
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function difficultySentenceLimit(difficulty: QuizDifficulty, total: number): number {
  if (difficulty === 'easy') return Math.max(total * 3, 20)
  if (difficulty === 'medium') return Math.max(total * 4, 30)
  return Math.max(total * 5, 40)
}

function makeQuestionId(index: number): string {
  return `q-${index + 1}-${Math.random().toString(36).slice(2, 8)}`
}

export function generateQuickQuiz(sourceText: string, config: QuizConfig): QuizGenerationResult {
  const text = normalizeWhitespace(sourceText)
  const rawSentences = splitSentences(text).filter(isGoodSentence)
  const uniqueMap = new Map<string, string>()
  for (const sentence of rawSentences) {
    const key = normalizeForMatch(sentence)
    if (!key || uniqueMap.has(key)) continue
    uniqueMap.set(key, sentence)
  }
  const uniqueSentences = Array.from(uniqueMap.values())
  const warnings: string[] = []

  if (uniqueSentences.length < 3) {
    return {
      mode: 'quick',
      questions: [],
      warnings: ['Not enough readable text was found in this PDF to generate a reliable quiz. Try a longer text-based PDF.'],
    }
  }

  const freq = new Map<string, number>()
  const tokenized = uniqueSentences.map((sentence, index) => {
    const tokens = tokenize(sentence)
    const seen = new Set(tokens)
    for (const token of seen) freq.set(token, (freq.get(token) ?? 0) + 1)
    return { sentence, tokens, index }
  })

  const ranked: SentenceItem[] = tokenized
    .map(({ sentence, tokens, index }) => ({
      text: sentence,
      normalized: normalizeForMatch(sentence),
      tokens,
      score: scoreSentence(sentence, tokens, freq),
      index,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)

  const candidateCount = Math.min(ranked.length, difficultySentenceLimit(config.difficulty, config.questionCount))
  const selected = pickTopSentences(ranked.slice(0, candidateCount), Math.max(config.questionCount * 2, 12))
  const termPool = Array.from(freq.entries())
    .filter(([, count]) => count >= 1)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([token]) => token)
    .slice(0, 120)

  const questions: QuizQuestion[] = []
  const seenQuestionKeys = new Set<string>()

  const wantTypes: Array<'multiple-choice' | 'true-false'> = []
  for (let i = 0; i < config.questionCount; i += 1) {
    if (config.questionType === 'multiple-choice') wantTypes.push('multiple-choice')
    else if (config.questionType === 'true-false') wantTypes.push('true-false')
    else wantTypes.push(i % 2 === 0 ? 'multiple-choice' : 'true-false')
  }

  let tfTrueToggle = false
  for (let i = 0; i < wantTypes.length; i += 1) {
    const type = wantTypes[i]
    const sentence = selected[i % selected.length]
    if (!sentence) break

    let question: QuizQuestion | null = null
    if (type === 'multiple-choice') {
      question = makeDefinitionQuestion(sentence, termPool) ?? makeFactualMcq(sentence, selected, termPool)
      // fallback to TF converted as MCQ-like not necessary; try TF if MCQ fails
      if (!question) {
        question = makeTrueFalseQuestion(sentence, true, termPool)
      }
    } else {
      question = makeTrueFalseQuestion(sentence, tfTrueToggle, termPool)
      tfTrueToggle = !tfTrueToggle
      if (!question) question = makeTrueFalseQuestion(sentence, true, termPool)
      if (!question) question = makeFactualMcq(sentence, selected, termPool)
    }

    if (!question) continue
    // Enforce requested type when possible
    if (config.questionType !== 'mixed' && question.type !== config.questionType) {
      // try one alternate generation for strict type
      if (config.questionType === 'true-false') {
        question = makeTrueFalseQuestion(sentence, tfTrueToggle, termPool) ?? makeTrueFalseQuestion(sentence, true, termPool)
        tfTrueToggle = !tfTrueToggle
      } else {
        question = makeDefinitionQuestion(sentence, termPool) ?? makeFactualMcq(sentence, selected, termPool)
      }
    }
    if (!question) continue
    if (config.questionType !== 'mixed' && question.type !== config.questionType) continue

    const key = normalizeForMatch(question.question)
    if (!key || seenQuestionKeys.has(key)) continue
    if (!question.options.includes(question.correctAnswer)) continue
    if (new Set(question.options.map((o) => normalizeForMatch(o))).size !== question.options.length) continue
    if (!normalizeForMatch(question.evidence)) continue

    seenQuestionKeys.add(key)
    questions.push({ ...question, id: makeQuestionId(questions.length) })
    if (questions.length >= config.questionCount) break
  }

  // Second pass: fill remaining slots with any valid type-compatible questions
  if (questions.length < config.questionCount) {
    for (const sentence of selected) {
      if (questions.length >= config.questionCount) break
      const candidates: Array<QuizQuestion | null> = []
      if (config.questionType !== 'true-false') {
        candidates.push(makeDefinitionQuestion(sentence, termPool))
        candidates.push(makeFactualMcq(sentence, selected, termPool))
      }
      if (config.questionType !== 'multiple-choice') {
        candidates.push(makeTrueFalseQuestion(sentence, true, termPool))
        candidates.push(makeTrueFalseQuestion(sentence, false, termPool))
      }
      for (const candidate of candidates) {
        if (!candidate) continue
        if (config.questionType !== 'mixed' && candidate.type !== config.questionType) continue
        const key = normalizeForMatch(candidate.question)
        if (seenQuestionKeys.has(key)) continue
        if (!candidate.options.includes(candidate.correctAnswer)) continue
        if (new Set(candidate.options.map((o) => normalizeForMatch(o))).size !== candidate.options.length) continue
        seenQuestionKeys.add(key)
        questions.push({ ...candidate, id: makeQuestionId(questions.length) })
        if (questions.length >= config.questionCount) break
      }
    }
  }

  if (questions.length < config.questionCount) {
    warnings.push(
      `Only ${questions.length} reliable ${questions.length === 1 ? 'question was' : 'questions were'} generated from this PDF. The source text may be too short, repetitive, or not factual enough for more.`,
    )
  }

  if (config.difficulty !== 'easy') {
    warnings.push('Quick Quiz difficulty is approximate and uses deterministic heuristics (not AI reasoning).')
  }

  return { mode: 'quick', questions, warnings }
}

export function validateQuestionAgainstSource(
  question: QuizQuestion,
  sourceText: string,
): { ok: boolean; reason?: string } {
  const normalizedSource = normalizeForMatch(sourceText)
  if (!question.question.trim()) return { ok: false, reason: 'Missing question' }
  if (!question.explanation.trim()) return { ok: false, reason: 'Missing explanation' }
  if (!question.evidence.trim()) return { ok: false, reason: 'Missing evidence' }
  if (question.type === 'true-false') {
    if (question.options.length !== 2) return { ok: false, reason: 'Invalid true/false options' }
  } else {
    if (question.options.length < 3 || question.options.length > 5) return { ok: false, reason: 'Invalid option count' }
  }
  if (!question.options.includes(question.correctAnswer)) return { ok: false, reason: 'Correct answer missing from options' }
  const normalizedOptions = question.options.map((o) => normalizeForMatch(o))
  if (new Set(normalizedOptions).size !== normalizedOptions.length) return { ok: false, reason: 'Duplicate options' }
  const evidenceNorm = normalizeForMatch(question.evidence)
  if (evidenceNorm.length < 20) return { ok: false, reason: 'Evidence too short' }
  if (!normalizedSource.includes(evidenceNorm)) {
    // allow partial evidence match by requiring most tokens present
    const evidenceTokens = tokenize(question.evidence)
    if (evidenceTokens.length < 4) return { ok: false, reason: 'Evidence not found in source' }
    const found = evidenceTokens.filter((t) => normalizedSource.includes(t)).length
    if (found / evidenceTokens.length < 0.75) return { ok: false, reason: 'Evidence not grounded in source' }
  }
  // basic answer grounding
  const answerTokens = tokenize(question.correctAnswer)
  if (answerTokens.length > 0) {
    const answerFound = answerTokens.filter((t) => normalizedSource.includes(t)).length
    if (answerFound === 0 && !normalizedSource.includes(normalizeForMatch(question.correctAnswer))) {
      return { ok: false, reason: 'Answer not grounded in source' }
    }
  }
  return { ok: true }
}

export function normalizeAiQuestions(
  raw: unknown,
  sourceText: string,
  config: QuizConfig,
): { questions: QuizQuestion[]; warnings: string[] } {
  const warnings: string[] = []
  const items = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { questions?: unknown[] }).questions)
      ? ((raw as { questions: unknown[] }).questions)
      : []

  const out: QuizQuestion[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Record<string, unknown>
    const typeRaw = String(obj.type ?? '').toLowerCase().trim()
    const type: 'multiple-choice' | 'true-false' | null =
      typeRaw === 'true-false' || typeRaw === 'true_false' || typeRaw === 'tf'
        ? 'true-false'
        : typeRaw === 'multiple-choice' || typeRaw === 'multiple_choice' || typeRaw === 'mcq'
          ? 'multiple-choice'
          : null
    if (!type) continue
    if (config.questionType !== 'mixed' && type !== config.questionType) continue

    const question = String(obj.question ?? '').trim()
    const explanation = String(obj.explanation ?? '').trim()
    const evidence = String(obj.evidence ?? obj.source_excerpt ?? obj.excerpt ?? '').trim()
    let options = Array.isArray(obj.options) ? obj.options.map((o) => cleanOptionText(String(o))) : []
    options = options.filter(Boolean)
    if (type === 'true-false') options = ['True', 'False']
    const correctAnswer = cleanOptionText(String(obj.correctAnswer ?? obj.answer ?? ''))
    const candidate: QuizQuestion = {
      id: makeQuestionId(out.length),
      type,
      question,
      options,
      correctAnswer: type === 'true-false' ? (correctAnswer.toLowerCase() === 'true' ? 'True' : 'False') : correctAnswer,
      explanation,
      evidence,
    }
    const key = normalizeForMatch(candidate.question)
    if (!key || seen.has(key)) continue
    const validation = validateQuestionAgainstSource(candidate, sourceText)
    if (!validation.ok) continue
    seen.add(key)
    out.push(candidate)
    if (out.length >= config.questionCount) break
  }

  if (out.length === 0) warnings.push('AI output did not contain valid, source-grounded questions.')
  return { questions: out, warnings }
}

export function pickSourceChunks(text: string, maxChunks: number, maxCharsPerChunk = 1400): string[] {
  const sentences = splitSentences(normalizeWhitespace(text)).filter(isGoodSentence)
  if (sentences.length === 0) return []
  const freq = new Map<string, number>()
  const items = sentences.map((s) => {
    const tokens = tokenize(s)
    for (const t of new Set(tokens)) freq.set(t, (freq.get(t) ?? 0) + 1)
    return { s, tokens }
  })
  const ranked = items
    .map((it, index) => ({ ...it, index, score: scoreSentence(it.s, it.tokens, freq) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)

  const selected: string[] = []
  const used = new Set<number>()
  for (const item of ranked) {
    if (selected.length >= maxChunks * 3) break
    if (used.has(item.index)) continue
    selected.push(item.s)
    used.add(item.index)
  }
  const ordered = selected
    .map((s) => ({ s, index: sentences.indexOf(s) }))
    .sort((a, b) => a.index - b.index)
    .map((x) => x.s)

  const chunks: string[] = []
  let current = ''
  for (const sentence of ordered) {
    if (!current) current = sentence
    else if ((current + ' ' + sentence).length <= maxCharsPerChunk) current = `${current} ${sentence}`
    else {
      chunks.push(current)
      current = sentence
      if (chunks.length >= maxChunks) break
    }
  }
  if (current && chunks.length < maxChunks) chunks.push(current)
  return chunks.slice(0, maxChunks)
}
