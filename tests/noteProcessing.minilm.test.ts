import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  MINILM_DTYPE,
  MINILM_MODEL_ID,
  createMiniLmEmbedder,
  processNotes,
} from '../src/lib/note-processing/index.ts'

const RUN_INTEGRATION = process.env.RUN_MINILM_INTEGRATION === '1'

const SOURCE = [
  'Team sync notes',
  'The new onboarding flow looks good.',
  'We decided to move the launch to May 12.',
  'Action items',
  '1. Maya will update the landing page copy by Friday.',
  '2. Send the beta invite email to testers.',
].join('\n')

describe('MiniLM integration', () => {
  it(
    'runs real Xenova/all-MiniLM-L6-v2 q8 embeddings through the note engine',
    { skip: !RUN_INTEGRATION },
    async () => {
      assert.equal(MINILM_MODEL_ID, 'Xenova/all-MiniLM-L6-v2')
      assert.equal(MINILM_DTYPE, 'q8')

      const embedder = createMiniLmEmbedder()
      const vectors = await embedder(['budget review', 'financial planning'])
      assert.equal(vectors.length, 2)
      assert.equal(vectors[0].length, 384)
      assert.ok(vectors.every((vector) => vector.every((value) => Number.isFinite(value))))

      const result = await processNotes(SOURCE, {
        noteType: 'meeting',
        embedder,
        timeoutMs: 60000,
        maxKeyPoints: 4,
      })

      assert.equal(result.mode, 'semantic')
      assert.deepEqual(result.warnings, [])
      assert.ok(result.keyPoints.length > 0)
      assert.ok(
        result.keyPoints.every(
          (point) => point.semanticScore !== null && point.semanticScore >= 0 && point.semanticScore <= 1,
        ),
      )
      assert.ok(result.topics.length > 0)
      assert.ok(result.actionItems.length >= 2)
      assert.ok(result.decisions.length >= 1)
    },
  )
})
