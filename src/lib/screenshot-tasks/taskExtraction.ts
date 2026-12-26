export type TaskPriority = 'unspecified' | 'low' | 'medium' | 'high'

export type TaskOrigin =
  | 'checklist'
  | 'todo'
  | 'action'
  | 'request'
  | 'assignment'
  | 'imperative'
  | 'meeting'
  | 'manual'

export interface ExtractedTask {
  id: string
  title: string
  completed: boolean
  deadline: string
  priority: TaskPriority
  sourceText: string
  origin: TaskOrigin
}

export interface TaskExtractionResult {
  tasks: ExtractedTask[]
}

let taskIdCounter = 0

export function createTaskId(): string {
  taskIdCounter += 1
  return `task-${Date.now().toString(36)}-${taskIdCounter}`
}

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

const ACTION_VERB_SET = new Set(ACTION_VERBS.map((verb) => verb.toLowerCase()))

const NON_OWNER_WORDS = new Set([
  'a',
  'able',
  'action',
  'agreed',
  'an',
  'asked',
  'be',
  'decided',
  'don’t',
  "don't",
  'due',
  'everyone',
  'follow',
  'going',
  'happy',
  'he',
  'i',
  'important',
  'it',
  'meeting',
  'must',
  'need',
  'needs',
  'next',
  'nobody',
  'note',
  'notes',
  'objective',
  'owner',
  'plan',
  'planned',
  'plans',
  'please',
  'priority',
  'ready',
  'remember',
  'reminder',
  'scheduled',
  'she',
  'should',
  'someone',
  'supposed',
  'task',
  'tasks',
  'team',
  'the',
  'they',
  'this',
  'to',
  'todo',
  'update',
  'we',
  'we’ll',
  "we'll",
  'you',
])

const CHECKBOX_RE =
  /^\s*(?:(?:\d{1,3}[.)]|[-*+•▪◦‣–—])\s*)?(?:\[([^\]]{0,3})\]\s*|([☐□◻◽☑☒✅])\s*)(.+)$/
const NOISY_CHECKBOX_RE =
  /^\s*(?:(?:\d{1,3}[.)]|[-*+•▪◦‣–—])\s*)?\[\s*([xX✓✔|1lI!._oO0·]?)\s+(.+)$/
const CHECKBOX_UNCHECKED_OCR_TOKENS_RE = /^[|1lI!._oO0·]?$/

const LIST_PREFIX_RE = /^\s*(?:(\d{1,3})[.)]|[-*+•▪◦‣–—])\s+(.+)$/

const TODO_MARKER_RE = /^(?:todo|to-do|to\s+do)\s*[:\-–—]\s*(.+)$/i
const ACTION_MARKER_RE =
  /^(?:action(?:\s+items?)?s?|tasks?(?:\s+list)?|next\s+steps?|follow[\s-]?ups?)\s*[:\-–—]\s*(.+)$/i
const OWNER_MARKER_RE =
  /^(?:owner|assigned\s+to|responsible(?:\s+person)?)\s*[:\-–—]\s*(.+)$/i

const ACTION_HEADING_RE =
  /^(?:action(?:\s+items?)?s?|next\s+steps?|to-?do(?:\s+list)?|tasks?|checklist|follow[\s-]?ups?)$/i

const NON_ACTION_HEADING_RE =
  /^(?:notes?|summary|background|discussion|decisions?|attendees?|agenda|overview|context|information|details)$/i

const HEADING_WORDS = new Set([
  'action',
  'actions',
  'action item',
  'action items',
  'note',
  'notes',
  'summary',
  'deadline',
  'due',
  'date',
  'status',
  'owner',
  'assigned to',
  'responsible',
  'subject',
  'topic',
  'agenda',
  'attendees',
  'decision',
  'decisions',
  'background',
  'details',
  'context',
  'follow up',
  'follow-up',
  'next step',
  'next steps',
  'todo',
  'to do',
  'task',
  'tasks',
  'update',
  'status update',
  'progress',
  'result',
  'results',
  'question',
  'issue',
  'risk',
  'idea',
  'suggestion',
  'schedule',
  'reminder',
  'priority',
  'urgent',
])

const WEEKDAY =
  '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)'
const MONTH =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)'

const TIME_EXPRESSION = [
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?day(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?week(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?month(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:EOD|COB|EOW|EOM)(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  '\\d{4}-\\d{1,2}-\\d{1,2}',
  '\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?',
  `${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?`,
  `\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s*\\d{4})?`,
  WEEKDAY,
  '(?:today|tomorrow|tonight|next\\s+week|next\\s+month|this\\s+(?:evening|afternoon|morning))',
  '\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)',
  '(?:noon|midnight)',
].join('|')

const OPTIONAL_TIME_SUFFIX =
  '(?:\\s+(?:at\\s+)?\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?))?'

const DEADLINE_RE = new RegExp(
  `\\b(?:by|due(?:\\s+(?:on|by|date))?(?:\\s+is)?|before|no\\s+later\\s+than|deadline(?:\\s+is)?|until)\\s*:?\\s+((?:${TIME_EXPRESSION})${OPTIONAL_TIME_SUFFIX})(?![A-Za-z0-9])`,
  'i',
)

const BARE_DATE_EXPRESSION = [
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?day(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?week(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?month(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `(?:EOD|COB|EOW|EOM)(?:\\s+(?:on\\s+)?${WEEKDAY})?`,
  `${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?`,
  `\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s*\\d{4})?`,
  WEEKDAY,
  '(?:today|tomorrow|tonight|next\\s+week|next\\s+month|this\\s+(?:evening|afternoon|morning))',
  '(?:noon|midnight)',
].join('|')

const BARE_DEADLINE_RE = new RegExp(
  `(?:^|\\s)(?:on\\s+)?((?:${BARE_DATE_EXPRESSION})${OPTIONAL_TIME_SUFFIX})[.!?]?$`,
  'i',
)

const REQUEST_PREFIX_RE =
  /^(?:(?:please|kindly)\s+|(?:could|can|would|will)\s+you(?:\s+please)?\s+|(?:i|we)\s+(?:need|want|would\s+like|'d\s+like|’d\s+like)\s+you\s+to\s+|(?:i|we)\s+(?:need|have)\s+to\s+|(?:you|we|i)\s+(?:must|should|need\s+to|have\s+to)\s+|(?:make\s+sure\s+to|be\s+sure\s+to|don['’]t\s+forget\s+to|do\s+not\s+forget\s+to|remember\s+to|try\s+to)\s+|(?:let['’]s|lets)\s+|(?:i|we)(?:['’]ll|\s+will)\s+)/i

const ASSIGNMENT_RE =
  /^(@[A-Za-z][\w.-]*|[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)\s+(will|is\s+going\s+to|to)\s+(.+)$/

const COLON_ASSIGNMENT_RE =
  /^(@[A-Za-z][\w.-]*|[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)\s*[:\-–—]\s+(.+)$/

const THIRD_PERSON_INFO_AFTER_VERB_RE =
  /^\S+\s+(?:is|are|was|were|has|have|had|will|would|should|can|could|may|might|does|did|shows?|indicates?|suggests?|includes?|contains?|means?|provides?|allows?|requires?|needs?|sent|reviewed|approved|completed|updated|created|scheduled|discussed|agreed|noted|confirmed|decided|increased|decreased|remained|improved)\b/i

const INFORMATIONAL_LIST_RE =
  /^(?:the|this|that|these|those|there|it|they|we|he|she|our|their|its|everyone|attendees|participants|team)\b/i

const PAST_REPORTING_RE =
  /\b(?:discussed|agreed|noted|reviewed|confirmed|decided|reported|mentioned|presented|shared|was|were|is|are|has been|have been|had been)\b/i

function countLetters(text: string): number {
  return (text.match(/[A-Za-z]/g) ?? []).length
}

function cleanTitle(text: string): string {
  let result = text
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;\-–—•*]+/, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,/g, ',')
    .replace(/[\s.;,]+$/, '')
    .trim()

  if (result.length > 300) {
    result = `${result.slice(0, 297).trimEnd()}…`
  }
  return result
}

function extractDeadline(text: string): { deadline: string; textWithoutDeadline: string } {
  const match = DEADLINE_RE.exec(text) ?? BARE_DEADLINE_RE.exec(text)
  if (!match || typeof match.index !== 'number') {
    return { deadline: '', textWithoutDeadline: text }
  }

  const deadline = match[1]
    .replace(/\s+/g, ' ')
    .replace(/^the\s+(?=end\b)/i, '')
    .replace(/[\s.,;:]+$/, '')
    .trim()

  const before = text.slice(0, match.index)
  const after = text.slice(match.index + match[0].length)
  const textWithoutDeadline = `${before} ${after}`.replace(/\s+/g, ' ').trim()

  if (!deadline) {
    return { deadline: '', textWithoutDeadline: text }
  }

  return { deadline, textWithoutDeadline }
}

function startsWithActionVerb(text: string): boolean {
  return ACTION_VERB_RE.test(text.trim())
}

function isThirdPersonInformational(text: string): boolean {
  const trimmed = text.trim()
  if (THIRD_PERSON_INFO_AFTER_VERB_RE.test(trimmed)) return true
  if (/^(?:find|see)\s+(?:the\s+)?attached\b/i.test(trimmed)) return true
  return false
}

function isInformationalListItem(text: string): boolean {
  const trimmed = text.trim()
  if (INFORMATIONAL_LIST_RE.test(trimmed)) return true
  if (PAST_REPORTING_RE.test(trimmed)) return true
  return false
}

function splitSentences(line: string): string[] {
  const protectedLine = line
    .replace(/\b(?:e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|Prof|Inc|Ltd|No|Fig)\./gi, (match) =>
      match.replace('.', '∯'),
    )
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (match) => match.replace(/\./g, '∯'))
    .replace(/(\d)\.(\d)/g, '$1∯$2')

  return protectedLine
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.replace(/∯/g, '.').trim())
    .filter(Boolean)
}

function stripListPrefix(line: string): {
  body: string
  fromList: boolean
} {
  const match = LIST_PREFIX_RE.exec(line)
  if (!match) return { body: line.trim(), fromList: false }
  return { body: match[2].trim(), fromList: true }
}

function normalizeSectionHeading(line: string): string {
  return line
    .replace(/^[#*\s]+/, '')
    .replace(/[*:\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function makeTask(
  title: string,
  deadline: string,
  sourceText: string,
  origin: TaskOrigin,
  completed = false,
): ExtractedTask | null {
  const cleaned = cleanTitle(title)
  if (!cleaned || countLetters(cleaned) < 3) return null
  if (!deadline && !origin) return null

  return {
    id: createTaskId(),
    title: cleaned,
    completed,
    deadline,
    priority: 'unspecified',
    sourceText,
    origin,
  }
}

function evaluateCandidate(
  rawText: string,
  options: {
    sourceText: string
    explicitOrigin?: TaskOrigin
    completed?: boolean
    fromList: boolean
    section: 'action' | 'info' | 'none'
  },
): ExtractedTask | null {
  const original = rawText.replace(/\s+/g, ' ').trim()
  if (!original || countLetters(original) < 3) return null

  const { deadline, textWithoutDeadline } = extractDeadline(original)
  const baseText = textWithoutDeadline || original

  if (options.explicitOrigin) {
    return makeTask(
      baseText,
      deadline,
      options.sourceText,
      options.explicitOrigin,
      options.completed ?? false,
    )
  }

  const requestMatch = REQUEST_PREFIX_RE.exec(baseText)
  if (requestMatch) {
    const remainder = baseText.slice(requestMatch[0].length).trim()
    if (startsWithActionVerb(remainder) && !isThirdPersonInformational(remainder)) {
      const task = makeTask(remainder, deadline, options.sourceText, 'request')
      if (task) return task
    }
  }

  const assignmentMatch = ASSIGNMENT_RE.exec(baseText)
  if (assignmentMatch) {
    const owner = assignmentMatch[1].trim()
    const ownerKey = owner.toLowerCase()
    const action = assignmentMatch[3].trim()
    if (
      !NON_OWNER_WORDS.has(ownerKey) &&
      !ACTION_VERB_SET.has(ownerKey) &&
      !HEADING_WORDS.has(ownerKey) &&
      startsWithActionVerb(action) &&
      !isThirdPersonInformational(action)
    ) {
      const task = makeTask(baseText, deadline, options.sourceText, 'assignment')
      if (task) return task
    }
  }

  const colonMatch = COLON_ASSIGNMENT_RE.exec(baseText)
  if (colonMatch) {
    const name = colonMatch[1].trim()
    const nameKey = name.toLowerCase()
    const remainder = colonMatch[2].trim()
    if (
      !HEADING_WORDS.has(nameKey) &&
      !NON_OWNER_WORDS.has(nameKey) &&
      !ACTION_VERB_SET.has(nameKey) &&
      startsWithActionVerb(remainder) &&
      !isThirdPersonInformational(remainder)
    ) {
      const task = makeTask(baseText, deadline, options.sourceText, 'assignment')
      if (task) return task
    }
    return null
  }

  if (startsWithActionVerb(baseText) && !isThirdPersonInformational(baseText)) {
    const origin: TaskOrigin = options.fromList && options.section === 'action' ? 'meeting' : 'imperative'
    const task = makeTask(baseText, deadline, options.sourceText, origin)
    if (task) return task
  }

  if (
    options.fromList &&
    options.section === 'action' &&
    !isInformationalListItem(baseText)
  ) {
    const task = makeTask(baseText, deadline, options.sourceText, 'meeting')
    if (task) return task
  }

  return null
}

function dedupeKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function addTaskWithDedupe(tasks: ExtractedTask[], byKey: Map<string, ExtractedTask>, task: ExtractedTask): void {
  const key = dedupeKey(task.title)
  if (!key) return
  const existing = byKey.get(key)
  if (existing) {
    if (!existing.deadline && task.deadline) existing.deadline = task.deadline
    if (task.completed) existing.completed = true
    return
  }
  byKey.set(key, task)
  tasks.push(task)
}

export function extractTasks(sourceText: string): TaskExtractionResult {
  const tasks: ExtractedTask[] = []
  const byKey = new Map<string, ExtractedTask>()
  const lines = sourceText.replace(/\r\n?/g, '\n').split('\n')
  let section: 'action' | 'info' | 'none' = 'none'

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim()
    if (!line) continue

    const heading = normalizeSectionHeading(line)
    if (heading && heading.split(' ').length <= 6 && !/[.!?]$/.test(heading)) {
      const headingBody = stripListPrefix(heading).body
      if (ACTION_HEADING_RE.test(headingBody)) {
        section = 'action'
        continue
      }
      if (NON_ACTION_HEADING_RE.test(headingBody)) {
        section = 'info'
        continue
      }
    }

    const closedCheckbox = CHECKBOX_RE.exec(line)
    const noisyCheckbox = closedCheckbox ? null : NOISY_CHECKBOX_RE.exec(line)
    if (closedCheckbox || noisyCheckbox) {
      const bracket = closedCheckbox ? closedCheckbox[1] : noisyCheckbox![1]
      const symbol = closedCheckbox?.[2]
      const content = closedCheckbox ? closedCheckbox[3] : noisyCheckbox![2]
      let validCheckbox = false
      let completed = false

      if (symbol) {
        validCheckbox = true
        completed = '☑☒✅'.includes(symbol)
      } else if (bracket !== undefined) {
        const trimmedBracket = bracket.trim()
        validCheckbox =
          /^[xX✓✔]$/.test(trimmedBracket) ||
          CHECKBOX_UNCHECKED_OCR_TOKENS_RE.test(trimmedBracket)
        completed = /^[xX✓✔]$/.test(trimmedBracket)
      }

      if (validCheckbox) {
        const task = evaluateCandidate(content, {
          sourceText: line,
          explicitOrigin: 'checklist',
          completed,
          fromList: true,
          section,
        })
        if (task) addTaskWithDedupe(tasks, byKey, task)
        continue
      }
    }

    const { body, fromList } = stripListPrefix(line)

    const todoMatch = TODO_MARKER_RE.exec(body)
    if (todoMatch) {
      const task = evaluateCandidate(todoMatch[1], {
        sourceText: line,
        explicitOrigin: 'todo',
        fromList: true,
        section,
      })
      if (task) addTaskWithDedupe(tasks, byKey, task)
      continue
    }

    const actionMatch = ACTION_MARKER_RE.exec(body)
    if (actionMatch) {
      const task = evaluateCandidate(actionMatch[1], {
        sourceText: line,
        explicitOrigin: 'action',
        fromList: true,
        section,
      })
      if (task) addTaskWithDedupe(tasks, byKey, task)
      continue
    }

    const ownerMatch = OWNER_MARKER_RE.exec(body)
    if (ownerMatch) {
      const task = evaluateCandidate(ownerMatch[1], {
        sourceText: line,
        fromList: true,
        section,
      })
      if (task) addTaskWithDedupe(tasks, byKey, task)
      continue
    }

    if (fromList) {
      const task = evaluateCandidate(body, {
        sourceText: line,
        fromList: true,
        section,
      })
      if (task) addTaskWithDedupe(tasks, byKey, task)
      continue
    }

    const sentences = splitSentences(body)
    for (const sentence of sentences) {
      const task = evaluateCandidate(sentence, {
        sourceText: sentence,
        fromList: false,
        section,
      })
      if (task) addTaskWithDedupe(tasks, byKey, task)
    }
  }

  return { tasks }
}
