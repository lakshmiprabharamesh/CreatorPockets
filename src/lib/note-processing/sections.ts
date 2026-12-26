import type { NoteExcerpt, SourceSentence } from './types.ts'
import { normalizeComparisonText } from './textUtils.ts'

const REMINDER_START_RE =
  /^(?:reminder\s*[:\-–—]\s*|reminder\s+to\s+|remember\s+to\s+|don['’]t\s+forget\s+to\s+|do\s+not\s+forget\s+to\s+|note\s+to\s+self\s*[:\-–—]\s*|make\s+sure\s+to\s+)/i

const QUESTION_MARKER_RE =
  /^(?:open\s+question|unresolved(?:\s+question)?|to\s+be\s+(?:decided|determined|confirmed)|tbd)\s*[:,\-–—]/i

const UNRESOLVED_CUE_RE =
  /\b(?:unresolved\s+question|open\s+question|decision\s+pending|still\s+(?:need|needs|have|has)\s+to\s+(?:decide|determine|confirm|clarify)|need(?:s)?\s+to\s+(?:decide|determine|confirm|clarify)|not\s+yet\s+(?:decided|determined|confirmed)|to\s+be\s+(?:decided|determined|confirmed)|tbd|tbc)\b/i

const DEFINITION_CUE_RE =
  /\b(?:is|are)\s+(?:defined\s+as|known\s+as|called)\b|\b(?:refers?|referred)\s+to\b|\bmeans\b|\bconsists?\s+of\b|\b(?:is|are)\s+(?:the\s+)?(?:process|scientific\s+study|study|branch|method|technique|principle|theory|law|concept|phenomenon|term|condition|state|structure|function|organ|cell|molecule|compound|element|substance|force|energy|reaction|equation|formula|relationship|property|characteristic)\b/i

const DEFINITIVE_ARTICLE_START_RE =
  /^(?:The|A|An)\s+[A-Za-z][\w'’.-]*(?:\s+[A-Za-z][\w'’.-]*){0,4}\s+(?:is|are)\s+(?:a|an|the)\s+[A-Za-z]/i

const BROAD_DEFINITION_START_RE =
  /^[A-Z][A-Za-z][\w'’.-]*(?:\s+[A-Za-z][\w'’.-]*){0,3}\s+(?:is|are)\s+(?:a|an|the)\s+[A-Za-z]/

const DEFINITION_EXCLUDE_RE =
  /\b(?:will|should|could|would|might|must|going\s+to|need\s+to|has\s+to|have\s+to)\b/i

const EXAMPLE_CUE_RE =
  /\b(?:for\s+example|for\s+instance|such\s+as|as\s+an\s+example|to\s+illustrate|consider\s+(?:the\s+case|a\s+case))\b|\b(?:e\.g\.|example\s*[:\-–—])/i

const EXPLANATION_CUE_RE =
  /\b(?:because|therefore|thus|hence|consequently|as\s+a\s+result|results?\s+in|leads?\s+to|causes?|due\s+to|so\s+that|which\s+means|that\s+means|in\s+order\s+to|explains?\s+why|happens?\s+when|occurs?\s+when|allows?|enables?|helps?|depends?\s+on|is\s+used\s+to|are\s+used\s+to|used\s+for|function(?:s)?\s+(?:by|to|as))\b/i

const EXPLANATION_PROCESS_RE =
  /\b(?:process\s+by\s+which|by\s+which|converts?|transforms?|absorbs?|produces?|releases?|stores?|uses?|requires?|provides?)\b/i

function excerptId(prefix: string, sentence: SourceSentence): string {
  return `${prefix}-${sentence.id}`
}

function makeExcerpt(prefix: string, sentence: SourceSentence, text = sentence.text): NoteExcerpt {
  return {
    id: excerptId(prefix, sentence),
    text,
    sourceText: sentence.text,
    sourceSentenceId: sentence.id,
  }
}

function uniqueExcerpts(items: Array<NoteExcerpt | null>): NoteExcerpt[] {
  const result: NoteExcerpt[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (!item) continue
    const key = normalizeComparisonText(item.text)
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

function contentSentences(sentences: SourceSentence[]): SourceSentence[] {
  return sentences.filter((sentence) => !sentence.isHeading && sentence.text.trim().length > 0)
}

function stripReminderMarker(text: string): string {
  const match = REMINDER_START_RE.exec(text)
  if (!match) return text.trim()
  const rest = text.slice(match[0].length).trim()
  return rest || text.trim()
}

export function extractReminders(sentences: SourceSentence[]): NoteExcerpt[] {
  return uniqueExcerpts(
    contentSentences(sentences).map((sentence) => {
      if (!REMINDER_START_RE.test(sentence.text)) return null
      return makeExcerpt('reminder', sentence, stripReminderMarker(sentence.text))
    }),
  )
}

export function extractUnresolvedQuestions(sentences: SourceSentence[]): NoteExcerpt[] {
  const content = contentSentences(sentences)
  return uniqueExcerpts(
    content.map((sentence, index) => {
      const text = sentence.text.trim()
      if (/\b(?:resolved|answered|closed)\b/i.test(text)) return null
      if (QUESTION_MARKER_RE.test(text)) {
        const rest = text.replace(QUESTION_MARKER_RE, '').trim()
        return makeExcerpt('question', sentence, rest || text)
      }
      // A question mid-conversation may be answered in the next sentence.
      if (index === content.length - 1 && /^(?:who|what|where|when|which|how|why)\b.+\?$/i.test(text)) {
        return makeExcerpt('question', sentence)
      }
      if (UNRESOLVED_CUE_RE.test(text)) return makeExcerpt('question', sentence)
      return null
    }),
  )
}

export function extractDefinitions(sentences: SourceSentence[]): NoteExcerpt[] {
  return uniqueExcerpts(
    contentSentences(sentences).map((sentence) => {
      const text = sentence.text.trim()
      if (text.endsWith('?') || DEFINITION_EXCLUDE_RE.test(text) || EXAMPLE_CUE_RE.test(text)) return null
      if (DEFINITION_CUE_RE.test(text)) return makeExcerpt('definition', sentence)
      if (DEFINITIVE_ARTICLE_START_RE.test(text)) return makeExcerpt('definition', sentence)
      if (text.split(/\s+/).length <= 26 && BROAD_DEFINITION_START_RE.test(text)) {
        return makeExcerpt('definition', sentence)
      }
      return null
    }),
  )
}

export function extractExamples(sentences: SourceSentence[]): NoteExcerpt[] {
  return uniqueExcerpts(
    contentSentences(sentences).map((sentence) => {
      if (!EXAMPLE_CUE_RE.test(sentence.text)) return null
      return makeExcerpt('example', sentence)
    }),
  )
}

export function extractExplanations(sentences: SourceSentence[]): NoteExcerpt[] {
  const seen = new Set<string>()
  const definitions = new Set(extractDefinitions(sentences).map((item) => item.sourceSentenceId))
  const examples = new Set(extractExamples(sentences).map((item) => item.sourceSentenceId))
  const collected: Array<NoteExcerpt | null> = []

  for (const sentence of contentSentences(sentences)) {
    if (seen.has(sentence.id)) continue
    if (definitions.has(sentence.id) || examples.has(sentence.id)) continue
    const text = sentence.text.trim()
    if (text.endsWith('?') || EXAMPLE_CUE_RE.test(text)) continue
    if (EXPLANATION_CUE_RE.test(text)) {
      seen.add(sentence.id)
      collected.push(makeExcerpt('explanation', sentence))
      continue
    }
    if (EXPLANATION_PROCESS_RE.test(text) && !DEFINITIVE_ARTICLE_START_RE.test(text)) {
      seen.add(sentence.id)
      collected.push(makeExcerpt('explanation', sentence))
    }
  }

  return uniqueExcerpts(collected)
}
