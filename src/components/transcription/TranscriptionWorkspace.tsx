import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UtilityConfig } from '../../types/utility'
import { BurstRays } from '../BurstRays'
import { UtilityHeroArt } from '../UtilityHeroArt'
import {
  MediaDecodeError,
  decodeMediaFileTo16kHzMono,
  type DecodedMediaAudio,
} from '../../lib/transcription/mediaDecoder'
import {
  exportSegmentsToSrt,
  exportSegmentsToVtt,
  exportTranscriptToTxt,
  formatDisplayTimestamp,
} from '../../lib/transcription/subtitles'
import {
  formatTranscriptionError,
  runTranscription,
} from '../../lib/transcription/transcriptionClient'
import {
  WHISPER_LANGUAGES,
  WHISPER_MODELS,
  type ModelLoadProgress,
  type TranscriptSegment,
  type TranscriptionDevice,
  type TranscriptionProgress,
  type WhisperModelId,
} from '../../lib/transcription/types'
import { formatBytes, formatDuration } from '../../lib/wavEncoder'

export type TranscriptionToolMode =
  | 'video-to-text'
  | 'audio-to-text'
  | 'audio-to-subtitles'

interface TranscriptionWorkspaceProps {
  utility: UtilityConfig
  mode: TranscriptionToolMode
  onNavigate: (to: string) => void
}

function getBaseFilename(fileName: string | undefined): string {
  if (!fileName) return 'transcript'
  return (
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w.-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'transcript'
  )
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function roundTime(seconds: number): number {
  return Math.max(0, Math.round(seconds * 100) / 100)
}

export function TranscriptionWorkspace({
  utility,
  mode,
  onNavigate,
}: TranscriptionWorkspaceProps) {
  const isVideoMode = mode === 'video-to-text'
  const isSubtitleMode = mode === 'audio-to-subtitles'

  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const decodedAudioRef = useRef<DecodedMediaAudio | null>(null)

  const [isDragging, setIsDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isDecoding, setIsDecoding] = useState(false)
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null)
  const [decodeError, setDecodeError] = useState<string | null>(null)

  // Minimal beginner-friendly options
  const [modelId, setModelId] = useState<WhisperModelId>(
    'onnx-community/whisper-base',
  )
  const [language, setLanguage] = useState('auto')
  const cacheAvailable = useMemo(
    () => typeof window !== 'undefined' && 'caches' in window,
    [],
  )

  // Transcription lifecycle state
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [loadProgress, setLoadProgress] = useState<ModelLoadProgress | null>(null)
  const [transcribeProgress, setTranscribeProgress] =
    useState<TranscriptionProgress | null>(null)
  const [activeDevice, setActiveDevice] = useState<TranscriptionDevice | null>(null)
  const [transcribeError, setTranscribeError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)

  // Results state (session-only; resets on refresh)
  const [segments, setSegments] = useState<TranscriptSegment[]>([])
  const [originalSegments, setOriginalSegments] = useState<TranscriptSegment[]>([])
  const [textViewMode, setTextViewMode] = useState<'readable' | 'timestamped'>(
    'readable',
  )
  const [copied, setCopied] = useState(false)
  const [hasRun, setHasRun] = useState(false)

  const cancelActiveJob = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
  }, [])

  // Release active processing and temporary references on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      abortRef.current = null
      decodedAudioRef.current = null
    }
  }, [])

  const handleFileSelected = useCallback(
    async (file: File | null) => {
      cancelActiveJob()
      decodedAudioRef.current = null
      setDecodeError(null)
      setTranscribeError(null)
      setStatusNotice(null)
      setLoadProgress(null)
      setTranscribeProgress(null)
      setActiveDevice(null)
      setSegments([])
      setOriginalSegments([])
      setDurationSeconds(null)
      setHasRun(false)
      setCopied(false)

      if (!file) {
        setSelectedFile(null)
        setIsDecoding(false)
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

      setSelectedFile(file)
      setIsDecoding(true)

      try {
        const decoded = await decodeMediaFileTo16kHzMono(
          file,
          isVideoMode ? 'video' : 'audio',
        )
        decodedAudioRef.current = decoded
        setDurationSeconds(decoded.durationSeconds)
      } catch (error) {
        if (error instanceof MediaDecodeError) {
          setDecodeError(error.message)
        } else {
          setDecodeError(
            error instanceof Error
              ? error.message
              : 'Could not decode this media file in your browser.',
          )
        }
      } finally {
        setIsDecoding(false)
      }
    },
    [cancelActiveJob, isVideoMode],
  )

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) {
      void handleFileSelected(dropped)
    }
  }

  const handleStartTranscription = async () => {
    const decoded = decodedAudioRef.current
    if (!decoded || isTranscribing) return

    cancelActiveJob()
    setTranscribeError(null)
    setStatusNotice(null)
    setSegments([])
    setOriginalSegments([])
    setHasRun(false)
    setCopied(false)
    setIsTranscribing(true)
    setTranscribeProgress(null)
    setLoadProgress({
      phase: 'initializing',
      message: 'Starting local Whisper worker…',
      percent: null,
    })

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const result = await runTranscription({
        audioData: decoded.audioData,
        durationSeconds: decoded.durationSeconds,
        modelId,
        language,
        signal: controller.signal,
        onLoadProgress: (progress) => setLoadProgress(progress),
        onDeviceSelected: (device) => setActiveDevice(device),
        onTranscribeProgress: (progress) => {
          setTranscribeProgress(progress)
          if (progress.partialSegments && progress.partialSegments.length > 0) {
            setSegments(progress.partialSegments)
          }
        },
      })

      if (controller.signal.aborted) return

      setSegments(result.segments)
      setOriginalSegments(result.segments.map((seg) => ({ ...seg })))
      setActiveDevice(result.device)
      setHasRun(true)

      if (result.segments.length === 0) {
        setStatusNotice(
          'No clear speech was detected in this file. Try a recording with louder speech or select the language manually.',
        )
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setStatusNotice(
          'Transcription cancelled. Your loaded file stays ready if you want to try again.',
        )
      } else {
        setTranscribeError(formatTranscriptionError(error))
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
      }
      setIsTranscribing(false)
    }
  }

  const readableTranscript = useMemo(
    () => exportTranscriptToTxt(segments, false),
    [segments],
  )
  const timestampedTranscript = useMemo(
    () => exportTranscriptToTxt(segments, true),
    [segments],
  )
  const hasOutput = segments.some((seg) => seg.text.trim().length > 0)

  const handleCopyTranscript = async () => {
    if (!hasOutput) return
    const textToCopy =
      textViewMode === 'timestamped'
        ? timestampedTranscript
        : readableTranscript
    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleDownloadTxt = () => {
    if (!hasOutput) return
    const content =
      textViewMode === 'timestamped'
        ? timestampedTranscript
        : readableTranscript
    const suffix = textViewMode === 'timestamped' ? '-timestamped' : ''
    triggerDownload(
      content,
      `${getBaseFilename(selectedFile?.name)}${suffix}.txt`,
      'text/plain;charset=utf-8',
    )
  }

  const handleDownloadSrt = () => {
    if (!hasOutput) return
    triggerDownload(
      exportSegmentsToSrt(segments),
      `${getBaseFilename(selectedFile?.name)}.srt`,
      'application/x-subrip;charset=utf-8',
    )
  }

  const handleDownloadVtt = () => {
    if (!hasOutput) return
    triggerDownload(
      exportSegmentsToVtt(segments),
      `${getBaseFilename(selectedFile?.name)}.vtt`,
      'text/vtt;charset=utf-8',
    )
  }

  // Subtitle editor helpers
  const updateSegmentText = (id: string, text: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === id ? { ...seg, text } : seg)),
    )
  }

  const updateSegmentTime = (
    id: string,
    field: 'start' | 'end',
    value: string,
  ) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed < 0) return
    setSegments((prev) =>
      prev.map((seg) => (seg.id === id ? { ...seg, [field]: roundTime(parsed) } : seg)),
    )
  }

  const removeSegment = (id: string) => {
    setSegments((prev) => prev.filter((seg) => seg.id !== id))
  }

  const addSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : 0
    const nextStart = roundTime(lastEnd)
    const nextEnd = roundTime(lastEnd + 2)
    setSegments((prev) => [
      ...prev,
      {
        id: `seg-custom-${Date.now()}`,
        start: nextStart,
        end: nextEnd,
        text: '',
      },
    ])
  }

  const resetEdits = () => {
    setSegments(originalSegments.map((seg) => ({ ...seg })))
  }

  const statusLabel = isDecoding
    ? 'Decoding media locally…'
    : isTranscribing
      ? 'Transcribing locally…'
      : hasRun
        ? hasOutput
          ? 'Ready'
          : 'No speech detected'
        : durationSeconds !== null
          ? 'Ready to transcribe'
          : decodeError
            ? 'Could not decode file'
            : 'Waiting for file'

  const acceptAttr = isVideoMode
    ? 'video/mp4,video/webm,.mp4,.webm'
    : 'audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/ogg,.mp3,.wav,.m4a,.ogg'

  const fileTypeHint = isVideoMode
    ? 'Supports browser-decodable video files such as MP4 and WebM with an audio track. Processed 100% locally.'
    : 'Supports browser-decodable audio files such as MP3, WAV, and M4A (depending on browser codec support). Processed 100% locally.'

  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a
            href="/"
            className="back-link"
            onClick={(event) => {
              event.preventDefault()
              cancelActiveJob()
              onNavigate('/')
            }}
          >
            <span aria-hidden="true">←</span>
            <span>All Tools</span>
          </a>

          <div className="eyebrow-row">
            <span className="eyebrow-text">{utility.eyebrow}</span>
            <span className="eyebrow-line" aria-hidden="true" />
          </div>

          <h1 className="workspace-hero__title">{utility.title}</h1>
          <p className="workspace-hero__desc">{utility.workspaceDescription}</p>

          <span className="status-pill">
            <span
              className="status-pill__dot status-pill__dot--ready"
              aria-hidden="true"
            />
            <span>Runs locally in your browser · No uploads</span>
          </span>
        </div>

        <div className="workspace-hero__art">
          <UtilityHeroArt slug={utility.slug} title={utility.title} />
        </div>
      </section>

      <div className="workspace-body">
        {/* Media Dropzone */}
        <div
          className={`dropzone${isDragging ? ' dropzone--dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={acceptAttr}
            className="sr-only"
            id={`file-input-${utility.slug}`}
            onChange={(event) => {
              const picked = event.target.files?.[0] ?? null
              void handleFileSelected(picked)
            }}
          />

          <div className="dropzone__icon-wrap">
            <svg
              width="74"
              height="56"
              viewBox="0 0 74 56"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M21 48 H53 C60.2 48 66 42.2 66 35 C66 28.5 61.3 23.1 55.1 22.1 C53.4 12.9 45.3 6 35.6 6 C25.1 6 16.5 14.1 15.8 24.4 C10.2 25.7 6 30.8 6 36.8 C6 43 11 48 17.2 48 H21 Z"
                stroke="#b06df4"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M36 45 V25 M36 25 L27.5 33.5 M36 25 L44.5 33.5"
                stroke="#9c4ee8"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <BurstRays
              color="#ffd000"
              style={{
                width: 30,
                height: 30,
                position: 'absolute',
                top: -8,
                right: -30,
              }}
            />
          </div>

          {selectedFile ? (
            <div className="staged-file" aria-live="polite">
              <span className="staged-file__name">{selectedFile.name}</span>
              <span className="staged-file__size">
                {formatBytes(selectedFile.size)}
              </span>
              {durationSeconds !== null && (
                <span className="ptv-stat-pill">
                  {formatDuration(durationSeconds)}
                </span>
              )}
              <span className="ptv-stat-pill">{statusLabel}</span>
              <button
                type="button"
                className="staged-file__remove"
                onClick={() => void handleFileSelected(null)}
              >
                Remove
              </button>
            </div>
          ) : (
            <>
              <p className="dropzone__title">
                {utility.dropzoneLabel ??
                  (isVideoMode ? 'Drop your video here' : 'Drop your audio file here')}
              </p>
              <div className="dropzone__or-row">
                <span>or</span>
                <button
                  type="button"
                  className="browse-pill"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Browse Files
                </button>
              </div>
            </>
          )}

          <p className="dropzone__hint" role="status" aria-live="polite">
            {isDecoding
              ? 'Decoding audio locally in your browser…'
              : fileTypeHint}
          </p>

          {selectedFile && !isDecoding && !isTranscribing && (
            <button
              type="button"
              className="browse-pill dropzone__replace"
              onClick={() => fileInputRef.current?.click()}
            >
              Choose a different file
            </button>
          )}
        </div>

        {decodeError && (
          <div className="ptv-alert ptv-alert--error" role="alert">
            <strong>Could not read this file</strong>
            <p>{decodeError}</p>
          </div>
        )}

        {/* Controls Panel */}
        <section
          className="ptv-control-panel"
          aria-label="Transcription settings"
        >
          <div className="ptv-fields">
            <label className="ptv-field">
              <span className="ptv-field__label">Language</span>
              <select
                className="ptv-select"
                value={language}
                disabled={isTranscribing}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {WHISPER_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="ptv-field">
              <span className="ptv-field__label">Whisper Model</span>
              <select
                className="ptv-select"
                value={modelId}
                disabled={isTranscribing}
                onChange={(event) =>
                  setModelId(event.target.value as WhisperModelId)
                }
              >
                {WHISPER_MODELS.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="ptv-privacy-note">
            First-time transcription downloads the selected open-source{' '}
            <strong>Whisper</strong> model inside a background worker
            {cacheAvailable ? ' and caches it locally for future runs' : ''}.
            Audio is never uploaded, and your files/transcripts reset when you
            refresh the page.
            {activeDevice && (
              <>
                {' '}
                Active engine: <strong>{activeDevice.toUpperCase()}</strong>.
              </>
            )}
          </p>

          <div className="ptv-button-row">
            <button
              type="button"
              className="btn-primary workspace-action__btn"
              disabled={durationSeconds === null || isDecoding || isTranscribing}
              onClick={() => void handleStartTranscription()}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polygon points="7 5 19 12 7 19 7 5" />
              </svg>
              <span>
                {isTranscribing
                  ? 'Transcribing…'
                  : hasRun
                    ? 'Transcribe Again'
                    : utility.actionLabel}
              </span>
            </button>

            {isTranscribing && (
              <button
                type="button"
                className="btn-outline"
                onClick={cancelActiveJob}
              >
                Cancel
              </button>
            )}
          </div>

          {/* Model Loading Progress */}
          {isTranscribing && loadProgress && (
            <div className="ptv-progress-group" role="status" aria-live="polite">
              <div className="ptv-progress-meta">
                <span>{loadProgress.message}</span>
                {loadProgress.percent !== null && (
                  <span>{loadProgress.percent}%</span>
                )}
              </div>
              <div className="ptv-progress">
                <div
                  className={`ptv-progress__bar${
                    loadProgress.percent === null
                      ? ' ptv-progress__bar--indeterminate'
                      : ''
                  }`}
                  style={{
                    width:
                      loadProgress.percent !== null
                        ? `${loadProgress.percent}%`
                        : '35%',
                  }}
                />
              </div>
            </div>
          )}

          {/* Transcription Chunk Progress */}
          {isTranscribing && transcribeProgress && (
            <div className="ptv-progress-group" role="status" aria-live="polite">
              <div className="ptv-progress-meta">
                <span>
                  Transcribing chunk {transcribeProgress.chunkIndex} of{' '}
                  {transcribeProgress.totalChunks}…
                </span>
                <span>{transcribeProgress.percent}%</span>
              </div>
              <div className="ptv-progress">
                <div
                  className="ptv-progress__bar ptv-progress__bar--aqua"
                  style={{ width: `${transcribeProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {statusNotice && (
            <div className="ptv-alert ptv-alert--warn" role="status">
              {statusNotice}
            </div>
          )}

          {transcribeError && (
            <div className="ptv-alert ptv-alert--error" role="alert">
              <strong>Transcription error</strong>
              <p>{transcribeError}</p>
            </div>
          )}
        </section>

        {/* Results Panel */}
        <section className="results-panel" aria-labelledby="tx-results-title">
          <div className="results-panel__header">
            <div className="ptv-results-heading">
              <h2 id="tx-results-title" className="results-panel__title">
                {utility.resultsTitle}
              </h2>
              {segments.length > 0 && (
                <span className="ptv-stat-pill">
                  {segments.length}{' '}
                  {segments.length === 1 ? 'segment' : 'segments'}
                </span>
              )}
              {!isSubtitleMode && hasOutput && (
                <div
                  className="tx-view-toggle"
                  role="tablist"
                  aria-label="Transcript view"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={textViewMode === 'readable'}
                    className={`tx-view-btn${textViewMode === 'readable' ? ' tx-view-btn--active' : ''}`}
                    onClick={() => setTextViewMode('readable')}
                  >
                    Readable
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={textViewMode === 'timestamped'}
                    className={`tx-view-btn${textViewMode === 'timestamped' ? ' tx-view-btn--active' : ''}`}
                    onClick={() => setTextViewMode('timestamped')}
                  >
                    Timestamps
                  </button>
                </div>
              )}
            </div>

            <div className="results-panel__controls">
              {isSubtitleMode ? (
                <>
                  <button
                    type="button"
                    className="icon-action-btn"
                    onClick={handleDownloadSrt}
                    disabled={!hasOutput}
                    title={
                      hasOutput
                        ? 'Download SubRip (.srt) subtitles'
                        : 'Generate subtitles first'
                    }
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 4v11" />
                      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                      <path d="M5 19h14" />
                    </svg>
                    <span>Download SRT</span>
                  </button>

                  <span className="results-divider" aria-hidden="true" />

                  <button
                    type="button"
                    className="icon-action-btn"
                    onClick={handleDownloadVtt}
                    disabled={!hasOutput}
                    title={
                      hasOutput
                        ? 'Download WebVTT (.vtt) subtitles'
                        : 'Generate subtitles first'
                    }
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 4v11" />
                      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                      <path d="M5 19h14" />
                    </svg>
                    <span>Download VTT</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="icon-action-btn"
                    onClick={() => void handleCopyTranscript()}
                    disabled={!hasOutput}
                    title={
                      hasOutput
                        ? 'Copy transcript to clipboard'
                        : 'Transcribe a file first'
                    }
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="9" y="9" width="11" height="11" rx="2.5" />
                      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
                    </svg>
                    <span>{copied ? 'Copied' : 'Copy Transcript'}</span>
                  </button>

                  <span className="results-divider" aria-hidden="true" />

                  <button
                    type="button"
                    className="icon-action-btn"
                    onClick={handleDownloadTxt}
                    disabled={!hasOutput}
                    title={
                      hasOutput
                        ? 'Download transcript as TXT'
                        : 'Transcribe a file first'
                    }
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 4v11" />
                      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                      <path d="M5 19h14" />
                    </svg>
                    <span>Download TXT</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="results-panel__body results-panel__body--scroll">
            {segments.length === 0 ? (
              <p className="results-panel__placeholder">
                {utility.resultsPlaceholder}
              </p>
            ) : isSubtitleMode ? (
              <div className="subtitle-editor">
                <div className="subtitle-editor__toolbar">
                  <button
                    type="button"
                    className="browse-pill"
                    onClick={addSegment}
                  >
                    + Add cue
                  </button>
                  {originalSegments.length > 0 && (
                    <button
                      type="button"
                      className="staged-file__remove"
                      onClick={resetEdits}
                    >
                      Reset edits
                    </button>
                  )}
                </div>

                {segments.map((seg, index) => (
                  <div key={seg.id} className="subtitle-cue">
                    <div className="subtitle-cue__meta">
                      <span className="subtitle-cue__index">#{index + 1}</span>
                      <label className="subtitle-time-field">
                        <span>Start (s)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={roundTime(seg.start)}
                          onChange={(event) =>
                            updateSegmentTime(seg.id, 'start', event.target.value)
                          }
                        />
                      </label>
                      <label className="subtitle-time-field">
                        <span>End (s)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={roundTime(seg.end)}
                          onChange={(event) =>
                            updateSegmentTime(seg.id, 'end', event.target.value)
                          }
                        />
                      </label>
                      <span className="subtitle-cue__preview-time">
                        {formatDisplayTimestamp(seg.start)} →{' '}
                        {formatDisplayTimestamp(seg.end)}
                      </span>
                      <button
                        type="button"
                        className="staged-file__remove subtitle-cue__delete"
                        onClick={() => removeSegment(seg.id)}
                        aria-label={`Remove cue ${index + 1}`}
                      >
                        Remove
                      </button>
                    </div>
                    <textarea
                      className="subtitle-cue__text"
                      rows={2}
                      value={seg.text}
                      aria-label={`Subtitle cue ${index + 1} text`}
                      onChange={(event) =>
                        updateSegmentText(seg.id, event.target.value)
                      }
                    />
                  </div>
                ))}
              </div>
            ) : textViewMode === 'timestamped' ? (
              <ul className="tx-segment-list">
                {segments.map((seg) => (
                  <li key={seg.id} className="tx-segment-item">
                    <span className="tx-segment-time">
                      {formatDisplayTimestamp(seg.start)} –{' '}
                      {formatDisplayTimestamp(seg.end)}
                    </span>
                    <span className="tx-segment-text">{seg.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="results-panel__content">{readableTranscript}</p>
            )}
          </div>
        </section>

        <p className="ptv-footnote">
          <strong>Good to know:</strong> Decoding and Whisper transcription run
          entirely inside your browser using native Web Audio decoding (no
          FFmpeg server). Codec support varies by browser — very large files or
          long recordings may use significant memory; switching to{' '}
          <strong>Whisper Tiny</strong> helps on lower-memory devices.
        </p>
      </div>
    </div>
  )
}
