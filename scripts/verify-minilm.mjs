import { pipeline, env } from '@huggingface/transformers'
import {
  MINILM_DTYPE,
  MINILM_MODEL_ID,
  createMiniLmEmbedder,
  processNotes,
} from '../src/lib/note-processing/index.ts'

env.allowLocalModels = false

const sample = [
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

const direct = await pipeline('feature-extraction', MINILM_MODEL_ID, { dtype: MINILM_DTYPE })
const directOutput = await direct(
  ['The launch is scheduled for Friday.', 'Maya will update the landing page by Friday.'],
  { pooling: 'mean', normalize: true },
)
const dims = Array.isArray(directOutput.dims) ? directOutput.dims : []
const data = Array.from(directOutput.data, (value) => Number(value))
console.log('direct MiniLM:', { model: MINILM_MODEL_ID, dtype: MINILM_DTYPE, dims, type: directOutput.type })
if (dims.length === 2 && dims[0] === 2 && dims[1] > 0) {
  const width = dims[1]
  const a = data.slice(0, width)
  const b = data.slice(width, width * 2)
  const dot = a.reduce((sum, value, index) => sum + value * b[index], 0)
  console.log('direct cosine similarity:', dot.toFixed(4))
}

const embedder = createMiniLmEmbedder()
const vectors = await embedder(['budget review', 'financial planning'])
console.log('engine embedder output:', vectors.length, 'vectors,', vectors[0]?.length, 'dimensions')

const result = await processNotes(sample, {
  noteType: 'meeting',
  embedder,
  maxKeyPoints: 5,
  maxTopics: 5,
  timeoutMs: 60000,
})
console.log('\nengine result:', {
  mode: result.mode,
  warnings: result.warnings,
  keyPoints: result.keyPoints.map((point) => ({
    rank: point.rank,
    score: point.score,
    semanticScore: point.semanticScore,
    lexicalScore: point.lexicalScore,
    text: point.text,
  })),
  topics: result.topics.map((topic) => ({ label: topic.label, keywords: topic.keywords })),
  actions: result.actionItems.map((item) => ({ text: item.text, owner: item.owner, deadline: item.deadline })),
  decisions: result.decisions.map((item) => item.text),
})
