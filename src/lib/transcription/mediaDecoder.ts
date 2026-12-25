export const WHISPER_SAMPLE_RATE = 16000

export type MediaDecodeErrorKind =
  | 'empty-file'
  | 'unsupported-format'
  | 'no-audio-track'
  | 'corrupted-or-codec'
  | 'memory'
  | 'unknown'

export class MediaDecodeError extends Error {
  kind: MediaDecodeErrorKind

  constructor(kind: MediaDecodeErrorKind, message: string) {
    super(message)
    this.name = 'MediaDecodeError'
    this.kind = kind
  }
}

export interface DecodedMediaAudio {
  audioData: Float32Array
  sampleRate: number
  durationSeconds: number
  channels: number
  originalSampleRate: number
}

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aac']
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v']

function hasExtension(fileName: string, extensions: string[]): boolean {
  const lower = fileName.toLowerCase()
  return extensions.some((ext) => lower.endsWith(ext))
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const win = window as Window & { webkitAudioContext?: typeof AudioContext }
  return window.AudioContext ?? win.webkitAudioContext ?? null
}

function mixDownToMono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length
  const channels = buffer.numberOfChannels
  if (channels === 1) {
    return new Float32Array(buffer.getChannelData(0))
  }

  const mono = new Float32Array(length)
  for (let ch = 0; ch < channels; ch += 1) {
    const channelData = buffer.getChannelData(ch)
    for (let i = 0; i < length; i += 1) {
      mono[i] += channelData[i]
    }
  }
  const scale = 1 / channels
  for (let i = 0; i < length; i += 1) {
    mono[i] *= scale
  }
  return mono
}

async function resampleTo16kHzMono(buffer: AudioBuffer): Promise<Float32Array> {
  if (buffer.sampleRate === WHISPER_SAMPLE_RATE) {
    return mixDownToMono(buffer)
  }

  const targetLength = Math.max(
    1,
    Math.ceil(buffer.duration * WHISPER_SAMPLE_RATE),
  )

  if (typeof OfflineAudioContext !== 'undefined') {
    const offline = new OfflineAudioContext(
      1,
      targetLength,
      WHISPER_SAMPLE_RATE,
    )
    const source = offline.createBufferSource()
    source.buffer = buffer
    source.connect(offline.destination)
    source.start(0)
    const rendered = await offline.startRendering()
    return new Float32Array(rendered.getChannelData(0))
  }

  // Simple linear interpolation fallback when OfflineAudioContext is unavailable
  const mono = mixDownToMono(buffer)
  const ratio = buffer.sampleRate / WHISPER_SAMPLE_RATE
  const out = new Float32Array(targetLength)
  for (let i = 0; i < targetLength; i += 1) {
    const srcPos = i * ratio
    const left = Math.floor(srcPos)
    const right = Math.min(mono.length - 1, left + 1)
    const frac = srcPos - left
    out[i] = mono[left] * (1 - frac) + mono[right] * frac
  }
  return out
}

/**
 * Decode a local audio or video file strictly inside the browser using the Web
 * Audio API and resample it to 16 kHz mono Float32Array PCM for Whisper.
 */
export async function decodeMediaFileTo16kHzMono(
  file: File,
  expect: 'audio' | 'video',
): Promise<DecodedMediaAudio> {
  if (file.size === 0) {
    throw new MediaDecodeError(
      'empty-file',
      'This file is empty. Please choose a valid media file.',
    )
  }

  const isVideoFile =
    file.type.startsWith('video/') || hasExtension(file.name, VIDEO_EXTENSIONS)
  const isAudioFile =
    file.type.startsWith('audio/') || hasExtension(file.name, AUDIO_EXTENSIONS)

  if (expect === 'video' && !isVideoFile && !isAudioFile) {
    throw new MediaDecodeError(
      'unsupported-format',
      'Please choose a video file (such as MP4 or WebM). Your browser decodes supported audio tracks locally.',
    )
  }

  if (expect === 'audio' && !isAudioFile) {
    throw new MediaDecodeError(
      'unsupported-format',
      'Please choose an audio file (such as MP3, WAV, or M4A) that your browser can decode.',
    )
  }

  const AudioCtx = getAudioContextConstructor()
  if (!AudioCtx) {
    throw new MediaDecodeError(
      'unsupported-format',
      'This browser does not support Web Audio decoding required for local transcription.',
    )
  }

  let arrayBuffer: ArrayBuffer
  try {
    arrayBuffer = await file.arrayBuffer()
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : ''
    if (msg.includes('memory') || msg.includes('alloc')) {
      throw new MediaDecodeError(
        'memory',
        'This file is too large for browser memory. Try a shorter clip or a smaller file.',
      )
    }
    throw new MediaDecodeError(
      'unknown',
      'Could not read the selected file locally. Please try again.',
    )
  }

  const audioCtx = new AudioCtx()

  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0))

    if (decoded.length === 0 || decoded.duration <= 0) {
      throw new MediaDecodeError(
        expect === 'video' ? 'no-audio-track' : 'empty-file',
        expect === 'video'
          ? 'This video does not appear to contain a decodable audio track.'
          : 'This audio file contains no playable audio data.',
      )
    }

    const audioData = await resampleTo16kHzMono(decoded)

    return {
      audioData,
      sampleRate: WHISPER_SAMPLE_RATE,
      durationSeconds: decoded.duration,
      channels: decoded.numberOfChannels,
      originalSampleRate: decoded.sampleRate,
    }
  } catch (error) {
    if (error instanceof MediaDecodeError) {
      throw error
    }

    const name = error instanceof Error ? error.name : ''
    const message = error instanceof Error ? error.message.toLowerCase() : ''

    if (
      message.includes('out of memory') ||
      message.includes('alloc') ||
      name === 'RangeError'
    ) {
      throw new MediaDecodeError(
        'memory',
        'Not enough browser memory to decode this file. Try a shorter recording or lower-bitrate copy.',
      )
    }

    if (expect === 'video') {
      throw new MediaDecodeError(
        'corrupted-or-codec',
        'Could not extract audio from this video. It may have no audio track, a corrupted container, or a codec your browser cannot decode (H.264/AAC MP4 and VP8/VP9/Opus WebM generally work best).',
      )
    }

    throw new MediaDecodeError(
      'corrupted-or-codec',
      'Could not decode this audio file. It may be corrupted or use a codec not supported by this browser (MP3, WAV, and browser-supported M4A work best).',
    )
  } finally {
    await audioCtx.close().catch(() => {})
  }
}
