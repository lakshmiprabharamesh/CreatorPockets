import type {
  MiniLmEmbedderOptions,
  MiniLmLoadProgress,
  NoteEmbedder,
} from './types.ts'
import { throwIfAborted } from './errors.ts'

export const MINILM_MODEL_ID = 'Xenova/all-MiniLM-L6-v2'
export const MINILM_DTYPE = 'q8'

interface FeatureExtractionOutput {
  dims?: unknown
  data?: unknown
  tolist?: () => unknown
}

type FeatureExtractor = (
  texts: string[],
  options?: { pooling?: 'mean' | 'cls'; normalize?: boolean },
) => Promise<FeatureExtractionOutput>

interface TransformersModule {
  pipeline: (task: string, modelId: string, options?: Record<string, unknown>) => Promise<unknown>
}

interface ExtractorEntry {
  promise: Promise<FeatureExtractor>
  ready: boolean
  listeners: Set<(progress: MiniLmLoadProgress) => void>
}

interface HfProgressPayload {
  status?: string
  file?: string
  loaded?: number
  total?: number
  progress?: number
}

const extractorCache = new Map<string, ExtractorEntry>()

function cacheKey(modelId: string, dtype: string): string {
  return `${modelId}:${dtype}`
}

function notifyEntry(entry: ExtractorEntry, progress: MiniLmLoadProgress): void {
  for (const listener of [...entry.listeners]) {
    try {
      listener(progress)
    } catch {
      // Progress reporting must never break model loading.
    }
  }
}

async function loadExtractor(
  modelId: string,
  dtype: string,
  emit: (progress: MiniLmLoadProgress) => void,
): Promise<FeatureExtractor> {
  const transformers = (await import('@huggingface/transformers')) as unknown as TransformersModule
  const fileTotals = new Map<string, { loaded: number; total: number }>()
  const progressCallback = (raw: unknown) => {
    const event = (raw ?? {}) as HfProgressPayload
    const file = event.file
    if (
      file &&
      typeof event.loaded === 'number' &&
      typeof event.total === 'number' &&
      event.total > 0
    ) {
      fileTotals.set(file, { loaded: event.loaded, total: event.total })
      let loadedSum = 0
      let totalSum = 0
      for (const item of fileTotals.values()) {
        loadedSum += item.loaded
        totalSum += item.total
      }
      emit({
        phase: 'loading',
        message: `Downloading ${file.split('/').pop() ?? file}…`,
        percent: totalSum > 0 ? Math.min(99, Math.round((loadedSum / totalSum) * 100)) : null,
        file,
      })
      return
    }
    if (event.status === 'progress' && typeof event.progress === 'number') {
      emit({
        phase: 'loading',
        message: file
          ? `Downloading ${file.split('/').pop() ?? file}…`
          : 'Downloading MiniLM model…',
        percent: Math.min(99, Math.round(event.progress)),
        file,
      })
      return
    }
    if (event.status === 'initiate') {
      emit({
        phase: 'loading',
        message: file
          ? `Preparing ${file.split('/').pop() ?? file}…`
          : 'Preparing MiniLM model…',
        percent: null,
        file,
      })
      return
    }
    if (event.status === 'done' && file) {
      emit({
        phase: 'loading',
        message: `Cached ${file.split('/').pop() ?? file}. Initializing…`,
        percent: null,
        file,
      })
    }
  }

  const pipe = await transformers.pipeline('feature-extraction', modelId, {
    dtype,
    progress_callback: progressCallback,
  })
  if (typeof pipe !== 'function') {
    throw new Error('MiniLM feature-extraction pipeline could not be initialized.')
  }
  return pipe as FeatureExtractor
}

function getExtractor(
  modelId: string,
  dtype: string,
  onLoadProgress?: (progress: MiniLmLoadProgress) => void,
): Promise<FeatureExtractor> {
  const key = cacheKey(modelId, dtype)
  const existing = extractorCache.get(key)
  if (existing) {
    if (existing.ready) {
      onLoadProgress?.({
        phase: 'ready',
        message: 'MiniLM model ready — reused from browser cache.',
        percent: 100,
        fromCache: true,
      })
      return existing.promise
    }
    if (onLoadProgress) existing.listeners.add(onLoadProgress)
    return existing.promise
  }

  const entry: ExtractorEntry = {
    promise: Promise.resolve() as unknown as Promise<FeatureExtractor>,
    ready: false,
    listeners: new Set(),
  }
  if (onLoadProgress) entry.listeners.add(onLoadProgress)
  entry.promise = loadExtractor(modelId, dtype, (progress) => notifyEntry(entry, progress))
  entry.promise
    .then(() => {
      entry.ready = true
      notifyEntry(entry, {
        phase: 'ready',
        message: 'MiniLM model ready — computing semantic relevance.',
        percent: 100,
      })
      entry.listeners.clear()
    })
    .catch(() => {
      if (extractorCache.get(key) === entry) extractorCache.delete(key)
      entry.listeners.clear()
    })
  extractorCache.set(key, entry)
  return entry.promise
}

function decodeEmbeddings(output: FeatureExtractionOutput, expectedCount: number): number[][] {
  if (!output || typeof output !== 'object') {
    throw new Error('MiniLM returned an unexpected embedding output.')
  }

  let rows: unknown
  const dims = output.dims
  if (
    Array.isArray(dims) &&
    dims.length === 2 &&
    dims[0] === expectedCount &&
    typeof dims[1] === 'number' &&
    dims[1] > 0 &&
    output.data &&
    typeof (output.data as ArrayLike<number>).length === 'number'
  ) {
    const width = dims[1]
    const data = output.data as ArrayLike<number>
    const decoded: number[][] = []
    for (let i = 0; i < expectedCount; i += 1) {
      const row: number[] = []
      for (let j = 0; j < width; j += 1) {
        row.push(Number(data[i * width + j]))
      }
      decoded.push(row)
    }
    rows = decoded
  } else if (typeof output.tolist === 'function') {
    rows = output.tolist()
  }

  if (!Array.isArray(rows) || rows.length !== expectedCount) {
    throw new Error(
      `MiniLM returned ${Array.isArray(rows) ? rows.length : 'invalid'} embeddings for ${expectedCount} inputs.`,
    )
  }

  const embeddings: number[][] = []
  let width = 0
  for (const rawRow of rows) {
    if (!Array.isArray(rawRow) || rawRow.length === 0) {
      throw new Error('MiniLM returned an invalid embedding row.')
    }
    if (width === 0) width = rawRow.length
    if (rawRow.length !== width) {
      throw new Error('MiniLM returned embeddings with inconsistent dimensions.')
    }
    const row = rawRow.map((value) => Number(value))
    if (row.some((value) => !Number.isFinite(value))) {
      throw new Error('MiniLM returned a non-finite embedding value.')
    }
    embeddings.push(row)
  }
  return embeddings
}

export function createMiniLmEmbedder(options: MiniLmEmbedderOptions = {}): NoteEmbedder {
  const modelId = options.modelId ?? MINILM_MODEL_ID
  const dtype = options.dtype ?? MINILM_DTYPE

  return async (texts: string[], signal?: AbortSignal): Promise<number[][]> => {
    throwIfAborted(signal)
    if (texts.length === 0) return []
    const extractor = await getExtractor(modelId, dtype, options.onLoadProgress)
    throwIfAborted(signal)
    const output = await extractor(texts, { pooling: 'mean', normalize: true })
    throwIfAborted(signal)
    return decodeEmbeddings(output, texts.length)
  }
}

export function clearMiniLmEmbedderCache(): void {
  extractorCache.clear()
}
