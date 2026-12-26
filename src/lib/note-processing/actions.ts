import type { ActionItem, Decision, SourceSentence } from './types.ts'
import { countLetters, normalizeComparisonText, tokenize, tokenSet, jaccardSimilarity } from './textUtils.ts'

const ACTION_VERBS = [
  'add',
  'answer',
  'approve',
  'arrange',
  'ask',
  'assign',
  'attend',
  'audit',
  'book',
  'bring',
  'build',
  'buy',
  'call',
  'cancel',
  'capture',
  'change',
  'check',
  'clean',
  'close',
  'collect',
  'compare',
  'complete',
  'confirm',
  'contact',
  'coordinate',
  'create',
  'debug',
  'decide',
  'define',
  'deliver',
  'deploy',
  'design',
  'discuss',
  'document',
  'draft',
  'email',
  'ensure',
  'evaluate',
  'export',
  'file',
  'fill',
  'finalize',
  'find',
  'finish',
  'fix',
  'follow up',
  'gather',
  'generate',
  'get',
  'implement',
  'improve',
  'install',
  'investigate',
  'invite',
  'launch',
  'learn',
  'make',
  'meet',
  'message',
  'migrate',
  'monitor',
  'move',
  'order',
  'organize',
  'outline',
  'pack',
  'pay',
  'pick up',
  'plan',
  'post',
  'prepare',
  'present',
  'print',
  'publish',
  'purchase',
  'reach out',
  'read',
  'record',
  'refactor',
  'register',
  'remove',
  'rename',
  'repair',
  'reply',
  'report',
  'request',
  'research',
  'reschedule',
  'resolve',
  'respond',
  'review',
  'revise',
  'schedule',
  'send',
  'set up',
  'share',
  'ship',
  'sign',
  'submit',
  'sync',
  'test',
  'track',
  'train',
  'transfer',
  'update',
  'upload',
  'verify',
  'write',
]

const ACTION_VERB_RE = new RegExp(
  `^(?:${ACTION_VERBS.map((verb) => verb.replace(/\s+/g, '[\\s-]+')).join('|')})\\b`,
  'i',
)

const ACTION_VERB_SET = new Set(ACTION_VERBS)

const NON_OWNER_WORDS = new Set([
  'a',
  'able',
  'action',
  'additionally',
  'agenda',
  'agreed',
  'all',
  'also',
  'an',
  'and',
  'any',
  'anyone',
  'are',
  'as',
  'asked',
  'assigned',
  'assigned to',
  'attendees',
  'be',
  'because',
  'both',
  'but',
  'by',
  'decision',
  'decided',
  'discussion',
  'don’t',
  'remember',
  'reminder',
  'forget',
  'who',
  "don't",
  'due',
  'each',
  'everybody',
  'everyone',
  'finally',
  'follow-up',
  'followup',
  'going',
  'group',
  'he',
  'her',
  'here',
  'however',
  'i',
  'important',
  'is',
  'it',
  'its',
  'later',
  'leadership',
  'let',
  'management',
  'may',
  'me',
  'meeting',
  'meanwhile',
  'must',
  'my',
  'need',
  'needs',
  'next',
  'nobody',
  'note',
  'notes',
  'notice',
  'now',
  'objective',
  'of',
  'on',
  'one',
  'our',
  'outcome',
  'overall',
  'owner',
  'participants',
  'plan',
  'planned',
  'plans',
  'please',
  'priority',
  'progress',
  'ready',
  'reminder',
  'result',
  'risk',
  'scheduled',
  'she',
  'should',
  'since',
  'someone',
  'stakeholders',
  'status',
  'summary',
  'supposed',
  'task',
  'tasks',
  'team',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'to',
  'todo',
  'todos',
  'update',
  'us',
  'we',
  'we’ll',
  "we'll",
  'what',
  'when',
  'where',
  'which',
  'who',
  'will',
  'with',
  'would',
  'you',
  'your',
  'you’re',
  "you're",
])

const OWNER_JOINER_WORDS = new Set([
  'and',
  '&',
  'team',
  'group',
  'squad',
  'de',
  'van',
  'von',
  'la',
  'le',
])

const REQUEST_PREFIX_RE = new RegExp(
  `^(?:${[
    'please',
    'kindly',
    'could\\s+you(?:\\s+please)?',
    'can\\s+you(?:\\s+please)?',
    'would\\s+you(?:\\s+please)?',
    'will\\s+you(?:\\s+please)?',
    'we\\s+need\\s+you\\s+to',
    'we\\s+need\\s+to',
    'we\\s+have\\s+to',
    'we\\s+must',
    'we\\s+should',
    'we\\s+will',
    'we(?:’ll|\\s+will)',
    'i\\s+need\\s+you\\s+to',
    'i\\s+want\\s+you\\s+to',
    'i\\s+would\\s+like\\s+you\\s+to',
    "i'd\\s+like\\s+you\\s+to",
    'i(?:’d|\\s+would)\\s+like\\s+you\\s+to',
    'i\\s+need\\s+to',
    'i\\s+have\\s+to',
    'i\\s+must',
    'i\\s+should',
    'i\\s+will',
    'i(?:’ll|\\s+will)',
    'you\\s+need\\s+to',
    'you\\s+have\\s+to',
    'you\\s+must',
    'you\\s+should',
    'you\\s+will',
    "you(?:'ll|’ll)",
    'need\\s+to',
    'have\\s+to',
    'must',
    'should',
    "let's",
    'lets',
    'make\\s+sure\\s+to',
    'be\\s+sure\\s+to',
    "don't\\s+forget\\s+to",
    'don’t\\s+forget\\s+to',
    'do\\s+not\\s+forget\\s+to',
    'remember\\s+to',
    'try\\s+to',
  ].join('|')})\\s+`,
  'i',
)

const LEADING_FILLER_RE = /^(?:also|additionally|then|next|finally)\s*,?\s+/i

const TODO_MARKER_RE = /^(?:todo|to-do|to\s+do)\s*[:\-–—]\s*(.+)$/i
const ACTION_MARKER_RE =
  /^(?:action(?:\s+items?)?s?|tasks?(?:\s+list)?|next\s+steps?|follow[\s-]?ups?)\s*[:\-–—]\s*(.+)$/i
const OWNER_MARKER_RE =
  /^(?:owner|assigned\s+to|responsible(?:\s+person)?)\s*[:\-–—]\s*(.+)$/i
const ASSIGNED_TO_MARKER_RE =
  /^(?:owner|assigned\s+to|responsible(?:\s+person)?)\s+(.+)$/i

const GENERIC_SUBJECT_COMMITMENT_RE =
  /^(?:(?:the\s+)?team|everyone|(?:all\s+)?participants|management)\s+(?:will|is\s+going\s+to|are\s+going\s+to|should|must|needs?\s+to)\s+(.+)$/i

const ASSIGNMENT_RE =
  /^(.{2,60}?)\s+(will|is\s+going\s+to|are\s+going\s+to|is\s+to|are\s+to|to)\s+(.+)$/i

const COLON_ASSIGNMENT_RE =
  /^([@A-Za-z][\w.'-]*(?:\s+(?:and\s+|&\s+)?[A-Za-z][\w.'-]*){0,3})\s*[:\-–—]\s*(.+)$/

const VOCATIVE_ASSIGNMENT_RE = /^([@A-Za-z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,2})\s*,\s*(.+)$/

const THIRD_PERSON_INFO_RE =
  /^\S+\s+(?:is|are|was|were|has|have|had|would|should|can|could|may|might|does|did|shows?|indicates?|suggests?|includes?|contains?|means?|provides?|allows?|requires?|needs?|sent|reviewed|approved|completed|updated|created|scheduled|discussed|agreed|noted|confirmed|decided|increased|decreased|remained|improved)\b/i

const ACTION_LABEL_PREFIX_RE =
  /^(?:update|status|progress|note|notice|reminder|decision|result|outcome|summary|agenda|issue|risk|priority)\s*:/i

const WEEKDAY =
  '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Tues|Thurs|Thur|Mon|Tue|Wed|Thu|Fri|Sat|Sun)'
const MONTH =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Sept|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)'

const TIME_TOKEN =
  '(?:[01]?\\d|2[0-3])(?::[0-5]\\d)?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)'
const OPTIONAL_TIME_SUFFIX = `(?:\\s+(?:at\\s+)?(?:${TIME_TOKEN}|noon|midnight))?`

const DATE_EXPRESSION = [
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?(?:day|week|month)(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:EOD|COB|EOW|EOM)(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  '\\d{4}-\\d{1,2}-\\d{1,2}',
  '\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?',
  `${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?`,
  `\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s*\\d{4})?`,
  `next\\s+${WEEKDAY}`,
  WEEKDAY,
  '(?:today|tomorrow|tonight|next\\s+week|next\\s+month|this\\s+(?:morning|afternoon|evening)|noon|midnight)',
].join('|')

const DEADLINE_EXPRESSION = `(?:${DATE_EXPRESSION}|${TIME_TOKEN})`

const DEADLINE_RE = new RegExp(
  `\\b(?:by|before|no\\s+later\\s+than|deadline(?:\\s+is)?|due(?:\\s+(?:on|by|date))?(?:\\s+is)?|until)\\s*:?\\s+(${DEADLINE_EXPRESSION}${OPTIONAL_TIME_SUFFIX})(?![A-Za-z0-9])`,
  'i',
)

const BARE_DEADLINE_RE = new RegExp(
  `(?:^|\\s)(?:on\\s+)?(${DATE_EXPRESSION}${OPTIONAL_TIME_SUFFIX})[.!?]*\\s*$`,
  'i',
)

const DECISION_MARKER_RE =
  /^(?:final\s+)?(?:decision|decided|agreed|resolution|resolved|approved)\s*[:\-–—]\s*(.+)$/i

const DECISION_STATEMENT_RES = [
  /\b(?:decided|agreed|resolved)\s+(?:to|on|that)\b/i,
  /\bchose\s+(?:to|the|a|an|our|this|that|option|vendor|plan|design)\b/i,
  /\bconcluded\s+that\b/i,
  /\bsigned\s+off\s+on\b/i,
  /\b(?:we|the team|the group|the board|the committee|management|leadership|stakeholders|client|everyone)\s+(?:have\s+|has\s+|had\s+)?(?:approved|selected|chose)\s+(?:the|a|an|our|this|that|new|option|vendor|plan|design|it|them)\b/i,
  /\b(?:decision\s+(?:was|has\s+been)\s+made|it\s+was\s+(?:decided|agreed|resolved))\b/i,
  /\b(?:was|were|has\s+been|have\s+been)\s+(?:approved|selected|decided|agreed|resolved)\b/i,
  /\b(?:we|the team|the group|the board|the committee|management|leadership|stakeholders|client|everyone)(?:['’]re|\s+are|\s+will|['’]ll)?\s+(?:going with|go with|proceed with|proceeding with)\b/i,
]

const NEGATED_DECISION_RE =
  /\b(?:not|never|haven['’]t|hasn['’]t|hadn['’]t|didn['’]t|don['’]t|won['’]t|can['’]t|cannot)\s+(?:\w+\s+){0,2}(?:decided|agreed|resolved|chose|concluded|approved|signed\s+off)\b/i

function trimExtract(text: string): string {
  let result = text.trim().replace(/^[\s:;\-–—]+/, '')
  result = result.replace(/[\s.,;:!?]+$/, '').trim()
  return result
}

function startsWithActionVerb(text: string): boolean {
  return ACTION_VERB_RE.test(text.trim())
}

function isThirdPersonInformational(text: string): boolean {
  const trimmed = text.trim()
  if (THIRD_PERSON_INFO_RE.test(trimmed)) return true
  if (/^(?:find|see)\s+(?:the\s+)?attached\b/i.test(trimmed)) return true
  return false
}

function isValidOwnerWord(word: string, isFirst: boolean): boolean {
  const lower = word.toLowerCase()
  if (isFirst) {
    if (NON_OWNER_WORDS.has(lower)) return false
    return /^[A-Z]/.test(word)
  }
  if (OWNER_JOINER_WORDS.has(lower) || OWNER_JOINER_WORDS.has(word)) return true
  if (NON_OWNER_WORDS.has(lower)) return false
  return /^[A-Z]/.test(word)
}

function parseOwnerName(raw: string): string | null {
  const original = raw.trim()
  if (!original || original.length > 60) return null
  const hadAt = original.startsWith('@')
  const cleaned = original.replace(/^@/, '').replace(/[.,;:]+$/, '').trim()
  if (!cleaned || cleaned.length < 2) return null
  if (!/^[A-Za-z][A-Za-z .'&-]*$/.test(cleaned)) return null
  const words = cleaned.split(/\s+/).filter(Boolean)
  if (words.length === 0 || words.length > 4) return null
  const first = words[0].toLowerCase()
  if (NON_OWNER_WORDS.has(first) || first.length === 1) return null
  const isOwnerPhrase = words.length > 1 && OWNER_JOINER_WORDS.has(words[1].toLowerCase())
  if (ACTION_VERB_SET.has(first) && !isOwnerPhrase) return null
  if (first === 'may' || first === 'march' || first === 'june' || first === 'august') return null
  for (let i = 0; i < words.length; i += 1) {
    if (i === 0 && hadAt) {
      if (!/^[A-Za-z]/.test(words[0])) return null
    } else if (!isValidOwnerWord(words[i], i === 0)) {
      return null
    }
    if (i > 0 && ACTION_VERB_SET.has(words[i].toLowerCase()) && !OWNER_JOINER_WORDS.has(words[i].toLowerCase())) {
      return null
    }
  }
  if (!hadAt && !/^[A-Z]/.test(words[0])) return null
  if (hadAt) {
    const trimmedOriginal = original.replace(/[.,;:]+$/, '')
    return trimmedOriginal.startsWith('@') ? trimmedOriginal : `@${cleaned}`
  }
  return cleaned
}

function cleanDeadline(raw: string): string {
  let result = raw.replace(/\s+/g, ' ').trim()
  result = result.replace(/^the\s+(?=end\b)/i, '')
  result = result.replace(/[,;:]+$/, '').trim()
  if (result.endsWith('.') && !/(?:a|p)\.?m\.$/i.test(result)) {
    result = result.replace(/\.+$/, '').trim()
  }
  return result
}

function extractDeadline(text: string): string | null {
  const explicit = DEADLINE_RE.exec(text)
  if (explicit) {
    const deadline = cleanDeadline(explicit[1])
    if (deadline) return deadline
  }
  const bare = BARE_DEADLINE_RE.exec(text)
  if (bare) {
    const deadline = cleanDeadline(bare[1])
    if (deadline) return deadline
  }
  return null
}

function stripRequestPrefixes(text: string): string {
  let current = text.trim()
  for (let i = 0; i < 2; i += 1) {
    const match = REQUEST_PREFIX_RE.exec(current)
    if (!match) break
    const rest = current.slice(match[0].length).trim()
    if (!rest) break
    current = rest
  }
  const filler = LEADING_FILLER_RE.exec(current)
  if (filler) {
    const rest = current.slice(filler[0].length).trim()
    if (rest) current = rest
  }
  return current
}

function actionFromVerbPhrase(text: string, allowBareContent: boolean): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (ACTION_LABEL_PREFIX_RE.test(trimmed)) return null

  const withoutRequest = stripRequestPrefixes(trimmed)
  if (startsWithActionVerb(withoutRequest) && !isThirdPersonInformational(withoutRequest)) {
    const cleaned = trimExtract(withoutRequest)
    return cleaned || null
  }

  if (allowBareContent && !isThirdPersonInformational(trimmed)) {
    const cleaned = trimExtract(trimmed)
    if (cleaned && countLetters(cleaned) >= 3) return cleaned
  }
  return null
}

function splitOwnerAndAction(rest: string): { owner: string; actionSource: string } | null {
  const separator = /^(.{2,60}?)\s*(?::|[–—-])\s+(.+)$/.exec(rest)
  if (separator) {
    const owner = parseOwnerName(separator[1])
    if (owner) return { owner, actionSource: separator[2] }
  }
  const toForm = /^(.{2,60}?)\s+to\s+(.+)$/i.exec(rest)
  if (toForm) {
    const owner = parseOwnerName(toForm[1])
    if (owner) return { owner, actionSource: toForm[2] }
  }
  const assignment = ASSIGNMENT_RE.exec(rest)
  if (assignment) {
    const owner = parseOwnerName(assignment[1])
    if (owner) return { owner, actionSource: assignment[3] }
  }
  const comma = /^(.{2,60}?),\s*(.+)$/.exec(rest)
  if (comma) {
    const owner = parseOwnerName(comma[1])
    if (owner) return { owner, actionSource: comma[2] }
  }
  return null
}

interface ParsedAction {
  text: string
  owner: string | null
}

function parseExplicitOwner(text: string): ParsedAction | null {
  const match = OWNER_MARKER_RE.exec(text) ?? ASSIGNED_TO_MARKER_RE.exec(text)
  if (!match) return null
  const split = splitOwnerAndAction(match[1].trim())
  if (!split) return null
  const action = actionFromVerbPhrase(split.actionSource, false)
  if (!action) return null
  return { text: action, owner: split.owner }
}

function parseAssignment(text: string): ParsedAction | null {
  const assignment = ASSIGNMENT_RE.exec(text)
  if (assignment) {
    const owner = parseOwnerName(assignment[1])
    if (owner) {
      const action = actionFromVerbPhrase(assignment[3], false)
      if (action) return { text: action, owner }
    }
  }

  const colon = COLON_ASSIGNMENT_RE.exec(text)
  if (colon) {
    const owner = parseOwnerName(colon[1])
    if (owner) {
      const action = actionFromVerbPhrase(colon[2], false)
      if (action) return { text: action, owner }
    }
  }

  const vocative = VOCATIVE_ASSIGNMENT_RE.exec(text)
  if (vocative) {
    const owner = parseOwnerName(vocative[1])
    if (owner) {
      const action = actionFromVerbPhrase(vocative[2], false)
      if (action) return { text: action, owner }
    }
  }

  return null
}

function isDecisionText(text: string): boolean {
  if (NEGATED_DECISION_RE.test(text)) return false
  if (DECISION_MARKER_RE.test(text)) return true
  return DECISION_STATEMENT_RES.some((pattern) => pattern.test(text))
}

function parseAction(text: string): ParsedAction | null {
  const trimmed = text.trim()
  if (!trimmed || !/[a-z]/i.test(trimmed)) return null
  if (isDecisionText(trimmed)) return null
  if (trimmed.endsWith('?') && !/^(?:can|could|would|will) you\b/i.test(trimmed)) return null
  const reminder = /^(?:remember to|reminder(?: to|:)|don't forget to|don’t forget to|do not forget to|make sure to)\s+(.+)$/i.exec(trimmed)
  if (reminder) {
    const action = actionFromVerbPhrase(reminder[1], false)
    return action ? { text: action, owner: null } : null
  }

  const ownerMarked = parseExplicitOwner(trimmed)
  if (ownerMarked) return ownerMarked

  const marked = TODO_MARKER_RE.exec(trimmed) ?? ACTION_MARKER_RE.exec(trimmed)
  if (marked) {
    const content = marked[1].trim()
    const assigned = parseExplicitOwner(content) ?? parseAssignment(content)
    if (assigned) return assigned
    const action = actionFromVerbPhrase(content, false)
    if (action) return { text: action, owner: null }
  }

  const assigned = parseAssignment(trimmed)
  if (assigned) return assigned

  const commitment = GENERIC_SUBJECT_COMMITMENT_RE.exec(trimmed)
  if (commitment) {
    const action = actionFromVerbPhrase(commitment[1], false)
    if (action) return { text: action, owner: null }
  }

  if (startsWithActionVerb(trimmed) && !isThirdPersonInformational(trimmed)) {
    const action = actionFromVerbPhrase(trimmed, false)
    if (action) return { text: action, owner: null }
  }

  const requested = stripRequestPrefixes(trimmed)
  if (requested !== trimmed) {
    const action = actionFromVerbPhrase(requested, false)
    if (action && startsWithActionVerb(requested) && !isThirdPersonInformational(requested)) {
      return { text: action, owner: null }
    }
  }

  return null
}

function actionBaseKey(text: string, deadline: string | null): string {
  const tokens = tokenize(text)
  const deadlineTokens = deadline ? new Set(tokenize(deadline)) : new Set<string>()
  const base = deadlineTokens.size > 0
    ? tokens.filter((token) => !deadlineTokens.has(token))
    : tokens
  const key = [...new Set(base)].sort().join(' ')
  return key || normalizeComparisonText(text)
}

export function extractActionItems(sentences: SourceSentence[]): ActionItem[] {
  const actions: ActionItem[] = []

  for (const sentence of sentences) {
    if (sentence.isHeading) continue
    const parsed = parseAction(sentence.text)
    if (!parsed) continue

    const sourceText = sentence.text
    const deadline = extractDeadline(sourceText)
    const owner = parsed.owner
    const actionText = trimExtract(parsed.text)
    if (!actionText || countLetters(actionText) < 3) continue
    if (!sourceText.includes(actionText)) continue

    const baseKey = actionBaseKey(actionText, deadline)
    const existing = actions.find((item) => {
      if (actionBaseKey(item.text, item.deadline) !== baseKey) return false
      if (!item.owner || !owner) return true
      return item.owner.toLowerCase() === owner.toLowerCase()
    })
    if (existing) {
      if (!existing.owner && owner) existing.owner = owner
      if (!existing.deadline && deadline) existing.deadline = deadline
      continue
    }

    actions.push({
      id: `action-${actions.length + 1}`,
      text: actionText,
      sourceText,
      sourceSentenceId: sentence.id,
      owner,
      deadline,
    })
  }

  return actions
}

function decisionDedupeKey(text: string): string {
  return normalizeComparisonText(text)
}

function extractDecisionText(sentenceText: string): string | null {
  const trimmed = sentenceText.trim()
  if (trimmed.endsWith('?')) return null
  if (!trimmed) return null
  if (NEGATED_DECISION_RE.test(trimmed)) return null
  const marker = DECISION_MARKER_RE.exec(trimmed)
  if (marker) {
    const text = trimExtract(marker[1])
    if (text && trimmed.includes(text)) return text
    return null
  }
  if (DECISION_STATEMENT_RES.some((pattern) => pattern.test(trimmed))) {
    return trimExtract(trimmed)
  }
  return null
}

export function extractDecisions(sentences: SourceSentence[]): Decision[] {
  const decisions: Decision[] = []
  const byKey = new Map<string, Decision>()

  for (const sentence of sentences) {
    if (sentence.isHeading) continue
    const text = extractDecisionText(sentence.text)
    if (!text || countLetters(text) < 3) continue
    if (!sentence.text.includes(text)) continue
    const key = decisionDedupeKey(text)
    if (!key || byKey.has(key)) continue

    const duplicate = decisions.find((existing) => {
      const a = tokenSet(normalizeComparisonText(existing.text).split(' ').filter(Boolean))
      const b = tokenSet(normalizeComparisonText(text).split(' ').filter(Boolean))
      return jaccardSimilarity(a, b) >= 0.85
    })
    if (duplicate) continue

    const item: Decision = {
      id: `decision-${decisions.length + 1}`,
      text,
      sourceText: sentence.text,
      sourceSentenceId: sentence.id,
    }
    byKey.set(key, item)
    decisions.push(item)
  }

  return decisions
}

export function isDecisionSentence(text: string): boolean {
  return isDecisionText(text)
}
