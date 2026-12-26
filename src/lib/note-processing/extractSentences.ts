import type { SourceSentence } from './types.ts'
import { countLetters } from './textUtils.ts'

interface LineInfo {
  content: string
  start: number
  end: number
  lineNumber: number
}

const LIST_PREFIX_RE = /^(?:[-*+•▪◦‣–—]|\d{1,3}[.)])\s+/
const CHECKBOX_PREFIX_RE = /^(?:\[\s*[xX✓✔]?\s*\]|[☐□◻◽☑☒✅])\s*/
const MARKDOWN_HEADING_RE = /^#{1,6}\s+/
const KNOWN_HEADING_RE =
  /^(?:notes?|summary|agenda|action items?|next steps?|decisions?|attendees?|outline|overview|introduction|conclusion|key points?|takeaways?|discussion|homework|assignment|topics?|questions?|follow[\s-]?ups?)$/i
const HEADING_SUFFIX_RE =
  /\b(?:notes?|summary|agenda|action items?|next steps?|decisions?|attendees?|outline|overview|introduction|conclusion|key points?|takeaways?|discussion|homework|assignment|topics?|questions?|follow[\s-]?ups?)\s*$/i

const ABBREVIATIONS = new Set([
  'e.g',
  'i.e',
  'etc',
  'vs',
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'inc',
  'ltd',
  'fig',
  'no',
  'st',
  'jr',
  'sr',
  'dept',
  'approx',
  'est',
  'u.s',
  'u.k',
])

function getLines(source: string): LineInfo[] {
  const lines: LineInfo[] = []
  let start = 0
  let lineNumber = 1
  for (let i = 0; i <= source.length; i += 1) {
    if (i === source.length || source[i] === '\n') {
      let end = i
      if (end > start && source[end - 1] === '\r') end -= 1
      lines.push({ content: source.slice(start, end), start, end, lineNumber })
      start = i + 1
      lineNumber += 1
    }
  }
  return lines
}

function trimRange(source: string, start: number, end: number): { start: number; end: number } {
  let nextStart = start
  let nextEnd = end
  while (nextStart < nextEnd && /\s/.test(source[nextStart])) nextStart += 1
  while (nextEnd > nextStart && /\s/.test(source[nextEnd - 1])) nextEnd -= 1
  return { start: nextStart, end: nextEnd }
}

function isAbbreviationDot(text: string, dotIndex: number): boolean {
  if (dotIndex <= 0) return false
  const before = text.slice(Math.max(0, dotIndex - 12), dotIndex)
  const match = before.match(/([A-Za-z]+(?:\.[A-Za-z]+)*)$/)
  if (!match) return false
  const token = match[1]
  if (ABBREVIATIONS.has(token.toLowerCase())) return true
  if (token.length === 1 && /[A-Z]/.test(token)) return true
  if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(token)) return true
  return false
}

function splitSentenceRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = []
  let start = 0
  let i = 0

  while (i < text.length) {
    const ch = text[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') {
      i += 1
      continue
    }

    if (ch === '.' && i > 0 && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1] ?? '')) {
      i += 1
      continue
    }

    if (ch === '.' && isAbbreviationDot(text, i)) {
      i += 1
      continue
    }

    let end = i + 1
    while (end < text.length && /[.!?]/.test(text[end])) end += 1
    while (end < text.length && /["'”’)\]]/.test(text[end])) end += 1

    if (end < text.length && !/\s/.test(text[end])) {
      i += 1
      continue
    }

    const candidate = text.slice(start, end).trim()
    if (candidate && countLetters(candidate) > 0) {
      ranges.push({ start, end })
    }

    while (end < text.length && /\s/.test(text[end])) end += 1
    start = end
    i = end
  }

  if (start < text.length) {
    const candidate = text.slice(start).trim()
    if (candidate && countLetters(candidate) > 0) {
      ranges.push({ start, end: text.length })
    }
  }

  return ranges
}

function findLineNumber(lines: LineInfo[], offset: number): number {
  let low = 0
  let high = lines.length - 1
  let result = lines[0]?.lineNumber ?? 1
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    if (lines[mid].start <= offset) {
      result = lines[mid].lineNumber
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return result
}

function isPlainHeading(trimmed: string, nextTrimmed: string): boolean {
  if (!trimmed) return false
  if (MARKDOWN_HEADING_RE.test(trimmed)) return true
  const words = trimmed.split(/\s+/).filter(Boolean)
  if (words.length > 10) return false
  if (/[.!?]$/.test(trimmed)) return false
  if (trimmed.endsWith(':')) return !/[,;]/.test(trimmed)
  if (/^[^a-z]*[A-Z][^a-z]*$/.test(trimmed) && words.length <= 8 && countLetters(trimmed) >= 2) {
    return true
  }
  if (words.length <= 7 && !/[,;]/.test(trimmed)) {
    if (KNOWN_HEADING_RE.test(trimmed)) return true
    if (HEADING_SUFFIX_RE.test(trimmed)) return true
  }
  if (
    words.length <= 4 &&
    /^[A-Z]/.test(trimmed) &&
    !/^[a-z]/.test(nextTrimmed) &&
    !/\b(?:will|would|should|could|can|must|may|might|is|are|was|were|has|have|had|to|for|with|from|by|before|after|the|a|an|and|or|of|in|on|at)\b/i.test(
      trimmed,
    )
  ) {
    return true
  }
  return false
}

function stripLeadingText(
  source: string,
  start: number,
  end: number,
  pattern: RegExp,
): { start: number; end: number } {
  const raw = source.slice(start, end)
  const match = pattern.exec(raw)
  if (!match) return { start, end }
  const after = start + match[0].length
  return { start: after, end }
}

export function extractSourceSentences(source: string): SourceSentence[] {
  if (!source || !source.trim()) return []

  const lines = getLines(source)
  const sentences: SourceSentence[] = []
  let paragraphStart: number | null = null
  let paragraphEnd: number | null = null
  let nextIndex = 0

  const addSentence = (
    start: number,
    end: number,
    kind: SourceSentence['sourceKind'],
    isListItem: boolean,
    lineNumber?: number,
  ): void => {
    const range = trimRange(source, start, end)
    if (range.start >= range.end) return
    const text = source.slice(range.start, range.end)
    if (!text || countLetters(text) === 0) return
    nextIndex += 1
    sentences.push({
      id: `sentence-${nextIndex}`,
      index: nextIndex - 1,
      text,
      start: range.start,
      end: range.end,
      line: lineNumber ?? findLineNumber(lines, range.start),
      isHeading: kind === 'heading',
      isListItem,
      sourceKind: kind,
    })
  }

  const flushParagraph = (): void => {
    if (paragraphStart === null || paragraphEnd === null) return
    const chunk = source.slice(paragraphStart, paragraphEnd)
    const ranges = splitSentenceRanges(chunk)
    for (const range of ranges) {
      addSentence(
        paragraphStart + range.start,
        paragraphStart + range.end,
        'paragraph',
        false,
        findLineNumber(lines, paragraphStart + range.start),
      )
    }
    paragraphStart = null
    paragraphEnd = null
  }

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    const trimmedRange = trimRange(source, line.start, line.end)
    if (trimmedRange.start >= trimmedRange.end) {
      flushParagraph()
      continue
    }
    const trimmed = source.slice(trimmedRange.start, trimmedRange.end)
    let nextTrimmed = ''
    for (let nextIndex = lineIndex + 1; nextIndex < lines.length; nextIndex += 1) {
      const nextRange = trimRange(source, lines[nextIndex].start, lines[nextIndex].end)
      if (nextRange.start < nextRange.end) {
        nextTrimmed = source.slice(nextRange.start, nextRange.end)
        break
      }
    }

    if (MARKDOWN_HEADING_RE.test(trimmed)) {
      flushParagraph()
      const body = stripLeadingText(source, trimmedRange.start, trimmedRange.end, MARKDOWN_HEADING_RE)
      addSentence(body.start, body.end, 'heading', false, line.lineNumber)
      continue
    }

    if (LIST_PREFIX_RE.test(trimmed)) {
      flushParagraph()
      let body = stripLeadingText(source, trimmedRange.start, trimmedRange.end, LIST_PREFIX_RE)
      if (CHECKBOX_PREFIX_RE.test(source.slice(body.start, body.end))) {
        body = stripLeadingText(source, body.start, body.end, CHECKBOX_PREFIX_RE)
      }
      const chunk = source.slice(body.start, body.end)
      const ranges = splitSentenceRanges(chunk)
      for (const range of ranges) {
        addSentence(body.start + range.start, body.start + range.end, 'list', true, line.lineNumber)
      }
      continue
    }

    if (isPlainHeading(trimmed, nextTrimmed)) {
      flushParagraph()
      const body = stripLeadingText(source, trimmedRange.start, trimmedRange.end, /^[#*\s]+/)
      addSentence(body.start, body.end, 'heading', false, line.lineNumber)
      continue
    }

    if (paragraphStart === null) {
      paragraphStart = trimmedRange.start
    }
    paragraphEnd = trimmedRange.end
  }

  flushParagraph()
  return sentences
}
