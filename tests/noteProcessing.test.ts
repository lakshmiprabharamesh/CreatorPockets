import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  extractActionItems,
  extractDecisions,
  extractSourceSentences,
  identifyTopics,
  processNotes,
} from '../src/lib/note-processing/index.ts'
import type { NoteProcessingResult } from '../src/lib/note-processing/index.ts'

const MEETING_NOTES = [
  'Team sync notes',
  'Attendees: Maya, Jordan, Priya',
  '',
  'Summary',
  'The new onboarding flow looks good.',
  'Customer feedback shows that pricing clarity matters most.',
  '',
  'Decisions',
  'We decided to move the launch to May 12.',
  '',
  'Action items',
  '1. Maya will update the landing page copy by Friday.',
  '2. Send the beta invite email to testers.',
  '3. Jordan to review the analytics dashboard before Monday.',
].join('\n')

const GENERAL_NOTES = [
  'Project update',
  'The team reviewed the pricing page and collected customer feedback.',
  '',
  'Key points',
  'The main risk is the delayed migration deadline.',
  'Customer feedback shows that pricing clarity matters most.',
  'The budget was approved for the next quarter.',
  '',
  'Next steps',
  'TODO: Prepare a pricing comparison table by Friday.',
  'Owner: Priya - email the updated timeline to stakeholders tomorrow.',
].join('\n')

const LECTURE_NOTES = [
  'Photosynthesis',
  'Photosynthesis is the process by which plants convert light energy into chemical energy.',
  'Chlorophyll absorbs light in the blue and red parts of the spectrum.',
  'For example, a plant with more chlorophyll can absorb more light.',
  'The light reactions happen in the thylakoid membrane.',
  'The Calvin cycle uses ATP and NADPH to produce glucose.',
].join('\n')

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name: unknown }).name)
  }
  return ''
}

function assertGroundedResult(result: NoteProcessingResult, source: string): void {
  for (const sentence of result.sentences) {
    assert.equal(source.slice(sentence.start, sentence.end), sentence.text)
    assert.ok(source.includes(sentence.text))
  }
  for (const point of result.keyPoints) {
    assert.equal(source.slice(point.start, point.end), point.text)
    assert.ok(source.includes(point.text), `key point should be a source substring: ${point.text}`)
  }
  for (const action of result.actionItems) {
    assert.ok(source.includes(action.sourceText))
    assert.ok(action.sourceText.includes(action.text))
    if (action.owner) assert.ok(source.includes(action.owner))
    if (action.deadline) assert.ok(source.includes(action.deadline))
  }
  for (const decision of result.decisions) {
    assert.ok(source.includes(decision.sourceText))
    assert.ok(decision.sourceText.includes(decision.text))
  }
  const sentenceIds = new Set(result.sentences.map((sentence) => sentence.id))
  for (const topic of result.topics) {
    assert.ok(topic.label.length > 0)
    assert.ok(topic.keywords.length > 0)
    for (const id of topic.sentenceIds) assert.ok(sentenceIds.has(id))
  }
}

describe('note processing sentence extraction', () => {
  it('extracts source-grounded headings, sentences and list items with offsets', () => {
    const source = [
      '# Agenda',
      '- First item',
      '',
      'We met on Monday. Dr. Smith reviewed the plan.',
      '',
      'Action items',
      '1. Send report by Friday.',
    ].join('\n')

    const sentences = extractSourceSentences(source)
    const texts = sentences.map((sentence) => sentence.text)

    assert.ok(sentences.length >= 6)
    for (const sentence of sentences) {
      assert.equal(source.slice(sentence.start, sentence.end), sentence.text)
    }
    assert.ok(sentences.some((sentence) => sentence.isHeading && sentence.text === 'Agenda'))
    assert.ok(sentences.some((sentence) => sentence.isHeading && sentence.text === 'Action items'))
    assert.ok(sentences.some((sentence) => sentence.isListItem && sentence.text === 'First item'))
    assert.ok(sentences.some((sentence) => sentence.isListItem && sentence.text === 'Send report by Friday.'))
    assert.ok(texts.includes('We met on Monday.'))
    assert.ok(texts.includes('Dr. Smith reviewed the plan.'))
    assert.ok(!texts.includes('Dr.'))
  })

  it('keeps multiline paragraph sentence spans tied to the original source', () => {
    const source = 'First line continues\nonto the next line.\r\n\r\nSecond paragraph is here.'
    const sentences = extractSourceSentences(source)

    assert.equal(sentences.length, 2)
    assert.equal(source.slice(sentences[0].start, sentences[0].end), sentences[0].text)
    assert.match(sentences[0].text, /^First line continues\s+onto the next line\.$/)
    assert.equal(sentences[1].text, 'Second paragraph is here.')
  })

  it('handles empty or whitespace-only input', async () => {
    assert.deepEqual(extractSourceSentences(''), [])
    assert.deepEqual(extractSourceSentences('  \n\t\n '), [])
    const result = await processNotes('   \n\t\n ', { embedder: null })
    assert.deepEqual(result.sentences, [])
    assert.deepEqual(result.keyPoints, [])
    assert.deepEqual(result.topics, [])
    assert.deepEqual(result.actionItems, [])
    assert.deepEqual(result.decisions, [])
    assert.equal(result.summary, '')
    assert.equal(result.stats.sentenceCount, 0)
  })
})

describe('note processing meeting notes', () => {
  it('extracts grounded key points, topics, actions, owners, deadlines and decisions', async () => {
    const result = await processNotes(MEETING_NOTES, {
      noteType: 'meeting',
      embedder: null,
      maxKeyPoints: 5,
      maxTopics: 5,
    })

    assert.equal(result.noteType, 'meeting')
    assert.equal(result.mode, 'extractive-fallback')
    assert.match(result.warnings.join(' '), /extractive fallback/i)
    assertGroundedResult(result, MEETING_NOTES)

    assert.ok(result.keyPoints.length > 0 && result.keyPoints.length <= 5)
    assert.ok(result.keyPoints.every((point, index) => point.rank === index + 1))
    const normalizedKeyPoints = result.keyPoints.map((point) => point.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    assert.equal(new Set(normalizedKeyPoints).size, normalizedKeyPoints.length)
    for (const point of result.keyPoints) assert.ok(result.summary.includes(point.text))

    assert.ok(result.topics.length > 0 && result.topics.length <= 5)
    assert.ok(result.topics.some((topic) => /landing/i.test(topic.label)))
    assert.ok(result.topics.some((topic) => /onboarding/i.test(topic.label)))
    assert.ok(result.topics.some((topic) => /analytic|dashboard/i.test(topic.label)))
    assert.ok(result.topics.every((topic) => topic.keywords.length <= 6))

    assert.equal(result.actionItems.length, 3)
    const landing = result.actionItems.find((item) => /landing page/i.test(item.text))
    const beta = result.actionItems.find((item) => /beta invite/i.test(item.text))
    const analytics = result.actionItems.find((item) => /analytics dashboard/i.test(item.text))
    assert.ok(landing)
    assert.equal(landing.owner, 'Maya')
    assert.equal(landing.deadline, 'Friday')
    assert.ok(beta)
    assert.equal(beta.owner, null)
    assert.equal(beta.deadline, null)
    assert.ok(analytics)
    assert.equal(analytics.owner, 'Jordan')
    assert.equal(analytics.deadline, 'Monday')

    assert.equal(result.decisions.length, 1)
    assert.match(result.decisions[0].text, /move the launch to May 12/i)
    assert.equal(result.decisions[0].sourceText, 'We decided to move the launch to May 12.')

    assert.equal(result.stats.actionItemCount, result.actionItems.length)
    assert.equal(result.stats.decisionCount, result.decisions.length)
    assert.equal(result.stats.keyPointCount, result.keyPoints.length)
  })
})

describe('note processing general notes', () => {
  it('supports general notes and extracts explicit TODO, owner actions and approved decisions', async () => {
    const result = await processNotes(GENERAL_NOTES, {
      noteType: 'general',
      embedder: null,
      maxKeyPoints: 4,
      maxTopics: 5,
    })

    assert.equal(result.noteType, 'general')
    assert.equal(result.mode, 'extractive-fallback')
    assertGroundedResult(result, GENERAL_NOTES)
    assert.ok(result.keyPoints.length > 0 && result.keyPoints.length <= 4)
    assert.ok(result.keyPoints.some((point) => /risk/i.test(point.text)))
    assert.ok(result.topics.some((topic) => /pricing/i.test(topic.label) || topic.keywords.includes('pricing')))
    assert.ok(result.topics.some((topic) => /risk|migration/i.test(topic.label)))
    assert.ok(result.topics.some((topic) => /budget/i.test(topic.label) || topic.keywords.includes('budget')))

    assert.equal(result.actionItems.length, 2)
    const prepare = result.actionItems.find((item) => /comparison table/i.test(item.text))
    const email = result.actionItems.find((item) => /updated timeline/i.test(item.text))
    assert.ok(prepare)
    assert.equal(prepare.owner, null)
    assert.equal(prepare.deadline, 'Friday')
    assert.ok(email)
    assert.equal(email.owner, 'Priya')
    assert.equal(email.deadline, 'tomorrow')

    assert.equal(result.decisions.length, 1)
    assert.match(result.decisions[0].text, /budget was approved/i)
  })
})

describe('note processing lecture notes', () => {
  it('ranks definitions and concepts for lecture notes without inventing actions', async () => {
    const result = await processNotes(LECTURE_NOTES, {
      noteType: 'lecture',
      embedder: null,
      maxKeyPoints: 4,
      maxTopics: 5,
    })

    assert.equal(result.noteType, 'lecture')
    assert.equal(result.mode, 'extractive-fallback')
    assertGroundedResult(result, LECTURE_NOTES)

    assert.ok(result.sentences.some((sentence) => sentence.isHeading && sentence.text === 'Photosynthesis'))
    assert.ok(result.keyPoints.length > 0 && result.keyPoints.length <= 4)
    assert.match(result.keyPoints[0].text, /^Photosynthesis is the process/i)
    assert.ok(result.keyPoints[0].reasons.includes('explanation cue'))
    assert.ok(result.keyPoints.every((point) => !point.text.includes('\n')))
    assert.deepEqual(result.actionItems, [])
    assert.deepEqual(result.decisions, [])

    assert.ok(result.topics.length > 0)
    assert.ok(
      result.topics.some(
        (topic) =>
          /photosynthesis|light|chlorophyll/i.test(topic.label) ||
          topic.keywords.some((keyword) => /photosynthesis|light|chlorophyll/i.test(keyword)),
      ),
    )
    assert.ok(
      result.topics.some(
        (topic) =>
          /calvin|atp/i.test(topic.label) ||
          topic.keywords.some((keyword) => keyword === 'calvin' || keyword === 'atp'),
      ),
    )
  })

  it('applies note-type cues differently for meeting and lecture notes', async () => {
    const source = [
      'We discussed the budget for a while.',
      'We decided to move the launch to May.',
      'Maya will send the report by Friday.',
      'Photosynthesis is the process by which plants convert light energy into chemical energy.',
    ].join('\n')

    const meeting = await processNotes(source, { noteType: 'meeting', embedder: null, maxKeyPoints: 4 })
    const lecture = await processNotes(source, { noteType: 'lecture', embedder: null, maxKeyPoints: 4 })

    assert.match(meeting.keyPoints[0].text, /decided|Maya/i)
    assert.ok(meeting.keyPoints[0].reasons.includes('meeting cue'))
    assert.match(lecture.keyPoints[0].text, /^Photosynthesis/i)
    assert.ok(lecture.keyPoints[0].reasons.includes('explanation cue'))
  })
})

describe('note processing explicit action and decision extraction', () => {
  it('extracts owners, deadlines and decisions only from explicit source text', async () => {
    const source = [
      'Action items',
      '- Send the report.',
      '- Maya will call the vendor tomorrow at 5 p.m.',
      'Owner: Priya - update the budget by 2026-04-15.',
      'Assigned to Design team: review the mockups before March 3.',
      'We decided to launch on Monday.',
      'The team discussed pricing but did not decide.',
      "We haven't decided to change the vendor.",
      'Decision: Use the blue theme.',
      'The report was sent yesterday.',
      'Please find attached the budget.',
    ].join('\n')

    const result = await processNotes(source, { noteType: 'general', embedder: null })
    assertGroundedResult(result, source)

    assert.equal(result.actionItems.length, 4)
    assert.deepEqual(
      result.actionItems.map((item) => item.owner),
      [null, 'Maya', 'Priya', 'Design team'],
    )
    assert.deepEqual(
      result.actionItems.map((item) => item.deadline),
      [null, 'tomorrow at 5 p.m.', '2026-04-15', 'March 3'],
    )
    assert.match(result.actionItems[0].text, /^Send the report$/i)
    assert.match(result.actionItems[1].text, /^call the vendor/i)
    assert.match(result.actionItems[2].text, /^update the budget/i)
    assert.match(result.actionItems[3].text, /^review the mockups/i)

    assert.equal(result.decisions.length, 2)
    assert.ok(result.decisions.some((decision) => /We decided to launch on Monday/.test(decision.text)))
    assert.ok(result.decisions.some((decision) => /Use the blue theme/.test(decision.text)))
    assert.ok(result.decisions.every((decision) => !/haven't|did not decide/i.test(decision.sourceText)))
  })

  it('does not create actions or decisions from informational text', async () => {
    const source = [
      'The meeting covered the roadmap.',
      'The team discussed pricing.',
      'The report was sent yesterday.',
      'Please find attached the budget.',
      'The launch date was confirmed for April 3.',
    ].join('\n')

    const result = await processNotes(source, { noteType: 'meeting', embedder: null })
    assert.deepEqual(result.actionItems, [])
    assert.deepEqual(result.decisions, [])

    const sentences = extractSourceSentences(source)
    assert.deepEqual(extractActionItems(sentences), [])
    assert.deepEqual(extractDecisions(sentences), [])
    assert.ok(identifyTopics(sentences, 5).length > 0)
  })

  it('deduplicates repeated actions and merges missing owner or deadline information', async () => {
    const source = [
      '- Send the report by Friday.',
      '- Send the report by Friday.',
      '- Send the report.',
      '- The onboarding flow is simple.',
      '- The onboarding flow is simple!',
      '- Jordan will review the budget by Monday.',
      '- Jordan will review the budget.',
    ].join('\n')

    const result = await processNotes(source, { noteType: 'general', embedder: null, maxKeyPoints: 5 })
    assertGroundedResult(result, source)

    assert.equal(result.actionItems.length, 2)
    assert.equal(result.actionItems[0].deadline, 'Friday')
    assert.equal(result.actionItems[1].owner, 'Jordan')
    assert.equal(result.actionItems[1].deadline, 'Monday')

    assert.ok(result.stats.duplicateKeyPointsRemoved >= 2)
    const normalizedTexts = result.keyPoints.map((point) =>
      point.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    )
    assert.equal(new Set(normalizedTexts).size, normalizedTexts.length)
    assert.equal((result.summary.match(/onboarding flow is simple/gi) ?? []).length, 1)
  })
})

describe('note processing semantic ranking and fallback', () => {
  it('uses injected embeddings for ranking and semantic deduplication', async () => {
    let receivedTexts: string[] = []
    const embedder = async (texts: string[]): Promise<number[][]> => {
      receivedTexts = texts
      return texts.map((text) => {
        const lower = text.toLowerCase()
        if (lower.includes('alpha')) return [1, 0]
        if (lower.includes('beta')) return [0, 1]
        return [0.1, 0.1]
      })
    }

    const source = [
      'Alpha project planning starts now.',
      'Alpha project planning begins immediately.',
      'Beta project budget is separate.',
    ].join('\n')

    const result = await processNotes(source, {
      noteType: 'general',
      embedder,
      maxKeyPoints: 3,
    })

    assert.equal(result.mode, 'semantic')
    assert.deepEqual(result.warnings, [])
    assert.equal(receivedTexts.length, 3)
    assert.equal(result.keyPoints.length, 2)
    assert.equal(result.stats.duplicateKeyPointsRemoved, 1)
    assert.match(result.keyPoints[0].text, /Alpha/i)
    assert.equal(result.keyPoints[0].semanticScore !== null, true)
    assert.ok((result.keyPoints[0].semanticScore ?? 0) > (result.keyPoints[1].semanticScore ?? 1))
    assertGroundedResult(result, source)
  })

  it('falls back extractively when the embedder throws, returns invalid vectors, or is disabled', async () => {
    const source = 'Maya will send the report by Friday.\n\nThe budget was approved.'

    const failed = await processNotes(source, {
      noteType: 'meeting',
      embedder: async () => {
        throw new Error('model missing')
      },
    })
    assert.equal(failed.mode, 'extractive-fallback')
    assert.match(failed.warnings.join(' '), /model missing/)
    assert.ok(failed.keyPoints.length > 0)
    assert.ok(failed.actionItems.length > 0)

    const wrongShape = await processNotes(source, {
      noteType: 'meeting',
      embedder: async () => [[1, 2]],
    })
    assert.equal(wrongShape.mode, 'extractive-fallback')
    assert.match(wrongShape.warnings.join(' '), /returned 1 vectors for 2 sentences/)
    assert.ok(wrongShape.keyPoints.length > 0)

    const emptyVector = await processNotes(source, {
      noteType: 'meeting',
      embedder: async (texts) => texts.map(() => []),
    })
    assert.equal(emptyVector.mode, 'extractive-fallback')
    assert.match(emptyVector.warnings.join(' '), /empty vector/)
    assert.ok(emptyVector.keyPoints.length > 0)

    let calls = 0
    const disabled = await processNotes(source, {
      noteType: 'meeting',
      useEmbeddings: false,
      embedder: async () => {
        calls += 1
        return []
      },
    })
    assert.equal(calls, 0)
    assert.equal(disabled.mode, 'extractive-fallback')
    assert.match(disabled.warnings.join(' '), /disabled/)
    assert.ok(disabled.keyPoints.length > 0)
  })

  it('times out semantic work and returns extractive results', async () => {
    const started = Date.now()
    const result = await processNotes(MEETING_NOTES, {
      noteType: 'meeting',
      embedder: () => new Promise<number[][]>(() => {}),
      timeoutMs: 25,
      maxKeyPoints: 3,
    })
    const elapsed = Date.now() - started

    assert.equal(result.mode, 'extractive-fallback')
    assert.match(result.warnings.join(' '), /timed out/i)
    assert.ok(elapsed < 2000)
    assert.equal(result.keyPoints.length, 3)
    assert.ok(result.actionItems.length > 0)
    assert.ok(result.decisions.length > 0)
    assertGroundedResult(result, MEETING_NOTES)
  })

  it('rejects cancellation with AbortError before starting and while embeddings are pending', async () => {
    const preAborted = new AbortController()
    preAborted.abort()
    let preCalls = 0
    await assert.rejects(
      processNotes(MEETING_NOTES, {
        signal: preAborted.signal,
        embedder: async () => {
          preCalls += 1
          return []
        },
      }),
      (error: unknown) => errorName(error) === 'AbortError',
    )
    assert.equal(preCalls, 0)

    const controller = new AbortController()
    let pendingCalls = 0
    let sawSignal = false
    const pending = processNotes(MEETING_NOTES, {
      noteType: 'meeting',
      signal: controller.signal,
      embedder: (_texts, signal) => {
        pendingCalls += 1
        sawSignal = signal === controller.signal
        return new Promise<number[][]>(() => {})
      },
    })
    setTimeout(() => controller.abort(), 15)
    await assert.rejects(pending, (error: unknown) => errorName(error) === 'AbortError')
    assert.equal(pendingCalls, 1)
    assert.equal(sawSignal, true)
  })
})
