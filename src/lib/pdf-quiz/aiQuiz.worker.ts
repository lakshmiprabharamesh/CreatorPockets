import type {
  AiQuizResult,
  AiWorkerRequest,
  AiWorkerResponse,
  QuizConfig,
  QuizQuestion,
} from './types'
import { normalizeAiQuestions, pickSourceChunks, validateQuestionAgainstSource } from './quickQuiz'

type TextGenerationPipeline = (messages: unknown, options?: Record<string, unknown>) => Promise<unknown>

let generator: TextGenerationPipeline | null = null
let loadedKey: string | null = null
let loadedDevice: 'webgpu' | 'wasm' = 'wasm'
let loadedDtype = 'q8'

const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct'

function post(message: AiWorkerResponse): void {
  self.postMessage(message)
}

async function detectWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown | null> } }
    if (!nav?.gpu?.requestAdapter) return false
    const adapter = await nav.gpu.requestAdapter()
    return adapter !== null
  } catch {
    return false
  }
}

interface HfProgressPayload {
  status?: string
  file?: string
  loaded?: number
  total?: number
  progress?: number
}

async function ensurePipeline(jobId: string): Promise<{ pipe: TextGenerationPipeline; device: 'webgpu' | 'wasm'; dtype: string }> {
  const webGpuAvailable = await detectWebGpu()
  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: string; key: string }> = webGpuAvailable
    ? [
        { device: 'webgpu', dtype: 'q4f16', key: `${MODEL_ID}:webgpu:q4f16` },
        { device: 'wasm', dtype: 'q8', key: `${MODEL_ID}:wasm:q8` },
      ]
    : [{ device: 'wasm', dtype: 'q8', key: `${MODEL_ID}:wasm:q8` }]

  if (generator && loadedKey && attempts.some((a) => a.key === loadedKey)) {
    post({ type: 'device-selected', jobId, device: loadedDevice, dtype: loadedDtype })
    post({
      type: 'load-progress',
      jobId,
      progress: {
        phase: 'ready',
        message: `Model ready (${loadedDevice.toUpperCase()} · ${loadedDtype}) — reused from session memory.`,
        percent: 100,
        fromCache: true,
      },
    })
    return { pipe: generator, device: loadedDevice, dtype: loadedDtype }
  }

  if (generator) {
    // dispose if possible
    const anyGen = generator as unknown as { dispose?: () => Promise<void> }
    await anyGen.dispose?.().catch(() => {})
    generator = null
    loadedKey = null
  }

  const { pipeline } = await import('@huggingface/transformers')
  const fileTotals = new Map<string, { loaded: number; total: number }>()
  const progressCallback = (raw: unknown) => {
    const event = (raw ?? {}) as HfProgressPayload
    const file = event.file
    if (file && typeof event.loaded === 'number' && typeof event.total === 'number' && event.total > 0) {
      fileTotals.set(file, { loaded: event.loaded, total: event.total })
      let loadedSum = 0
      let totalSum = 0
      for (const item of fileTotals.values()) {
        loadedSum += item.loaded
        totalSum += item.total
      }
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'loading',
          message: `Downloading ${file.split('/').pop() ?? file}…`,
          percent: totalSum > 0 ? Math.min(99, Math.round((loadedSum / totalSum) * 100)) : null,
          file,
        },
      })
      return
    }
    if (event.status === 'progress' && typeof event.progress === 'number') {
      post({
        type: 'load-progress',
        jobId,
        progress: {
          phase: 'loading',
          message: file ? `Downloading ${file.split('/').pop() ?? file}…` : 'Downloading AI model…',
          percent: Math.min(99, Math.round(event.progress)),
          file,
        },
      })
      return
    }
    if (event.status === 'initiate') {
      post({
        type: 'load-progress',
        jobId,
        progress: { phase: 'loading', message: file ? `Preparing ${file.split('/').pop() ?? file}…` : 'Preparing AI model…', percent: null, file },
      })
      return
    }
    if (event.status === 'done' && file) {
      post({
        type: 'load-progress',
        jobId,
        progress: { phase: 'initializing', message: `Cached ${file.split('/').pop() ?? file}. Initializing…`, percent: null, file },
      })
    }
  }

  let lastError: unknown = null
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i]
    try {
      if (i > 0) {
        post({
          type: 'load-progress',
          jobId,
          progress: { phase: 'initializing', message: `Falling back to ${attempt.device.toUpperCase()} (${attempt.dtype})…`, percent: null },
        })
      } else {
        post({
          type: 'load-progress',
          jobId,
          progress: { phase: 'initializing', message: `Loading Qwen2.5 0.5B Instruct (${attempt.device.toUpperCase()} · ${attempt.dtype})…`, percent: null },
        })
      }

      const pipe = (await pipeline('text-generation', MODEL_ID, {
        device: attempt.device,
        dtype: attempt.dtype as never,
        progress_callback: progressCallback,
      })) as unknown as TextGenerationPipeline

      generator = pipe
      loadedDevice = attempt.device
      loadedDtype = attempt.dtype
      loadedKey = attempt.key
      post({ type: 'device-selected', jobId, device: attempt.device, dtype: attempt.dtype })
      post({
        type: 'load-progress',
        jobId,
        progress: { phase: 'ready', message: `Model ready (${attempt.device.toUpperCase()} · ${attempt.dtype}).`, percent: 100 },
      })
      return { pipe, device: attempt.device, dtype: attempt.dtype }
    } catch (error) {
      lastError = error
    }
  }

  throw lastError ?? new Error('Unable to initialize the AI quiz model.')
}

function buildPrompt(sourceChunk: string, config: QuizConfig, count: number): Array<{ role: string; content: string }> {
  const typeInstruction =
    config.questionType === 'multiple-choice'
      ? 'Use only "multiple-choice" questions with exactly 4 options.'
      : config.questionType === 'true-false'
        ? 'Use only "true-false" questions with options ["True","False"].'
        : 'Use a mix of "multiple-choice" and "true-false". Multiple-choice must have exactly 4 options.'

  const difficultyInstruction =
    config.difficulty === 'easy'
      ? 'Easy: direct facts stated clearly in the text.'
      : config.difficulty === 'medium'
        ? 'Medium: requires understanding a key point, but answer must still be directly supported by the text.'
        : 'Hard: focuses on specific details/relationships, but answer must still be directly supported by the text.'

  return [
    {
      role: 'system',
      content:
        'You create quizzes from source text. Output ONLY valid JSON. Never invent facts not present in the source. Every question must include a short supporting evidence excerpt copied from the source.',
    },
    {
      role: 'user',
      content: `Create ${count} quiz questions from the SOURCE TEXT.

Rules:
- ${typeInstruction}
- ${difficultyInstruction}
- Questions must be unambiguous and answerable only from SOURCE TEXT.
- "evidence" must be a short exact excerpt copied from SOURCE TEXT.
- "explanation" must be one sentence grounded in the evidence.
- No duplicate questions.
- Output JSON only in this shape:
{"questions":[{"type":"multiple-choice|true-false","question":"...","options":["..."],"correctAnswer":"...","explanation":"...","evidence":"..."}]}

SOURCE TEXT:
${sourceChunk}`,
    },
  ]
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // try to find first JSON object
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      const slice = trimmed.slice(start, end + 1)
      try {
        return JSON.parse(slice)
      } catch {
        // try repairing common trailing comma issues lightly
        const repaired = slice.replace(/,\s*([}\]])/g, '$1')
        return JSON.parse(repaired)
      }
    }
    throw new Error('Model did not return valid JSON.')
  }
}

function getGeneratedText(output: unknown): string {
  if (Array.isArray(output) && output[0] && typeof output[0] === 'object') {
    const first = output[0] as Record<string, unknown>
    const generated = first.generated_text
    if (typeof generated === 'string') return generated
    if (Array.isArray(generated)) {
      const last = generated[generated.length - 1]
      if (last && typeof last === 'object' && typeof (last as Record<string, unknown>).content === 'string') {
        return String((last as Record<string, unknown>).content)
      }
      // chat template sometimes returns {role,content}
      const textParts = generated
        .map((part) => {
          if (!part || typeof part !== 'object') return ''
          const p = part as Record<string, unknown>
          if (typeof p.content === 'string') return p.content
          return ''
        })
        .filter(Boolean)
      if (textParts.length > 0) return textParts[textParts.length - 1]
    }
  }
  if (output && typeof output === 'object' && typeof (output as Record<string, unknown>).generated_text === 'string') {
    return String((output as Record<string, unknown>).generated_text)
  }
  return ''
}

async function generateBatch(
  pipe: TextGenerationPipeline,
  sourceChunk: string,
  config: QuizConfig,
  count: number,
): Promise<unknown> {
  const messages = buildPrompt(sourceChunk, config, count)
  const result = await pipe(messages, {
    max_new_tokens: Math.min(900, Math.max(350, count * 180)),
    temperature: 0.2,
    do_sample: false,
    top_p: 0.9,
    return_full_text: false,
  })
  const text = getGeneratedText(result)
  return extractJsonObject(text)
}

self.onmessage = async (event: MessageEvent<AiWorkerRequest>) => {
  const message = event.data
  if (!message || message.type !== 'generate') return
  const { jobId, config, sourceText, sourceChunks } = message

  try {
    const { pipe, device, dtype } = await ensurePipeline(jobId)
    const chunks = sourceChunks.length > 0 ? sourceChunks : pickSourceChunks(sourceText, 2)
    if (chunks.length === 0) {
      throw new Error('Not enough readable text was found to generate an AI quiz.')
    }

    const requested = config.questionCount
    const batchSize = requested <= 5 ? requested : 5
    const totalBatches = Math.ceil(requested / batchSize)
    const accepted: QuizQuestion[] = []
    const seen = new Set<string>()

    for (let batch = 0; batch < totalBatches; batch += 1) {
      const remaining = requested - accepted.length
      if (remaining <= 0) break
      const want = Math.min(batchSize, remaining)
      const chunk = chunks[batch % chunks.length]

      post({
        type: 'generate-progress',
        jobId,
        progress: {
          batchIndex: batch + 1,
          totalBatches,
          percent: Math.round((batch / totalBatches) * 100),
          acceptedCount: accepted.length,
        },
      })

      let batchAccepted = 0
      let attempts = 0
      while (batchAccepted < want && attempts < 2) {
        attempts += 1
        try {
          const raw = await generateBatch(pipe, chunk, config, want - batchAccepted)
          const normalized = normalizeAiQuestions(raw, sourceText, config)
          for (const q of normalized.questions) {
            const key = q.question.toLowerCase().replace(/\s+/g, ' ').trim()
            if (seen.has(key)) continue
            const validation = validateQuestionAgainstSource(q, sourceText)
            if (!validation.ok) continue
            seen.add(key)
            accepted.push({ ...q, id: `ai-${accepted.length + 1}` })
            batchAccepted += 1
            if (accepted.length >= requested) break
          }
        } catch {
          // bounded retry; continue
        }
      }

      post({
        type: 'generate-progress',
        jobId,
        progress: {
          batchIndex: batch + 1,
          totalBatches,
          percent: Math.round(((batch + 1) / totalBatches) * 100),
          acceptedCount: accepted.length,
        },
      })

      // If a batch yields nothing at all, try a different chunk once before moving on
      if (batchAccepted === 0 && chunks.length > 1) {
        const altChunk = chunks[(batch + 1) % chunks.length]
        try {
          const raw = await generateBatch(pipe, altChunk, config, Math.min(3, remaining))
          const normalized = normalizeAiQuestions(raw, sourceText, config)
          for (const q of normalized.questions) {
            const key = q.question.toLowerCase().replace(/\s+/g, ' ').trim()
            if (seen.has(key)) continue
            if (!validateQuestionAgainstSource(q, sourceText).ok) continue
            seen.add(key)
            accepted.push({ ...q, id: `ai-${accepted.length + 1}` })
            if (accepted.length >= requested) break
          }
        } catch {
          // ignore and continue
        }
      }
    }

    const result: AiQuizResult = {
      questions: accepted.slice(0, requested),
      device,
      modelId: MODEL_ID,
      dtype,
    }

    post({ type: 'result', jobId, result })
  } catch (error) {
    post({
      type: 'error',
      jobId,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
