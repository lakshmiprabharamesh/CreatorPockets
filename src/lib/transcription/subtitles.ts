import type { TranscriptSegment } from './types'

function clampNonNegative(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0
  return seconds
}

function splitTimeParts(seconds: number): {
  hours: string
  minutes: string
  secs: string
  millis: string
} {
  const totalMillis = Math.round(clampNonNegative(seconds) * 1000)
  const hours = Math.floor(totalMillis / 3_600_000)
  const minutes = Math.floor((totalMillis % 3_600_000) / 60_000)
  const secs = Math.floor((totalMillis % 60_000) / 1000)
  const millis = totalMillis % 1000

  return {
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
    millis: String(millis).padStart(3, '0'),
  }
}

/** Strict SRT timestamp format: HH:MM:SS,mmm */
export function formatSrtTimestamp(seconds: number): string {
  const { hours, minutes, secs, millis } = splitTimeParts(seconds)
  return `${hours}:${minutes}:${secs},${millis}`
}

/** Strict WebVTT timestamp format: HH:MM:SS.mmm */
export function formatVttTimestamp(seconds: number): string {
  const { hours, minutes, secs, millis } = splitTimeParts(seconds)
  return `${hours}:${minutes}:${secs}.${millis}`
}

/** Human-friendly timestamp for UI display: MM:SS or HH:MM:SS */
export function formatDisplayTimestamp(seconds: number): string {
  const totalSeconds = Math.floor(clampNonNegative(seconds))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const secs = totalSeconds % 60

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function normalizeWordToken(word: string): string {
  return word.toLowerCase().replace(/^[^a-z0-9\p{L}\p{N}]+|[^a-z0-9\p{L}\p{N}]+$/gu, '')
}

/**
 * Remove duplicated words/phrases at the seam of two overlapping transcription
 * windows by finding the longest matching suffix-prefix word sequence.
 */
function stripOverlapPrefix(previousText: string, nextText: string): string {
  const prevWords = previousText.trim().split(/\s+/).filter(Boolean)
  const nextWords = nextText.trim().split(/\s+/).filter(Boolean)
  if (prevWords.length === 0 || nextWords.length === 0) return nextText.trim()

  const maxCheck = Math.min(prevWords.length, nextWords.length, 18)
  let bestMatchLen = 0

  for (let k = maxCheck; k >= 1; k -= 1) {
    let allMatch = true
    for (let i = 0; i < k; i += 1) {
      const a = normalizeWordToken(prevWords[prevWords.length - k + i])
      const b = normalizeWordToken(nextWords[i])
      if (!a || !b || a !== b) {
        allMatch = false
        break
      }
    }
    if (allMatch) {
      bestMatchLen = k
      break
    }
  }

  return nextWords.slice(bestMatchLen).join(' ').trim()
}

/**
 * Merge timestamped segments across overlapping chunks, removing duplicate
 * overlap text and keeping timestamps strictly monotonic.
 */
export function dedupeOverlapSegments(
  rawSegments: TranscriptSegment[],
): TranscriptSegment[] {
  const cleaned: TranscriptSegment[] = []

  for (const raw of rawSegments) {
    const trimmed = raw.text.trim()
    if (!trimmed) continue

    const start = clampNonNegative(raw.start)
    const end = Math.max(start + 0.1, clampNonNegative(raw.end))

    if (cleaned.length === 0) {
      cleaned.push({
        id: `seg-${cleaned.length + 1}`,
        start,
        end,
        text: trimmed,
      })
      continue
    }

    const prev = cleaned[cleaned.length - 1]
    const overlapsInTime = start < prev.end + 0.75

    if (overlapsInTime) {
      const prevNorm = prev.text.toLowerCase().replace(/\s+/g, ' ').trim()
      const currNorm = trimmed.toLowerCase().replace(/\s+/g, ' ').trim()

      // Skip exact or near-exact contained repeats from stride overlap
      if (currNorm === prevNorm || prevNorm.includes(currNorm)) {
        if (end > prev.end) {
          prev.end = end
        }
        continue
      }

      const deduped = stripOverlapPrefix(prev.text, trimmed)
      if (!deduped) {
        if (end > prev.end) {
          prev.end = end
        }
        continue
      }

      const safeStart = Math.max(prev.end, start)
      const safeEnd = Math.max(safeStart + 0.1, end)
      cleaned.push({
        id: `seg-${cleaned.length + 1}`,
        start: safeStart,
        end: safeEnd,
        text: deduped,
      })
    } else {
      const safeStart = Math.max(prev.end, start)
      const safeEnd = Math.max(safeStart + 0.1, end)
      cleaned.push({
        id: `seg-${cleaned.length + 1}`,
        start: safeStart,
        end: safeEnd,
        text: trimmed,
      })
    }
  }

  return cleaned
}

function normalizeCuesForExport(segments: TranscriptSegment[]): TranscriptSegment[] {
  const result: TranscriptSegment[] = []
  let prevEnd = 0

  for (const seg of segments) {
    const text = seg.text.trim()
    if (!text) continue
    const start = Math.max(prevEnd, clampNonNegative(seg.start))
    const end = Math.max(start + 0.25, clampNonNegative(seg.end))
    result.push({
      id: seg.id,
      start,
      end,
      text,
    })
    prevEnd = end
  }

  return result
}

/** Export cues to valid SubRip (.srt) format. */
export function exportSegmentsToSrt(segments: TranscriptSegment[]): string {
  const cues = normalizeCuesForExport(segments)
  return cues
    .map(
      (cue, index) =>
        `${index + 1}\n${formatSrtTimestamp(cue.start)} --> ${formatSrtTimestamp(cue.end)}\n${cue.text}`,
    )
    .join('\n\n')
    .concat(cues.length > 0 ? '\n' : '')
}

/** Export cues to valid WebVTT (.vtt) format. */
export function exportSegmentsToVtt(segments: TranscriptSegment[]): string {
  const cues = normalizeCuesForExport(segments)
  const body = cues
    .map(
      (cue) =>
        `${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(cue.end)}\n${cue.text}`,
    )
    .join('\n\n')
  return cues.length > 0 ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n'
}

/** Export transcript segments to readable plain text or timestamped text. */
export function exportTranscriptToTxt(
  segments: TranscriptSegment[],
  includeTimestamps = false,
): string {
  const cues = normalizeCuesForExport(segments)
  if (!includeTimestamps) {
    return cues
      .map((cue) => cue.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  }
  return cues
    .map(
      (cue) =>
        `[${formatDisplayTimestamp(cue.start)} - ${formatDisplayTimestamp(cue.end)}] ${cue.text}`,
    )
    .join('\n')
}
