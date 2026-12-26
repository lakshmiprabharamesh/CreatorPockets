import {
  MediaDecodeError,
  decodeMediaFileTo16kHzMono,
  type DecodedMediaAudio,
} from '../transcription/mediaDecoder.ts'

export const MAX_AUDIO_FILE_BYTES = 25 * 1024 * 1024
export const MAX_AUDIO_DURATION_SECONDS = 10 * 60
export const AUDIO_ACCEPT_ATTRIBUTE =
  'audio/*,.mp3,.wav,.m4a,.ogg,.oga,.aac,.flac,.webm'
export const AUDIO_FORMAT_HINT =
  'MP3, WAV, M4A, OGG, AAC, FLAC or WebM audio, depending on browser support. Up to 25 MB and 10 minutes.'

const AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.oga',
  '.aac',
  '.flac',
  '.webm',
]

export type AudioInputErrorKind = 'empty' | 'size' | 'format' | 'duration' | 'decode'

export class AudioInputError extends Error {
  kind: AudioInputErrorKind

  constructor(kind: AudioInputErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'AudioInputError'
    this.kind = kind
  }
}

export interface AudioFileMetadata {
  name: string
  size: number
  type: string
}

function hasAudioExtension(name: string): boolean {
  const lower = name.toLowerCase()
  return AUDIO_EXTENSIONS.some((extension) => lower.endsWith(extension))
}

export function validateAudioFileMetadata(file: AudioFileMetadata): void {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new AudioInputError(
      'empty',
      'This audio file is empty. Choose a recording or audio file with sound in it.',
    )
  }
  if (file.size > MAX_AUDIO_FILE_BYTES) {
    throw new AudioInputError(
      'size',
      `This audio file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Choose a file up to 25 MB.`,
    )
  }
  const looksAudio = file.type.startsWith('audio/') ||
    (hasAudioExtension(file.name) && !file.type.startsWith('video/'))
  if (!looksAudio) {
    throw new AudioInputError(
      'format',
      'Please choose an audio file such as MP3, WAV, M4A, OGG, AAC, FLAC, or WebM.',
    )
  }
}

export function formatAudioInputError(error: unknown): string {
  if (error instanceof AudioInputError) return error.message
  if (error instanceof MediaDecodeError) return error.message
  if (error instanceof Error) return error.message
  return 'Could not read this audio file. Please try another file.'
}

export async function decodeAndValidateAudio(file: File, recorded = false): Promise<DecodedMediaAudio> {
  validateAudioFileMetadata(file)
  let decoded: DecodedMediaAudio
  try {
    // Some browsers omit an audio MIME type for .oga and .webm files.
    const extension = file.name.split('.').pop()?.toLowerCase()
    const audio = !file.type.startsWith('audio/') && (extension === 'oga' || extension === 'webm')
      ? new File([file], file.name, { type: extension === 'oga' ? 'audio/ogg' : 'audio/webm' })
      : file
    decoded = await decodeMediaFileTo16kHzMono(audio, 'audio')
  } catch (error) {
    if (error instanceof MediaDecodeError) {
      throw new AudioInputError('decode', error.message, { cause: error })
    }
    throw new AudioInputError(
      'decode',
      error instanceof Error ? error.message : 'Could not decode this audio in your browser.',
      { cause: error },
    )
  }
  if (!Number.isFinite(decoded.durationSeconds) || decoded.durationSeconds <= 0) {
    throw new AudioInputError(
      'empty',
      'No playable audio was found in this file. Record or choose a file with clear speech.',
    )
  }
  // The final recorder chunk can include encoder padding or a delayed timer tick.
  if (recorded && decoded.durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
    decoded.durationSeconds = MAX_AUDIO_DURATION_SECONDS
    decoded.audioData = decoded.audioData.slice(0, decoded.sampleRate * MAX_AUDIO_DURATION_SECONDS)
  }
  if (decoded.durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
    throw new AudioInputError(
      'duration',
      `This audio is ${Math.round(decoded.durationSeconds)} seconds long. Please use clips up to 10 minutes (600 seconds).`,
    )
  }
  if (!decoded.audioData.some(sample => Math.abs(sample) > 0.0001)) {
    throw new AudioInputError('empty', 'This clip appears silent. Check your microphone or choose audio with clear speech.')
  }
  return decoded
}
