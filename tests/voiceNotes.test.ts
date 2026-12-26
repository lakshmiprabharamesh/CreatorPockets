import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { processNotes, type NoteType } from '../src/lib/note-processing/index.ts'
import {
  AudioInputError, MAX_AUDIO_FILE_BYTES, validateAudioFileMetadata,
} from '../src/lib/voice-notes/audioInput.ts'
import {
  extensionForRecordingMimeType, formatMicrophoneError,
} from '../src/lib/voice-notes/audioRecording.ts'
import {
  documentHasContent, formatDocumentAsMarkdown, formatDocumentAsText,
  formatNotesForDocument, getVoiceNoteExportBaseName,
} from '../src/lib/voice-notes/noteFormatter.ts'
import { runNoteProcessing } from '../src/lib/voice-notes/notesClient.ts'

const meeting = 'The team reviewed the launch budget. We decided to move the launch to Monday. Sarah will send the report by Friday. Who will review the final budget?'

async function notes(text: string, noteType: NoteType) {
  return formatNotesForDocument(await processNotes(text, { noteType, useEmbeddings: false }))
}

describe('Voice to Notes', () => {
  it('keeps decisions, questions and assigned tasks distinct from discussion points', async () => {
    const doc = await notes(meeting, 'meeting')
    assert.equal(doc.mode, 'extractive-fallback')
    assert.deepEqual(doc.sections.map(section => section.title), [
      'Discussion topics', 'Key points', 'Decisions', 'Action items', 'Unresolved questions',
    ])
    const [topics, points, decisions, actions, questions] = doc.sections
    assert.equal(new Set(topics.items.map(item => item.text)).size, topics.items.length)
    assert.deepEqual(points.items.map(item => item.text), ['The team reviewed the launch budget.'])
    assert.equal(decisions.items.length, 1)
    assert.equal(actions.items.length, 1)
    assert.equal(actions.items[0].owner, 'Sarah')
    assert.equal(actions.items[0].deadline, 'Friday')
    assert.equal(questions.items[0].text, 'Who will review the final budget?')
  })

  it('does not promote an answered question or speculative decision to an open question or decision', async () => {
    const doc = await notes('Who will review the budget? Sarah will review the budget. Have we decided to launch?', 'meeting')
    assert.ok(!doc.sections.some(section => ['questions', 'decisions'].includes(section.id)))
  })

  it('extracts explicitly pending questions and omits unsupported sections', async () => {
    const doc = await notes('Open question: Which venue should we book? The team discussed travel costs.', 'meeting')
    assert.match(formatDocumentAsText(doc), /Unresolved questions\n- Which venue should we book\?/)
    assert.doesNotMatch(formatDocumentAsText(doc), /Action items|Owner:|Decisions/)
  })

  it('keeps reminders unassigned, deduplicated and separate from key takeaways', async () => {
    const doc = await notes('The library has a quiet room. The goal is to record a podcast. Remember to call the library tomorrow. Remember to call the library tomorrow.', 'general')
    const text = formatDocumentAsText(doc)
    assert.equal(text.match(/call the library/gi)?.length, 1)
    assert.match(text, /Deadline: tomorrow/)
    assert.doesNotMatch(text, /Owner:/)
    assert.equal(text.match(/record a podcast/g)?.length, 1)
    assert.match(text, /Key takeaways/)
  })

  it('preserves lecture evidence, separating definitions, examples and explanations', async () => {
    const source = 'Photosynthesis is the process by which plants convert light into chemical energy. Chlorophyll absorbs light. For example, green leaves use sunlight to produce sugar. Plants are important for life on earth.'
    const doc = await notes(source, 'lecture')
    assert.deepEqual(doc.sections.map(section => section.id), ['topics', 'definitions', 'explanations', 'examples', 'takeaways'])
    assert.ok(doc.sections[0].items.some(item => item.text === 'Photosynthesis'))
    const excerpts = doc.sections.slice(1).flatMap(section => section.items.map(item => item.text))
    assert.equal(excerpts.length, 4)
    assert.equal(new Set(excerpts).size, 4)
    assert.ok(excerpts.every(text => source.includes(text)))
  })

  it('exports current edits, omits deleted or blank content and replaces the original deadline', async () => {
    const doc = await notes(meeting, 'meeting')
    const action = doc.sections.find(section => section.kind === 'actions')!.items[0]
    action.owner = 'Alex'
    action.deadline = 'Thursday'
    doc.sections[1].items = [{ id: 'blank', text: '  ' }]
    const md = formatDocumentAsMarkdown(doc)
    assert.match(md, /## Action items\n- \[ \] send the report/)
    for (const text of [md, formatDocumentAsText(doc)]) {
      assert.match(text, /Owner: Alex/)
      assert.match(text, /Deadline: Thursday/)
      assert.doesNotMatch(text, /Friday|Sarah|Key points/)
    }
    for (const section of doc.sections) section.items = []
    assert.equal(documentHasContent(doc), false)
    assert.equal(getVoiceNoteExportBaseName('Team sync.wav', 'meeting'), 'Team-sync-meeting-notes')
  })

  it('rejects empty, oversized and unsupported files before decoding', () => {
    const file = { name: 'clip.wav', type: 'audio/wav', size: MAX_AUDIO_FILE_BYTES }
    validateAudioFileMetadata(file)
    for (const [candidate, kind] of [
      [{ ...file, size: 0 }, 'empty'], [{ ...file, size: file.size + 1 }, 'size'],
      [{ ...file, name: 'movie.mp4', type: 'video/mp4' }, 'format'],
    ] as const) {
      assert.throws(() => validateAudioFileMetadata(candidate), error => error instanceof AudioInputError && error.kind === kind)
    }
  })

  it('offers an upload path after microphone failures and identifies recorder containers', () => {
    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError']) {
      assert.match(formatMicrophoneError(new DOMException('', name)), /upload/i)
    }
    assert.equal(extensionForRecordingMimeType('audio/mp4;codecs=mp4a'), 'm4a')
    assert.equal(extensionForRecordingMimeType('audio/webm;codecs=opus'), 'webm')
  })

  it('does not start a worker for cancelled jobs or blank transcripts', async () => {
    const options = { transcript: meeting, noteType: 'meeting' as const, timeoutMs: 30000 }
    await assert.rejects(runNoteProcessing({ ...options, signal: AbortSignal.abort() }), { name: 'AbortError' })
    await assert.rejects(runNoteProcessing({ ...options, transcript: '  ' }), /transcribe some text/)
  })
})
