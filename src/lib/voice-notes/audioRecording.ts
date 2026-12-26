import { MAX_AUDIO_DURATION_SECONDS } from './audioInput.ts'

export interface RecordedAudio {
  file: File
  durationSeconds: number
  mimeType: string
}

export interface MicrophoneRecording {
  readonly mimeType: string
  readonly maxSeconds: number
  readonly result: Promise<RecordedAudio>
  getElapsedSeconds: () => number
  stop: () => Promise<RecordedAudio>
  cancel: () => void
}

export interface StartMicrophoneRecordingOptions {
  maxSeconds?: number
  onElapsed?: (elapsedSeconds: number) => void
}

const RECORDING_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export function isMicrophoneRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder !== 'undefined'
  )
}

export function pickRecordingMimeType(): string {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') return ''
  for (const candidate of RECORDING_MIME_CANDIDATES) {
    if (window.MediaRecorder.isTypeSupported(candidate)) return candidate
  }
  return ''
}

export function extensionForRecordingMimeType(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase()
  if (base === 'audio/mp4') return 'm4a'
  if (base === 'audio/ogg') return 'ogg'
  if (base === 'audio/wav' || base === 'audio/x-wav') return 'wav'
  if (base === 'audio/mpeg') return 'mp3'
  return 'webm'
}

export function formatMicrophoneError(error: unknown): string {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow microphone access in your browser settings, or upload an audio file instead.'
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No microphone was found. Connect a microphone or upload an audio file instead.'
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Your microphone is busy or cannot be started. Close other apps using it, or upload an audio file instead.'
    }
    if (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError') {
      return 'This microphone does not support the requested audio settings. Try another microphone or upload an audio file.'
    }
    if (error.name === 'SecurityError') {
      return 'Microphone access is blocked in this browser context. Use HTTPS or localhost, or upload an audio file instead.'
    }
    if (error.name === 'AbortError') {
      return 'Recording was cancelled.'
    }
  }
  if (error instanceof Error) {
    const lower = error.message.toLowerCase()
    if (lower.includes('permission') || lower.includes('not allowed')) {
      return 'Microphone permission was denied. Allow microphone access in your browser settings, or upload an audio file instead.'
    }
    if (lower.includes('not found') || lower.includes('requested device')) {
      return 'No microphone was found. Connect a microphone or upload an audio file instead.'
    }
    return error.message
  }
  return 'Could not start microphone recording in this browser. Upload an audio file instead.'
}

function getRecorderConstructor(): typeof MediaRecorder {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    throw new Error(
      'Audio recording is not supported in this browser. Upload an audio file instead.',
    )
  }
  return window.MediaRecorder
}

export async function startMicrophoneRecording(
  options: StartMicrophoneRecordingOptions = {},
): Promise<MicrophoneRecording> {
  if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
    throw new Error(
      'Audio recording is not supported in this browser. Upload an audio file instead.',
    )
  }
  const Recorder = getRecorderConstructor()
  const maxSeconds = Math.max(
    1,
    Math.min(MAX_AUDIO_DURATION_SECONDS, options.maxSeconds ?? MAX_AUDIO_DURATION_SECONDS),
  )

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  } catch (error) {
    throw new Error(formatMicrophoneError(error), { cause: error })
  }

  let mimeType = ''
  let recorder: MediaRecorder
  try {
    mimeType = pickRecordingMimeType()
    recorder = mimeType ? new Recorder(stream, { mimeType }) : new Recorder(stream)
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop())
    throw new Error(formatMicrophoneError(error), { cause: error })
  }

  const chunks: Blob[] = []
  const startedAt = Date.now()
  let endedAt = startedAt
  let stopped = false
  let cancelled = false
  let timer: ReturnType<typeof setInterval> | null = null
  let settleResolve: (value: RecordedAudio) => void = () => {}
  let settleReject: (reason: unknown) => void = () => {}

  const result = new Promise<RecordedAudio>((resolve, reject) => {
    settleResolve = resolve
    settleReject = reject
  })

  const getElapsedSeconds = (): number => {
    const elapsed = ((stopped ? endedAt : Date.now()) - startedAt) / 1000
    return Math.max(0, Math.min(maxSeconds, elapsed))
  }

  const releaseStream = (): void => {
    for (const track of stream.getTracks()) track.stop()
  }

  const cleanup = (): void => {
    stopped = true
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    releaseStream()
    recorder.ondataavailable = null
    recorder.onstop = null
    recorder.onerror = null
  }

  const rejectRecording = (error: unknown): void => {
    cleanup()
    settleReject(error)
  }

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) chunks.push(event.data)
  }

  recorder.onerror = (event: Event) => {
    const maybeError = (event as Event & { error?: DOMException }).error
    rejectRecording(
      new Error(formatMicrophoneError(maybeError ?? new Error('Recording failed.'))),
    )
  }

  recorder.onstop = () => {
    if (!stopped) endedAt = Date.now()
    stopped = true
    const elapsed = Math.max(0.1, getElapsedSeconds())
    const finalMime =
      recorder.mimeType || mimeType || chunks[0]?.type || 'audio/webm'
    cleanup()

    if (chunks.length === 0) {
      settleReject(new Error('No audio was recorded. Try recording again.'))
      return
    }

    const extension = extensionForRecordingMimeType(finalMime)
    const blob = new Blob(chunks, { type: finalMime })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const file = new File([blob], `voice-memo-${stamp}.${extension}`, {
      type: finalMime.split(';')[0] || 'audio/webm',
      lastModified: Date.now(),
    })
    settleResolve({ file, durationSeconds: elapsed, mimeType: finalMime })
  }

  const stop = (): Promise<RecordedAudio> => {
    if (!stopped) {
      stopped = true
      endedAt = Date.now()
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop()
          releaseStream()
        } catch (error) {
          rejectRecording(error)
        }
      } else {
        recorder.onstop?.(new Event('stop'))
      }
    }
    return result
  }

  const cancel = (): void => {
    if (cancelled) return
    cancelled = true
    // Don't wait for a queued stop event on navigation or discard.
    rejectRecording(new DOMException('Recording cancelled.', 'AbortError'))
  }

  const tick = (): void => {
    if (cancelled) return
    const elapsed = Math.min(maxSeconds, (Date.now() - startedAt) / 1000)
    options.onElapsed?.(elapsed)
    if (elapsed >= maxSeconds) {
      void stop()
    }
  }

  try {
    recorder.start(250)
  } catch (error) {
    cleanup()
    throw new Error(formatMicrophoneError(error), { cause: error })
  }

  timer = setInterval(tick, 200)

  return {
    mimeType: recorder.mimeType || mimeType || 'audio/webm',
    maxSeconds,
    result,
    getElapsedSeconds,
    stop,
    cancel,
  }
}
