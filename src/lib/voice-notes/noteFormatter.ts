import type {
  NoteProcessingResult,
  NoteType,
  SourceSentence,
} from '../note-processing/index.ts'

export type VoiceNoteFormat = NoteType
export type NoteSectionKind =
  | 'topics'
  | 'points'
  | 'takeaways'
  | 'actions'
  | 'questions'
  | 'definitions'
  | 'explanations'
  | 'examples'

export interface EditableNoteItem {
  id: string
  text: string
  detail?: string
  owner?: string
  deadline?: string
  sourceSentenceId?: string
}

export interface EditableNoteSection {
  id: string
  title: string
  kind: NoteSectionKind
  items: EditableNoteItem[]
}

export interface VoiceNoteDocument {
  format: VoiceNoteFormat
  formatLabel: string
  mode: NoteProcessingResult['mode']
  warnings: string[]
  sections: EditableNoteSection[]
  stats: NoteProcessingResult['stats']
}

export interface VoiceNoteFormatOption {
  id: VoiceNoteFormat
  label: string
  description: string
  sections: string[]
}

export const VOICE_NOTE_FORMATS: readonly VoiceNoteFormatOption[] = [
  {
    id: 'general',
    label: 'General Notes',
    description: 'Topics, important points, key takeaways, reminders and actions.',
    sections: ['Topics', 'Important points', 'Key takeaways', 'Reminders and action items'],
  },
  {
    id: 'meeting',
    label: 'Meeting Notes',
    description: 'Discussion topics, decisions, owners, deadlines and open questions.',
    sections: [
      'Discussion topics',
      'Key points',
      'Decisions',
      'Action items',
      'Unresolved questions',
    ],
  },
  {
    id: 'lecture',
    label: 'Lecture Notes',
    description: 'Concepts, definitions, explanations, examples and takeaways.',
    sections: [
      'Main concepts',
      'Definitions',
      'Important explanations',
      'Examples',
      'Key takeaways',
    ],
  },
]

export function getVoiceNoteFormatLabel(format: VoiceNoteFormat): string {
  return VOICE_NOTE_FORMATS.find((option) => option.id === format)?.label ?? 'General Notes'
}

function topicItems(topics: NoteProcessingResult['topics']): EditableNoteItem[] {
  const unique = new Map(topics.map(topic => [topic.label.toLowerCase(), topic]))
  return Array.from(unique.values(), (topic) => ({
    id: `topic-${topic.id}`,
    text: topic.label,
    detail: topic.keywords.length > 0 ? topic.keywords.join(', ') : undefined,
  }))
}

function sentenceItems(
  prefix: string,
  sentences: SourceSentence[],
): EditableNoteItem[] {
  return sentences.map((sentence) => ({
    id: `${prefix}-${sentence.id}`,
    text: sentence.text,
    sourceSentenceId: sentence.id,
  }))
}

function excerptItems(
  prefix: string,
  excerpts: NoteProcessingResult['definitions'],
): EditableNoteItem[] {
  return excerpts.map((excerpt) => ({
    id: `${prefix}-${excerpt.id}`,
    text: excerpt.text,
    sourceSentenceId: excerpt.sourceSentenceId,
  }))
}

function actionItems(result: NoteProcessingResult): EditableNoteItem[] {
  const items: EditableNoteItem[] = []
  const seenSources = new Set<string>()
  for (const action of result.actionItems) {
    seenSources.add(action.sourceSentenceId)
    // Keep a trailing deadline in one editable field, so changing Friday to
    // Monday doesn't leave both dates in the exported action.
    let text = action.text
    let deadline = action.deadline ?? ''
    if (deadline && text.endsWith(` ${deadline}`)) {
      const prefix = text.slice(0, -deadline.length).trimEnd()
      const qualifier = /\s+(before|until|no later than)$/i.exec(prefix)
      if (qualifier) deadline = `${qualifier[1]} ${deadline}`
      const task = prefix.replace(/\s+(?:due(?: on| by)?|by|before|until|on|no later than)$/i, '').trimEnd()
      if (task) text = task
    }
    items.push({
      id: `action-${action.id}`,
      text,
      owner: action.owner ?? '',
      deadline,
      sourceSentenceId: action.sourceSentenceId,
    })
  }
  for (const reminder of result.reminders) {
    if (seenSources.has(reminder.sourceSentenceId)) continue
    items.push({
      id: `reminder-${reminder.id}`,
      text: reminder.text,
      owner: '',
      deadline: '',
      sourceSentenceId: reminder.sourceSentenceId,
    })
  }
  return items
}

function nonEmptySection(
  id: string,
  title: string,
  kind: NoteSectionKind,
  items: EditableNoteItem[],
): EditableNoteSection | null {
  const cleaned = items.filter((item) => item.text.trim().length > 0)
  if (cleaned.length === 0) return null
  return { id, title, kind, items: cleaned }
}

function lectureExplanations(result: NoteProcessingResult): EditableNoteItem[] {
  if (result.explanations.length > 0) {
    return excerptItems('explanation', result.explanations)
  }
  const used = new Set<string>([
    ...result.definitions.map((item) => item.sourceSentenceId),
    ...result.examples.map((item) => item.sourceSentenceId),
  ])
  return result.keyPoints
    .filter((point) => !used.has(point.id))
    .map((point) => ({
      id: `explanation-${point.id}`,
      text: point.text,
      sourceSentenceId: point.id,
    }))
}

function lectureConcepts(result: NoteProcessingResult): EditableNoteItem[] {
  const concepts = topicItems(result.topics)
  for (const definition of result.definitions) {
    const subject = /^([\w'’-]+(?:\s+[\w'’-]+){0,4})\s+(?:is|are|refers to|means)\b/i.exec(definition.text)?.[1]
    if (subject && !concepts.some(item => item.text.toLowerCase() === subject.toLowerCase())) {
      concepts.unshift({ id: definition.id, text: subject, sourceSentenceId: definition.sourceSentenceId })
    }
  }
  return concepts.slice(0, 5)
}

export function formatNotesForDocument(result: NoteProcessingResult): VoiceNoteDocument {
  const sections: Array<EditableNoteSection | null> = []
  const actions = actionItems(result)
  const assigned = new Set(actions.map(item => item.sourceSentenceId))
  const points = result.keyPoints.filter(point => !assigned.has(point.id))

  if (result.noteType === 'general') {
    const takeawayCount = points.length > 3 ? 2 : points.length > 1 ? 1 : 0
    sections.push(
      nonEmptySection('topics', 'Topics', 'topics', topicItems(result.topics)),
      nonEmptySection('points', 'Important points', 'points', sentenceItems('point', points.slice(takeawayCount))),
      nonEmptySection('takeaways', 'Key takeaways', 'takeaways', sentenceItems('takeaway', points.slice(0, takeawayCount))),
      nonEmptySection('actions', 'Reminders and action items', 'actions', actions),
    )
  } else if (result.noteType === 'meeting') {
    for (const item of [...result.decisions, ...result.unresolvedQuestions]) assigned.add(item.sourceSentenceId)
    sections.push(
      nonEmptySection('topics', 'Discussion topics', 'topics', topicItems(result.topics)),
      nonEmptySection('points', 'Key points', 'points', sentenceItems('point', points.filter(point => !assigned.has(point.id)))),
      nonEmptySection(
        'decisions',
        'Decisions',
        'points',
        result.decisions.map((decision) => ({
          id: `decision-${decision.id}`,
          text: decision.text,
          sourceSentenceId: decision.sourceSentenceId,
        })),
      ),
      nonEmptySection('actions', 'Action items', 'actions', actions),
      nonEmptySection(
        'questions',
        'Unresolved questions',
        'questions',
        excerptItems('question', result.unresolvedQuestions),
      ),
    )
  } else {
    const explanations = lectureExplanations(result)
    const covered = new Set([...result.definitions, ...result.examples, ...explanations].map(item => item.sourceSentenceId))
    const takeaways = result.keyPoints.filter(point => !covered.has(point.id)).slice(0, 2)
    sections.push(
      nonEmptySection('topics', 'Main concepts', 'topics', lectureConcepts(result)),
      nonEmptySection(
        'definitions',
        'Definitions',
        'definitions',
        excerptItems('definition', result.definitions),
      ),
      nonEmptySection(
        'explanations',
        'Important explanations',
        'explanations',
        explanations,
      ),
      nonEmptySection('examples', 'Examples', 'examples', excerptItems('example', result.examples)),
      nonEmptySection('takeaways', 'Key takeaways', 'takeaways', sentenceItems('takeaway', takeaways)),
    )
  }

  return {
    format: result.noteType,
    formatLabel: getVoiceNoteFormatLabel(result.noteType),
    mode: result.mode,
    warnings: [...result.warnings],
    sections: sections.filter((section): section is EditableNoteSection => section !== null),
    stats: result.stats,
  }
}

export function documentHasContent(document: VoiceNoteDocument): boolean {
  return document.sections.some((section) =>
    section.items.some((item) => item.text.trim().length > 0),
  )
}

function cleanLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function cleanText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function actionMetaLines(item: EditableNoteItem): string[] {
  const lines: string[] = []
  const owner = cleanLine(item.owner ?? '')
  const deadline = cleanLine(item.deadline ?? '')
  if (owner) lines.push(`Owner: ${owner}`)
  if (deadline) lines.push(`Deadline: ${deadline}`)
  return lines
}

function serialize(document: VoiceNoteDocument, markdown: boolean): string {
  const lines: string[] = [`${markdown ? '# ' : ''}Voice to Notes — ${document.formatLabel}`]
  for (const section of document.sections) {
    const items = section.items.filter((item) => item.text.trim().length > 0)
    if (items.length === 0) continue
    lines.push('', `${markdown ? '## ' : ''}${section.title}`)
    for (const item of items) {
      const text = cleanText(item.text).replace(/\n/g, '\n  ')
      lines.push(markdown && section.kind === 'actions' ? `- [ ] ${text}` : `- ${text}`)
      if (section.kind === 'actions') {
        for (const meta of actionMetaLines(item)) lines.push(markdown ? `  - ${meta}` : `  ${meta}`)
      }
    }
  }
  return `${lines.join('\n').trimEnd()}\n`
}

export function formatDocumentAsText(document: VoiceNoteDocument): string {
  return serialize(document, false)
}

export function formatDocumentAsMarkdown(document: VoiceNoteDocument): string {
  return serialize(document, true)
}

export function getVoiceNoteExportBaseName(sourceName: string | undefined, format: VoiceNoteFormat): string {
  const fallback = `voice-notes-${format}`
  if (!sourceName) return fallback
  const base = sourceName
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return base ? `${base}-${format}-notes` : fallback
}
