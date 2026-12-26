import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import type { UtilityConfig } from '../../types/utility'
import { BurstRays } from '../BurstRays'
import { UtilityHeroArt } from '../UtilityHeroArt'
import {
  AUDIO_ACCEPT_ATTRIBUTE,
  AUDIO_FORMAT_HINT,
  MAX_AUDIO_DURATION_SECONDS,
  decodeAndValidateAudio,
  formatAudioInputError,
} from '../../lib/voice-notes/audioInput'
import {
  formatMicrophoneError,
  isMicrophoneRecordingSupported,
  startMicrophoneRecording,
  type MicrophoneRecording,
} from '../../lib/voice-notes/audioRecording'
import {
  formatNoteProcessingError,
  runNoteProcessing,
} from '../../lib/voice-notes/notesClient'
import {
  VOICE_NOTE_FORMATS,
  documentHasContent,
  formatDocumentAsMarkdown,
  formatDocumentAsText,
  formatNotesForDocument,
  getVoiceNoteExportBaseName,
  type EditableNoteItem,
  type VoiceNoteDocument,
  type VoiceNoteFormat,
} from '../../lib/voice-notes/noteFormatter'
import {
  MINILM_DOWNLOAD_NOTE,
  NOTE_SEMANTIC_TIMEOUT_MS,
  type NoteProcessingProgress,
} from '../../lib/voice-notes/types'
import {
  formatTranscriptionError,
  runTranscription,
  terminateTranscriptionWorker,
} from '../../lib/transcription/transcriptionClient'
import { WHISPER_LANGUAGES, WHISPER_MODELS, type WhisperModelId } from '../../lib/transcription/types'
import './voiceNotes.css'
import type {
  ModelLoadProgress,
  TranscriptionDevice,
  TranscriptionProgress,
} from '../../lib/transcription/types'
import type { DecodedMediaAudio } from '../../lib/transcription/mediaDecoder'
import { formatBytes, formatDuration } from '../../lib/wavEncoder'

interface VoiceToNotesWorkspaceProps {
  utility: UtilityConfig
  onNavigate: (to: string) => void
}

type InputSource = 'recording' | 'file'

const WHISPER_STALL_MS = 180_000

interface SelectedAudioInfo {
  name: string
  size: number
  source: InputSource
  durationSeconds: number | null
}

type CopyState =
  | 'idle'
  | 'txt-copied'
  | 'md-copied'
  | 'txt-error'
  | 'md-error'

function triggerDownload(content: string, filename: string, mimeType: string): void {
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

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

function downloadIcon() {
  return (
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
  )
}

function copyIcon() {
  return (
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
  )
}

function resetIcon() {
  return (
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
      <path d="M4 12a8 8 0 1 0 2.35-5.65" />
      <path d="M4 4v5h5" />
    </svg>
  )
}

function microphoneIcon() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="21" />
      <line x1="8.5" y1="21" x2="15.5" y2="21" />
    </svg>
  )
}

function plusIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function VoiceToNotesWorkspace({
  utility,
  onNavigate,
}: VoiceToNotesWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const audioUrlRef = useRef<string | null>(null)
  const decodedAudioRef = useRef<DecodedMediaAudio | null>(null)
  const transcribeAbortRef = useRef<AbortController | null>(null)
  const noteAbortRef = useRef<AbortController | null>(null)
  const selectionTokenRef = useRef(0)
  const noteSequenceRef = useRef(0)
  const noteItemIdRef = useRef(0)
  const copyTimerRef = useRef<number | null>(null)
  const recordingRef = useRef<MicrophoneRecording | null>(null)
  const recordingTokenRef = useRef(0)
  const mountedRef = useRef(true)

  const microphoneSupported = useMemo(() => isMicrophoneRecordingSupported(), [])

  const [inputMode, setInputMode] = useState<InputSource>(
    utility.defaultInputMode === 'file' ? 'file' : 'recording',
  )
  const [isDragging, setIsDragging] = useState(false)
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioInfo, setAudioInfo] = useState<SelectedAudioInfo | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [isDecoding, setIsDecoding] = useState(false)
  const [audioError, setAudioError] = useState<string | null>(null)
  const [inputNotice, setInputNotice] = useState<string | null>(null)

  const [isStartingRecording, setIsStartingRecording] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingElapsed, setRecordingElapsed] = useState(0)

  const [noteType, setNoteType] = useState<VoiceNoteFormat>('general')
  const [modelId, setModelId] = useState<WhisperModelId>('onnx-community/whisper-base')
  const [language, setLanguage] = useState('auto')
  const [transcript, setTranscript] = useState('')
  const [hasTranscribed, setHasTranscribed] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [loadProgress, setLoadProgress] = useState<ModelLoadProgress | null>(null)
  const [transcribeProgress, setTranscribeProgress] =
    useState<TranscriptionProgress | null>(null)
  const [activeDevice, setActiveDevice] = useState<TranscriptionDevice | null>(null)
  const [transcribeError, setTranscribeError] = useState<string | null>(null)

  const [noteDocument, setNoteDocument] = useState<VoiceNoteDocument | null>(null)
  const [notesSourceTranscript, setNotesSourceTranscript] = useState('')
  const [isGeneratingNotes, setIsGeneratingNotes] = useState(false)
  const [noteProgress, setNoteProgress] = useState<NoteProcessingProgress | null>(null)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<CopyState>('idle')

  const clearAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    setAudioUrl(null)
  }, [])

  const clearCopyState = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    setCopyState('idle')
  }, [])

  const cancelRecording = useCallback(() => {
    recordingTokenRef.current += 1
    const handle = recordingRef.current
    recordingRef.current = null
    if (handle) {
      try {
        handle.cancel()
      } catch {
        // Releasing the microphone tracks is best effort.
      }
    }
    setIsStartingRecording(false)
    setIsRecording(false)
    setRecordingElapsed(0)
  }, [])

  const resetDerivedContent = useCallback(() => {
    setTranscript('')
    setHasTranscribed(false)
    setLoadProgress(null)
    setTranscribeProgress(null)
    setActiveDevice(null)
    setTranscribeError(null)
    setNoteDocument(null)
    setNotesSourceTranscript('')
    setNoteProgress(null)
    setNoteError(null)
    setStatusNotice(null)
    clearCopyState()
  }, [clearCopyState])

  const stopActiveJobsAndClearResults = useCallback(() => {
    noteSequenceRef.current += 1
    const transcribe = transcribeAbortRef.current
    transcribeAbortRef.current = null
    transcribe?.abort()
    const note = noteAbortRef.current
    noteAbortRef.current = null
    note?.abort()
    setIsTranscribing(false)
    setIsGeneratingNotes(false)
    resetDerivedContent()
  }, [resetDerivedContent])

  const acceptAudioFile = useCallback(
    async (file: File, source: InputSource) => {
      const token = ++selectionTokenRef.current
      stopActiveJobsAndClearResults()
      clearAudioUrl()
      decodedAudioRef.current = null
      setAudioFile(file)
      setAudioInfo({
        name: file.name,
        size: file.size,
        source,
        durationSeconds: null,
      })
      setAudioError(null)
      setInputNotice(null)
      setIsDecoding(true)

      try {
        const decoded = await decodeAndValidateAudio(file, source === 'recording')
        if (!mountedRef.current || token !== selectionTokenRef.current) return
        decodedAudioRef.current = decoded
        const url = URL.createObjectURL(file)
        audioUrlRef.current = url
        setAudioUrl(url)
        setAudioInfo({
          name: file.name,
          size: file.size,
          source,
          durationSeconds: decoded.durationSeconds,
        })
      } catch (error) {
        if (!mountedRef.current || token !== selectionTokenRef.current) return
        decodedAudioRef.current = null
        setAudioFile(null)
        setAudioInfo(null)
        setAudioUrl(null)
        setAudioError(formatAudioInputError(error))
      } finally {
        if (mountedRef.current && token === selectionTokenRef.current) {
          setIsDecoding(false)
        }
      }
    },
    [clearAudioUrl, stopActiveJobsAndClearResults],
  )

  const resetWorkspace = useCallback(() => {
    selectionTokenRef.current += 1
    cancelRecording()
    stopActiveJobsAndClearResults()
    clearAudioUrl()
    decodedAudioRef.current = null
    setAudioFile(null)
    setAudioInfo(null)
    setIsDecoding(false)
    setAudioError(null)
    setInputNotice(null)
    setNoteType('general')
    setLanguage('auto')
    setModelId('onnx-community/whisper-base')
    setInputMode(utility.defaultInputMode === 'file' ? 'file' : 'recording')
  }, [
    cancelRecording,
    clearAudioUrl,
    stopActiveJobsAndClearResults,
    utility.defaultInputMode,
  ])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      selectionTokenRef.current += 1
      noteSequenceRef.current += 1
      recordingTokenRef.current += 1
      recordingRef.current?.cancel()
      recordingRef.current = null
      decodedAudioRef.current = null
      transcribeAbortRef.current?.abort()
      transcribeAbortRef.current = null
      noteAbortRef.current?.abort()
      noteAbortRef.current = null
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current)
        audioUrlRef.current = null
      }
    }
  }, [])

  const generateNotesFromTranscript = useCallback(
    async (sourceText: string, format: VoiceNoteFormat) => {
      const trimmed = sourceText.trim()
      if (!trimmed) {
        setNoteError('Add or transcribe some text before generating notes.')
        return
      }

      noteSequenceRef.current += 1
      const sequence = noteSequenceRef.current
      const previous = noteAbortRef.current
      noteAbortRef.current = null
      previous?.abort()
      const controller = new AbortController()
      noteAbortRef.current = controller

      setIsGeneratingNotes(true)
      setNoteError(null)
      setStatusNotice(null)
      setTranscribeError(null)
      clearCopyState()
      setNoteProgress({
        phase: 'preparing',
        message: 'Preparing the local note-processing engine...',
        percent: 5,
      })

      try {
        const result = await runNoteProcessing({
          transcript: sourceText,
          noteType: format,
          timeoutMs: NOTE_SEMANTIC_TIMEOUT_MS,
          signal: controller.signal,
          onProgress: (progress) => {
            if (sequence === noteSequenceRef.current) setNoteProgress(progress)
          },
        })
        if (
          !mountedRef.current ||
          sequence !== noteSequenceRef.current ||
          controller.signal.aborted
        ) {
          return
        }
        const next = formatNotesForDocument(result)
        if (!documentHasContent(next)) {
          setNoteError('No usable sentences found. Check the transcript and regenerate notes.')
          return
        }
        setNoteDocument(next)
        setNotesSourceTranscript(sourceText)
      } catch (error) {
        if (
          !mountedRef.current ||
          sequence !== noteSequenceRef.current ||
          controller.signal.aborted ||
          isAbortError(error)
        ) {
          return
        }
        setNoteError(formatNoteProcessingError(error))
      } finally {
        if (noteAbortRef.current === controller) {
          noteAbortRef.current = null
          if (mountedRef.current) {
            setIsGeneratingNotes(false)
            setNoteProgress(null)
          }
        }
      }
    },
    [clearCopyState],
  )

  const transcribeAndOrganise = useCallback(async () => {
    const decoded = decodedAudioRef.current
    if (!decoded || isTranscribing || isGeneratingNotes) return

    setStatusNotice(null)
    setInputNotice(null)
    setTranscribeError(null)
    setNoteError(null)
    const controller = new AbortController()
    transcribeAbortRef.current = controller
    setIsTranscribing(true)
    setLoadProgress({
      phase: 'initializing',
      message: 'Starting the local Whisper worker...',
      percent: null,
    })

    let transcribedText: string | null = null
    // Bound stalls without limiting total transcription time for longer clips.
    let stallTimer: number | undefined
    const markProgress = () => {
      window.clearTimeout(stallTimer)
      stallTimer = window.setTimeout(() => {
        if (transcribeAbortRef.current !== controller) return
        controller.abort()
        setTranscribeError('Whisper made no progress for 3 minutes. Retry with Whisper Tiny or a shorter clip.')
      }, WHISPER_STALL_MS)
    }
    markProgress()
    try {
      const result = await runTranscription({
        audioData: decoded.audioData,
        durationSeconds: decoded.durationSeconds,
        modelId,
        language,
        signal: controller.signal,
        onLoadProgress: (progress) => {
          if (transcribeAbortRef.current !== controller) return
          markProgress()
          setLoadProgress(progress)
        },
        onDeviceSelected: (device) => {
          if (transcribeAbortRef.current === controller) setActiveDevice(device)
        },
        onTranscribeProgress: (progress) => {
          if (transcribeAbortRef.current === controller) {
            markProgress()
            setTranscribeProgress(progress)
          }
        },
      })

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        transcribeAbortRef.current !== controller
      ) {
        return
      }

      setHasTranscribed(true)
      setActiveDevice(result.device)
      if (result.text.trim()) {
        transcribedText = result.text
        setTranscript(result.text)
      } else {
        setInputNotice(
          'No clear speech was detected in this audio. Try recording closer to the microphone, upload a clearer clip, or type the transcript yourself and then organise notes.',
        )
      }
    } catch (error) {
      if (
        mountedRef.current &&
        transcribeAbortRef.current === controller &&
        !controller.signal.aborted &&
        !isAbortError(error)
      ) {
        setTranscribeError(formatTranscriptionError(error))
      }
    } finally {
      window.clearTimeout(stallTimer)
      if (transcribeAbortRef.current === controller) {
        // Release Whisper's WASM/GPU memory before loading MiniLM.
        terminateTranscriptionWorker()
        transcribeAbortRef.current = null
        if (mountedRef.current) {
          setIsTranscribing(false)
          setLoadProgress(null)
          setTranscribeProgress(null)
        }
      }
    }

    if (
      mountedRef.current &&
      transcribedText !== null &&
      transcribedText.trim() &&
      !controller.signal.aborted
    ) {
      await generateNotesFromTranscript(transcribedText, noteType)
    }
  }, [
    generateNotesFromTranscript,
    isGeneratingNotes,
    isTranscribing,
    noteType,
    language,
    modelId,
  ])

  const handleMainAction = () => {
    if (isDecoding || isTranscribing || isGeneratingNotes || isRecording) return
    if (transcript.trim()) {
      void generateNotesFromTranscript(transcript, noteType)
      return
    }
    if (decodedAudioRef.current) {
      void transcribeAndOrganise()
    }
  }

  const handleCancelActive = () => {
    if (noteAbortRef.current) {
      noteAbortRef.current.abort()
      setStatusNotice(
        'Note generation cancelled. Your transcript is still here if you want to try again.',
      )
    }
    if (transcribeAbortRef.current) {
      transcribeAbortRef.current.abort()
      setStatusNotice(
        'Transcription cancelled. Your selected audio is still ready if you want to try again.',
      )
    }
  }

  const handleTranscriptChange = (value: string) => {
    setTranscript(value)
    setInputNotice(null)
  }

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (file) void acceptAudioFile(file, 'file')
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void acceptAudioFile(file, 'file')
  }

  const handleStartRecording = async () => {
    if (isStartingRecording || isRecording || isTranscribing || isGeneratingNotes) {
      return
    }
    const token = ++recordingTokenRef.current
    selectionTokenRef.current += 1
    stopActiveJobsAndClearResults()
    clearAudioUrl()
    decodedAudioRef.current = null
    setAudioFile(null)
    setAudioInfo(null)
    setAudioError(null)
    setInputNotice(null)
    setIsDecoding(false)
    setIsStartingRecording(true)
    setRecordingElapsed(0)

    try {
      const handle = await startMicrophoneRecording({
        maxSeconds: MAX_AUDIO_DURATION_SECONDS,
        onElapsed: (elapsed) => {
          if (mountedRef.current && recordingTokenRef.current === token) {
            setRecordingElapsed(elapsed)
          }
        },
      })
      if (
        !mountedRef.current ||
        token !== recordingTokenRef.current
      ) {
        void handle.result.catch(() => {})
        try {
          handle.cancel()
        } catch {
          // Ignore release errors for a stale recording.
        }
        return
      }
      recordingRef.current = handle
      setIsStartingRecording(false)
      setIsRecording(true)
      setRecordingElapsed(0)

      void handle.result
        .then((recorded) => {
          if (!mountedRef.current || recordingRef.current !== handle) return
          recordingRef.current = null
          setIsRecording(false)
          setRecordingElapsed(0)
          void acceptAudioFile(recorded.file, 'recording')
        })
        .catch((error: unknown) => {
          if (!mountedRef.current || recordingRef.current !== handle) return
          recordingRef.current = null
          setIsRecording(false)
          setRecordingElapsed(0)
          if (!isAbortError(error)) {
            setAudioError(formatMicrophoneError(error))
          }
        })
    } catch (error) {
      if (mountedRef.current && token === recordingTokenRef.current) {
        setIsStartingRecording(false)
        setIsRecording(false)
        if (!isAbortError(error)) {
          setAudioError(
            error instanceof Error
              ? error.message
              : formatMicrophoneError(error),
          )
        }
      }
    }
  }

  const handleStopRecording = () => {
    const handle = recordingRef.current
    if (!handle) return
    setInputNotice('Finishing your recording locally...')
    void handle.stop().catch(() => {
      // Errors are handled through the recording result promise.
    })
  }

  const handleDiscardRecording = () => {
    cancelRecording()
    setInputNotice('Recording discarded. No audio was saved.')
  }

  const handleRemoveAudio = () => {
    selectionTokenRef.current += 1
    stopActiveJobsAndClearResults()
    clearAudioUrl()
    decodedAudioRef.current = null
    setAudioFile(null)
    setAudioInfo(null)
    setIsDecoding(false)
    setAudioError(null)
    setInputNotice(null)
  }

  const updateNoteItem = (
    sectionId: string,
    itemId: string,
    patch: Partial<EditableNoteItem>,
  ) => {
    setNoteDocument((previous) => {
      if (!previous) return previous
      return {
        ...previous,
        sections: previous.sections.map((section) =>
          section.id === sectionId
            ? {
                ...section,
                items: section.items.map((item) =>
                  item.id === itemId ? { ...item, ...patch } : item,
                ),
              }
            : section,
        ),
      }
    })
  }

  const removeNoteItem = (sectionId: string, itemId: string) => {
    setNoteDocument((previous) => {
      if (!previous) return previous
      return {
        ...previous,
        sections: previous.sections.map((section) =>
          section.id === sectionId
            ? {
                ...section,
                items: section.items.filter((item) => item.id !== itemId),
              }
            : section,
        ),
      }
    })
  }

  const addNoteItem = (sectionId: string) => {
    noteItemIdRef.current += 1
    const id = `edited-${sectionId}-${noteItemIdRef.current}`
    setNoteDocument((previous) => {
      if (!previous) return previous
      return {
        ...previous,
        sections: previous.sections.map((section) => {
          if (section.id !== sectionId) return section
          const newItem: EditableNoteItem =
            section.kind === 'actions'
              ? { id, text: '', owner: '', deadline: '' }
              : { id, text: '' }
          return { ...section, items: [...section.items, newItem] }
        }),
      }
    })
    clearCopyState()
  }

  const handleCopy = async (kind: 'txt' | 'md') => {
    if (!noteDocument || !documentHasContent(noteDocument)) return
    const content =
      kind === 'txt'
        ? formatDocumentAsText(noteDocument)
        : formatDocumentAsMarkdown(noteDocument)
    try {
      await navigator.clipboard.writeText(content)
      clearCopyState()
      setCopyState(kind === 'txt' ? 'txt-copied' : 'md-copied')
    } catch {
      clearCopyState()
      setCopyState(kind === 'txt' ? 'txt-error' : 'md-error')
    }
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopyState('idle')
    }, 2200)
  }

  const handleDownload = (kind: 'txt' | 'md') => {
    if (!noteDocument || !documentHasContent(noteDocument)) return
    const base = getVoiceNoteExportBaseName(audioFile?.name, noteDocument.format)
    if (kind === 'txt') {
      triggerDownload(
        formatDocumentAsText(noteDocument),
        `${base}.txt`,
        'text/plain;charset=utf-8',
      )
    } else {
      triggerDownload(
        formatDocumentAsMarkdown(noteDocument),
        `${base}.md`,
        'text/markdown;charset=utf-8',
      )
    }
  }

  const handleBackClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    resetWorkspace()
    onNavigate('/')
  }

  const isBusy = isTranscribing || isGeneratingNotes
  const hasDecodedAudio =
    audioInfo !== null && audioInfo.durationSeconds !== null && !isDecoding
  const hasExportableNotes = noteDocument !== null && documentHasContent(noteDocument)
  const transcriptDirty =
    noteDocument !== null &&
    notesSourceTranscript.trim().length > 0 &&
    transcript !== notesSourceTranscript
  const canSubmit =
    !isBusy &&
    !isDecoding &&
    !isRecording &&
    !isStartingRecording &&
    (hasTranscribed ? transcript.trim().length > 0 : hasDecodedAudio)

  const mainActionLabel = isDecoding
    ? 'Decoding audio locally...'
    : isTranscribing
      ? 'Transcribing locally...'
      : isGeneratingNotes
        ? 'Organising notes locally...'
        : transcript.trim() && noteDocument
          ? 'Regenerate Notes'
          : transcript.trim()
            ? utility.actionLabel
            : hasDecodedAudio && !hasTranscribed
              ? 'Transcribe & Organise Notes'
              : utility.actionLabel

  const transcriptWordCount = transcript.trim()
    ? transcript.trim().split(/\s+/).length
    : 0
  const stagedAudio = audioInfo ? (
    <div className="vn-staged">
      <div className="staged-file">
        <span className="staged-file__name">{audioInfo.name}</span>
        <span className="staged-file__size">{formatBytes(audioInfo.size)}</span>
        {audioInfo.durationSeconds !== null && (
          <span className="ptv-stat-pill">
            {formatDuration(audioInfo.durationSeconds)}
          </span>
        )}
        {audioInfo.source === 'recording' && (
          <span className="ptv-stat-pill">Microphone recording</span>
        )}
        <button
          type="button"
          className="staged-file__remove"
          onClick={handleRemoveAudio}
          disabled={isBusy}
        >
          Remove
        </button>
      </div>
      {audioUrl && (
        <audio
          className="vn-audio-preview"
          controls
          preload="metadata"
          src={audioUrl}
          aria-label={`Preview ${audioInfo.name}`}
        />
      )}
    </div>
  ) : null

  const renderDropzone = () => {
    if (inputMode === 'recording') {
      return (
        <div className="dropzone vn-dropzone">
          {stagedAudio}
          {!audioInfo && (
            <>
              <button
                type="button"
                className="record-btn vn-record-btn"
                onClick={() => void handleStartRecording()}
                disabled={
                  !microphoneSupported ||
                  isStartingRecording ||
                  isRecording ||
                  isBusy ||
                  isDecoding
                }
                aria-label="Start recording from microphone"
                title={
                  microphoneSupported
                    ? 'Start recording from your microphone'
                    : 'Microphone recording is not supported in this browser'
                }
              >
                {microphoneIcon()}
              </button>

              {isStartingRecording ? (
                <>
                  <p className="dropzone__title" role="status">
                    Waiting for microphone access...
                  </p>
                  <p className="dropzone__hint">
                    Allow microphone permission in your browser. Your recording
                    is processed locally and is never uploaded.
                  </p>
                </>
              ) : isRecording ? (
                <>
                  <p className="vn-recording-live" role="status" aria-live="polite">
                    <span className="vn-recording-dot" aria-hidden="true" />
                    Recording {formatDuration(Math.floor(recordingElapsed))} /{' '}
                    {formatDuration(MAX_AUDIO_DURATION_SECONDS)}
                  </p>
                  <p className="dropzone__hint">
                    Speak naturally. Recording stops automatically at 10 minutes.
                    Audio stays in this browser tab.
                  </p>
                </>
              ) : (
                <>
                  <p className="dropzone__title">
                    {microphoneSupported
                      ? 'Record a voice memo'
                      : 'Microphone recording is unavailable'}
                  </p>
                  <p className="dropzone__hint">
                    {microphoneSupported
                      ? 'Click the microphone to start. Record up to 10 minutes; audio is decoded and processed locally.'
                      : 'This browser or context cannot capture a microphone. Switch to Upload Audio to use an existing MP3, WAV, M4A, or OGG file.'}
                  </p>
                </>
              )}

              {isStartingRecording && (
                <button type="button" className="browse-pill dropzone__replace" onClick={handleDiscardRecording}>Cancel</button>
              )}
              {isRecording && (
                <div className="ptv-button-row vn-recording-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleStopRecording}
                  >
                    Stop & Use Recording
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={handleDiscardRecording}
                  >
                    Discard
                  </button>
                </div>
              )}

              {!microphoneSupported && (
                <button
                  type="button"
                  className="browse-pill dropzone__replace"
                  onClick={() => setInputMode('file')}
                >
                  Switch to Upload Audio
                </button>
              )}
            </>
          )}

          {audioInfo && (
            <>
              <p className="dropzone__hint vn-staged-hint">
                {isDecoding
                  ? 'Decoding your recording locally...'
                  : audioInfo.source === 'recording'
                    ? 'Recording ready. Transcribe it and organise notes below, or record again.'
                    : 'Audio ready. Transcribe it and organise notes below, or record a new memo.'}
              </p>
              {!isRecording && !isStartingRecording && (
                <button
                  type="button"
                  className="browse-pill dropzone__replace"
                  onClick={() => {
                    handleRemoveAudio()
                    void handleStartRecording()
                  }}
                  disabled={isBusy || isDecoding || !microphoneSupported}
                >
                  Record Again
                </button>
              )}
            </>
          )}
        </div>
      )
    }

    return (
      <div
        className={`dropzone vn-dropzone${isDragging ? ' dropzone--dragging' : ''}`}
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
          accept={AUDIO_ACCEPT_ATTRIBUTE}
          className="sr-only"
          id={`voice-notes-file-${utility.slug}`}
          onChange={handleFileInput}
        />

        {audioInfo ? (
          stagedAudio
        ) : (
          <>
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
            <p className="dropzone__title">
              {utility.dropzoneLabel ?? 'Drop your voice memo here'}
            </p>
            <div className="dropzone__or-row">
              <span>or</span>
              <button
                type="button"
                className="browse-pill"
                onClick={() => fileInputRef.current?.click()}
              >
                Browse Audio Files
              </button>
            </div>
          </>
        )}

        <p className="dropzone__hint" role="status" aria-live="polite">
          {isDecoding ? 'Decoding audio locally...' : AUDIO_FORMAT_HINT}
        </p>

        {audioInfo && !isBusy && (
          <button
            type="button"
            className="browse-pill dropzone__replace"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose a different audio file
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a href="/" className="back-link" onClick={handleBackClick}>
            <span aria-hidden="true">&larr;</span>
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
            <span>Runs locally in your browser - No uploads</span>
          </span>
        </div>

        <div className="workspace-hero__art">
          <UtilityHeroArt slug={utility.slug} title={utility.title} />
        </div>
      </section>

      <div className="workspace-body vn-workspace">
        <div className="mode-tabs vn-mode-tabs" role="group" aria-label="Audio source">
          <button
            type="button"
            aria-pressed={inputMode === 'recording'}
            className={`mode-tab${inputMode === 'recording' ? ' mode-tab--active' : ''}`}
            onClick={() => setInputMode('recording')}
            disabled={isRecording || isStartingRecording || isBusy}
          >
            Record voice
          </button>
          <button
            type="button"
            aria-pressed={inputMode === 'file'}
            className={`mode-tab${inputMode === 'file' ? ' mode-tab--active' : ''}`}
            onClick={() => setInputMode('file')}
            disabled={isRecording || isStartingRecording || isBusy}
          >
            Upload audio
          </button>
        </div>

        {renderDropzone()}

        {audioError && (
          <div className="ptv-alert ptv-alert--error" role="alert">
            <strong>Audio could not be prepared</strong>
            <p>{audioError}</p>
          </div>
        )}

        {inputNotice && (
          <div className="ptv-alert ptv-alert--warn" role="status" aria-live="polite">
            {inputNotice}
          </div>
        )}

        {hasDecodedAudio && (
          <div className="ptv-fields">
            <label className="ptv-field">
              <span className="ptv-field__label">Spoken language</span>
              <select className="ptv-select" value={language} disabled={isBusy} onChange={event => setLanguage(event.target.value)}>
                {WHISPER_LANGUAGES.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
              </select>
            </label>
            <label className="ptv-field">
              <span className="ptv-field__label">Transcription model</span>
              <select className="ptv-select" value={modelId} disabled={isBusy} onChange={event => setModelId(event.target.value as WhisperModelId)}>
                {WHISPER_MODELS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          </div>
        )}

        {hasTranscribed && (
          <section className="ptv-control-panel vn-transcript-panel" aria-label="Transcript">
            <div className="s2t-ocr-head">
              <div className="s2t-ocr-head__copy">
                <h2 className="s2t-section-title">Transcript</h2>
                <p className="ptv-privacy-note">
                  Review and correct the transcript before organising notes. Edits
                  stay in this tab and are used the next time you generate or
                  regenerate notes.
                </p>
              </div>
              <div className="ptv-stat-pills">
                <span className="ptv-stat-pill">
                  {transcriptWordCount}{' '}
                  {transcriptWordCount === 1 ? 'word' : 'words'}
                </span>
                {activeDevice && (
                  <span className="ptv-stat-pill">
                    Whisper on {activeDevice.toUpperCase()}
                  </span>
                )}
              </div>
            </div>

            <label htmlFor="vn-transcript-text" className="sr-only">
              Editable transcript
            </label>
            <textarea
              id="vn-transcript-text"
              className="s2t-ocr-textarea vn-transcript-textarea"
              value={transcript}
              onChange={(event) => handleTranscriptChange(event.target.value)}
              rows={7}
              disabled={isTranscribing || isGeneratingNotes}
              placeholder="Your local Whisper transcript will appear here. You can also type or paste text to organise notes from it."
              spellCheck={false}
            />

            {(transcriptDirty || (noteDocument && noteDocument.format !== noteType)) && !isBusy && (
              <div className="ptv-alert ptv-alert--warn vn-dirty-alert" role="status">
                <div>
                  <strong>{transcriptDirty ? 'Transcript changed.' : 'Note format changed.'}</strong>
                  <p>Regenerate to apply changes. This replaces your edited notes.</p>
                </div>
                <button
                  type="button"
                  className="btn-outline s2t-small-btn"
                  onClick={() => void generateNotesFromTranscript(transcript, noteType)}
                  disabled={isBusy || !transcript.trim()}
                >
                  Regenerate Notes
                </button>
              </div>
            )}

            <div className="vn-transcript-footer">
              <button
                type="button"
                className="btn-outline s2t-small-btn"
                onClick={() => void transcribeAndOrganise()}
                disabled={
                  !hasDecodedAudio ||
                  isBusy ||
                  isRecording ||
                  isStartingRecording ||
                  isDecoding
                }
              >
                Transcribe Audio Again
              </button>
              <span className="vn-inline-hint">
                Re-transcribing replaces the transcript and generated notes.
              </span>
            </div>
          </section>
        )}

        <section className="ptv-control-panel vn-controls" aria-label="Note format and local processing">
          <div role="group" aria-label="Choose a note format">
            <p className="ptv-field__label vn-format-legend">Note format</p>
            <div className="ptv-mode-grid vn-format-grid">
              {VOICE_NOTE_FORMATS.map((option) => {
                const active = noteType === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`ptv-mode-card vn-format-card${active ? ' ptv-mode-card--active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setNoteType(option.id)}
                    disabled={isBusy || isRecording || isDecoding}
                  >
                    <span className="ptv-mode-card__title">{option.label}</span>
                    <span className="ptv-mode-card__desc">{option.description}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <p className="ptv-privacy-note ptv-privacy-note--local">
            {utility.processingNote} Your browser may cache model files. Refreshing clears this session.
          </p>

          <p className="ptv-privacy-note">
            {MINILM_DOWNLOAD_NOTE} Note ranking and section detection work best in English.
            Review names, decisions and dates against the recording.
          </p>

          {isTranscribing && loadProgress && !transcribeProgress && (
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

          {isTranscribing && transcribeProgress && (
            <div className="ptv-progress-group" role="status" aria-live="polite">
              <div className="ptv-progress-meta">
                <span>
                  Transcribing chunk {transcribeProgress.chunkIndex} of{' '}
                  {transcribeProgress.totalChunks}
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

          {isGeneratingNotes && (
            <div className="ptv-progress-group" role="status" aria-live="polite">
              <div className="ptv-progress-meta">
                <span>
                  {noteProgress?.message ?? 'Organising notes locally...'}
                </span>
                {noteProgress?.percent !== null &&
                  noteProgress?.percent !== undefined && (
                    <span>{noteProgress.percent}%</span>
                  )}
              </div>
              <div
                className="ptv-progress"
                role="progressbar"
                aria-label="Note generation progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={noteProgress?.percent ?? undefined}
              >
                <div
                  className={`ptv-progress__bar${
                    noteProgress?.percent === null
                      ? ' ptv-progress__bar--indeterminate'
                      : ''
                  }`}
                  style={{
                    width:
                      noteProgress?.percent !== null &&
                      noteProgress?.percent !== undefined
                        ? `${noteProgress.percent}%`
                        : '35%',
                  }}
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

          {noteError && (
            <div className="ptv-alert ptv-alert--error" role="alert">
              <strong>Note generation error</strong>
              <p>{noteError}</p>
            </div>
          )}
        </section>

        <div className="workspace-action">
          <div className="ptv-button-row vn-primary-actions">
            <button
              type="button"
              className="btn-primary workspace-action__btn"
              disabled={!canSubmit}
              onClick={handleMainAction}
            >
              <svg
                width="18"
                height="18"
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
              <span>{mainActionLabel}</span>
            </button>

            {isBusy && (
              <button
                type="button"
                className="btn-outline"
                onClick={handleCancelActive}
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        <section className="results-panel" aria-labelledby="vn-results-title">
          <div className="results-panel__header">
            <div className="ptv-results-heading">
              <h2 id="vn-results-title" className="results-panel__title">
                {utility.resultsTitle}
              </h2>
              {noteDocument && (
                <div className="ptv-stat-pills">
                  <span className="ptv-stat-pill">{noteDocument.formatLabel}</span>
                  <span className="ptv-stat-pill">
                    {noteDocument.mode === 'semantic'
                      ? 'MiniLM semantic ranking'
                      : 'Extractive fallback'}
                  </span>
                  <span className="ptv-stat-pill">
                    {noteDocument.stats.sentenceCount}{' '}
                    {noteDocument.stats.sentenceCount === 1
                      ? 'source sentence'
                      : 'source sentences'}
                  </span>
                </div>
              )}
            </div>

            <div className="results-panel__controls vn-results-controls">
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void handleCopy('txt')}
                disabled={!hasExportableNotes}
                title={
                  hasExportableNotes
                    ? 'Copy notes as plain text'
                    : 'Generate notes with at least one item first'
                }
              >
                {copyIcon()}
                <span>
                  {copyState === 'txt-copied'
                    ? 'Copied TXT'
                    : copyState === 'txt-error'
                      ? 'Copy failed'
                      : 'Copy TXT'}
                </span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => handleDownload('txt')}
                disabled={!hasExportableNotes}
                title={
                  hasExportableNotes
                    ? 'Download notes as plain text'
                    : 'Generate notes with at least one item first'
                }
              >
                {downloadIcon()}
                <span>Download TXT</span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void handleCopy('md')}
                disabled={!hasExportableNotes}
                title={
                  hasExportableNotes
                    ? 'Copy notes as Markdown'
                    : 'Generate notes with at least one item first'
                }
              >
                {copyIcon()}
                <span>
                  {copyState === 'md-copied'
                    ? 'Copied Markdown'
                    : copyState === 'md-error'
                      ? 'Copy failed'
                      : 'Copy Markdown'}
                </span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => handleDownload('md')}
                disabled={!hasExportableNotes}
                title={
                  hasExportableNotes
                    ? 'Download notes as Markdown'
                    : 'Generate notes with at least one item first'
                }
              >
                {downloadIcon()}
                <span>Download Markdown</span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={resetWorkspace}
                disabled={!audioFile && !transcript && !noteDocument && !isRecording && !isStartingRecording && !audioError && !inputNotice}
                title="Clear this voice memo and start over"
              >
                {resetIcon()}
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div
            className={`results-panel__body${
              noteDocument ? ' vn-results-body' : ''
            }`}
          >
            {!noteDocument ? (
              <p className="results-panel__placeholder">
                {isGeneratingNotes
                  ? 'Organising your notes locally from the transcript...'
                  : utility.resultsPlaceholder}
              </p>
            ) : (
              <>
                {noteDocument.mode === 'extractive-fallback' && (
                  <div className="ptv-alert ptv-alert--warn" role="status">
                    <strong>Extractive fallback was used</strong>
                    <p>
                      {noteDocument.warnings.length > 0
                        ? noteDocument.warnings.join(' ')
                        : 'Semantic ranking was unavailable, so notes were composed with the deterministic extractive engine.'}
                    </p>
                  </div>
                )}

                {!hasExportableNotes && (
                  <div className="ptv-alert ptv-alert--warn" role="status">
                    Add text to at least one note item to copy or download your notes.
                  </div>
                )}

                <div className="vn-note-sections" inert={isBusy}>
                  {noteDocument.sections.map((section) => {
                    const headingId = `vn-section-${section.id}`
                    return (
                      <section
                        key={section.id}
                        className="vn-note-section"
                        aria-labelledby={headingId}
                      >
                        <div className="vn-note-section__header">
                          <div>
                            <h3 id={headingId} className="vn-note-section__title">
                              {section.title}
                            </h3>
                            <span className="vn-note-section__count">
                              {section.items.length}{' '}
                              {section.items.length === 1 ? 'item' : 'items'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="browse-pill vn-add-item-btn"
                            onClick={() => addNoteItem(section.id)}
                          >
                            {plusIcon()}
                            <span>Add item</span>
                          </button>
                        </div>

                        {section.items.length === 0 ? (
                          <p className="vn-section-empty">
                            No items in this section. Add one if it belongs in your
                            notes.
                          </p>
                        ) : (
                          <ul className="vn-note-items">
                            {section.items.map((item, index) => (
                              <li key={item.id} className="vn-note-item">
                                <label
                                  htmlFor={`vn-item-${section.id}-${item.id}`}
                                  className="sr-only"
                                >
                                  {section.title} item {index + 1}
                                </label>
                                <textarea
                                  id={`vn-item-${section.id}-${item.id}`}
                                  className="s2t-ocr-textarea vn-item-textarea"
                                  value={item.text}
                                  rows={
                                    section.kind === 'takeaways'
                                      ? 4
                                      : section.kind === 'topics'
                                        ? 1
                                        : 2
                                  }
                                  onChange={(event) => {
                                    updateNoteItem(section.id, item.id, {
                                      text: event.target.value,
                                    })
                                    clearCopyState()
                                  }}
                                  placeholder="Write or edit this note item..."
                                />

                                {item.detail && (
                                  <p className="vn-item-hint">
                                    Related terms: {item.detail}
                                  </p>
                                )}

                                {section.kind === 'actions' && (
                                  <div className="vn-action-fields">
                                    <label className="vn-action-field">
                                      <span>Owner</span>
                                      <input
                                        type="text"
                                        value={item.owner ?? ''}
                                        placeholder="Not specified"
                                        onChange={(event) => {
                                          updateNoteItem(section.id, item.id, {
                                            owner: event.target.value,
                                          })
                                          clearCopyState()
                                        }}
                                      />
                                    </label>
                                    <label className="vn-action-field">
                                      <span>Deadline</span>
                                      <input
                                        type="text"
                                        value={item.deadline ?? ''}
                                        placeholder="Not specified"
                                        onChange={(event) => {
                                          updateNoteItem(section.id, item.id, {
                                            deadline: event.target.value,
                                          })
                                          clearCopyState()
                                        }}
                                      />
                                    </label>
                                  </div>
                                )}

                                <div className="vn-item-footer">
                                  <button
                                    type="button"
                                    className="staged-file__remove"
                                    onClick={() => {
                                      removeNoteItem(section.id, item.id)
                                      clearCopyState()
                                    }}
                                    aria-label={`Remove item ${index + 1} from ${section.title}`}
                                  >
                                    Remove
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    )
                  })}
                </div>

                <p className="vn-note-footnote">
                  Notes only reorganise words from your transcript; this tool does
                  not invent new facts. Review important details before sharing.
                </p>
              </>
            )}
          </div>
        </section>

        <p className="ptv-footnote">
          Built for quick voice memos, meetings, and lectures. Audio, transcripts,
          and notes stay on this device and clear when you refresh the tab.
        </p>
      </div>
    </div>
  )
}
