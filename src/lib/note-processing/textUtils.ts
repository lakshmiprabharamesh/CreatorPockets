const STOP_WORDS = new Set([
  'a',
  'able',
  'about',
  'above',
  'after',
  'again',
  'against',
  'all',
  'also',
  'am',
  'an',
  'and',
  'any',
  "aren't",
  'are',
  'as',
  'at',
  'be',
  'because',
  'been',
  'before',
  'being',
  'below',
  'between',
  'both',
  'but',
  'by',
  'can',
  "can't",
  'cannot',
  'could',
  "couldn't",
  'did',
  "didn't",
  'do',
  'does',
  "doesn't",
  'doing',
  'done',
  'down',
  'during',
  'each',
  'few',
  'for',
  'from',
  'further',
  'had',
  "hadn't",
  'has',
  "hasn't",
  'have',
  "haven't",
  'having',
  'he',
  'her',
  'here',
  'hers',
  'him',
  'his',
  'how',
  'i',
  "i'd",
  "i'll",
  "i'm",
  "i've",
  'if',
  'in',
  'into',
  'is',
  "isn't",
  'it',
  "it's",
  'its',
  'just',
  'let',
  "let's",
  'lets',
  'may',
  'me',
  'might',
  'more',
  'most',
  'much',
  'must',
  'my',
  'need',
  'needs',
  'no',
  'nor',
  'not',
  'now',
  'of',
  'off',
  'on',
  'once',
  'one',
  'only',
  'or',
  'other',
  'our',
  'ours',
  'out',
  'over',
  'own',
  'per',
  'please',
  'really',
  'same',
  'several',
  'shall',
  'she',
  'should',
  "shouldn't",
  'so',
  'some',
  'such',
  'than',
  'that',
  "that's",
  'the',
  'their',
  'theirs',
  'them',
  'then',
  'there',
  'these',
  'they',
  "they'll",
  "they're",
  'this',
  'those',
  'through',
  'to',
  'too',
  'two',
  'three',
  'four',
  'five',
  'under',
  'until',
  'up',
  'very',
  'via',
  'was',
  "wasn't",
  'we',
  "we'll",
  "we're",
  "we've",
  'were',
  "weren't",
  'what',
  'when',
  'where',
  'which',
  'while',
  'who',
  'whom',
  'whose',
  'why',
  'will',
  'with',
  'won\'t',
  'would',
  "wouldn't",
  'yes',
  'you',
  "you'll",
  "you're",
  'your',
  'yours',
  'etc',
  'vs',
])

const TOPIC_STOP_WORDS = new Set([
  ...STOP_WORDS,
  'remember',
  'reminder',
  'forget',
  'goal',
  'example',
  'instance',
  'convert',
  'converts',
  'record',
  'absorbs',
  'contact',
  'action',
  'agenda',
  'agree',
  'agreed',
  'am',
  'april',
  'approve',
  'approved',
  'attendee',
  'attendees',
  'august',
  'call',
  'called',
  'cob',
  'collect',
  'collected',
  'complete',
  'completed',
  'confirm',
  'confirmed',
  'decide',
  'decided',
  'december',
  'deadline',
  'deadlines',
  'decision',
  'decisions',
  'discuss',
  'discussed',
  'discussion',
  'due',
  'eod',
  'eom',
  'eow',
  'february',
  'finish',
  'finished',
  'friday',
  'follow',
  'followup',
  'general',
  'good',
  'happen',
  'happened',
  'happens',
  'item',
  'items',
  'january',
  'july',
  'june',
  'key',
  'last',
  'lecture',
  'look',
  'looks',
  'main',
  'march',
  'matter',
  'matters',
  'may',
  'meet',
  'meeting',
  'met',
  'monday',
  'month',
  'move',
  'moved',
  'moves',
  'new',
  'next',
  'note',
  'notes',
  'november',
  'october',
  'owner',
  'owners',
  'plan',
  'planned',
  'pm',
  'point',
  'points',
  'prepare',
  'prepared',
  'review',
  'reviewed',
  'saturday',
  'schedule',
  'scheduled',
  'september',
  'send',
  'sent',
  'share',
  'shared',
  'show',
  'shows',
  'shown',
  'step',
  'steps',
  'summary',
  'sunday',
  'sync',
  'task',
  'tasks',
  'thursday',
  'to-do',
  'today',
  'todo',
  'todos',
  'tomorrow',
  'tuesday',
  'update',
  'updated',
  'updates',
  'use',
  'used',
  'uses',
  'using',
  'wednesday',
  'week',
])

/**
 * Lightweight, deterministic token normalization shared by topics and ranking.
 * Keeps the original word readable while folding common plurals.
 */
export function normalizeToken(token: string): string {
  let result = token.toLowerCase().replace(/['’]s$/, '')
  if (result.length > 3) {
    if (result.endsWith('ies')) {
      result = `${result.slice(0, -3)}y`
    } else if (/(?:ses|xes|zes|ches|shes)$/.test(result)) {
      result = result.slice(0, -2)
    } else if (
      result.endsWith('s') &&
      !/(?:ss|is|us|as|ics)$/.test(result)
    ) {
      result = result.slice(0, -1)
    }
  }
  return result
}

export function tokenizeRaw(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)?/g) ?? []
}

export function tokenize(text: string): string[] {
  return tokenizeRaw(text)
    .map((token) => normalizeToken(token))
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token) && !/^\d+$/.test(token))
}

export function topicKeywordsFromText(text: string): string[] {
  return tokenizeRaw(text)
    .map((token) => normalizeToken(token))
    .filter((token) => token.length >= 3 && !TOPIC_STOP_WORDS.has(token) && !/^\d+$/.test(token))
}

export function tokenSet(tokens: string[]): Set<string> {
  return new Set(tokens)
}

export function normalizeComparisonText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  const smaller = a.size <= b.size ? a : b
  const larger = smaller === a ? b : a
  for (const token of smaller) {
    if (larger.has(token)) intersection += 1
  }
  if (intersection === 0) return 0
  return intersection / (a.size + b.size - intersection)
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]
    const y = b[i]
    dot += x * y
    normA += x * x
    normB += y * y
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

export function countLetters(text: string): number {
  return (text.match(/[A-Za-z]/g) ?? []).length
}

export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

export function roundScore(value: number): number {
  return Math.round(value * 10000) / 10000
}

export function titleCaseFirst(text: string): string {
  if (!text) return text
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}
