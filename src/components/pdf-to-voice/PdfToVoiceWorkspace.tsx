import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UtilityConfig } from '../../types/utility'
import { BurstRays } from '../BurstRays'
import { UtilityHeroArt } from '../UtilityHeroArt'
import {
  KOKORO_VOICES,
  formatKokoroError,
  generateKokoroWav,
  getCachedKokoroInfo,
  isCacheApiSupported,
  isWebAssemblySupported,
  isWebGpuSupported,
  type KokoroGenerateProgress,
  type KokoroLoadProgress,
  type KokoroProfileId,
  type KokoroVoiceId,
} from '../../lib/kokoroTts'
import {
  PdfExtractionError,
  extractTextFromPdf,
  type PdfExtractionResult,
} from '../../lib/pdfExtractor'
import {
  isSpeechSynthesisSupported,
  pickPreferredVoice,
  sortVoicesPreferLocal,
} from '../../lib/speechSynthesis'
import { splitTextIntoChunks } from '../../lib/textChunker'
import { formatBytes, formatDuration } from '../../lib/wavEncoder'

type VoiceMode = 'quick' | 'kokoro'
type SpeechStatus = 'idle' | 'playing' | 'paused'

interface PdfToVoiceWorkspaceProps {
  utility: UtilityConfig
  onNavigate: (to: string) => void
}

function getBaseFilename(fileName: string | undefined): string {
  if (!fileName) return 'document'
  return fileName.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'document'
}

export function PdfToVoiceWorkspace({
  utility,
  onNavigate,
}: PdfToVoiceWorkspaceProps) {
  // File & PDF extraction state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const extractAbortRef = useRef<AbortController | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractProgress, setExtractProgress] = useState<{
    page: number
    total: number
  } | null>(null)
  const [extraction, setExtraction] = useState<PdfExtractionResult | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [copiedText, setCopiedText] = useState(false)

  // Active voice mode
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('quick')

  // Quick Listen (Web Speech Synthesis) state
  const speechSupported = useMemo(() => isSpeechSynthesisSupported(), [])
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('')
  const [speechRate, setSpeechRate] = useState(1)
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('idle')
  const [speechChunkInfo, setSpeechChunkInfo] = useState<{
    current: number
    total: number
  } | null>(null)
  const [speechError, setSpeechError] = useState<string | null>(null)
  const speechSessionRef = useRef(0)
  const speechChunksRef = useRef<string[]>([])
  const speechIndexRef = useRef(0)

  // Generate & Download Audio (Kokoro.js) state
  const [webGpuAvailable, setWebGpuAvailable] = useState<boolean | null>(null)
  const cacheAvailable = useMemo(() => isCacheApiSupported(), [])
  const wasmAvailable = useMemo(() => isWebAssemblySupported(), [])
  const [kokoroProfile, setKokoroProfile] = useState<KokoroProfileId>('auto')
  const [kokoroVoice, setKokoroVoice] = useState<KokoroVoiceId>('af_heart')
  const [kokoroSpeed, setKokoroSpeed] = useState(1)
  const [kokoroBusy, setKokoroBusy] = useState(false)
  const [kokoroLoadProgress, setKokoroLoadProgress] =
    useState<KokoroLoadProgress | null>(null)
  const [kokoroGenProgress, setKokoroGenProgress] =
    useState<KokoroGenerateProgress | null>(null)
  const [kokoroError, setKokoroError] = useState<string | null>(null)
  const [kokoroNotice, setKokoroNotice] = useState<string | null>(null)
  const [generatedAudio, setGeneratedAudio] = useState<{
    url: string
    size: number
    durationSeconds: number
    sampleRate: number
    chunkCount: number
    device: string
    dtype: string
    fileName: string
  } | null>(null)
  const kokoroAbortRef = useRef<AbortController | null>(null)
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)

  const cachedModelInfo = getCachedKokoroInfo()

  // Cleanup helpers
  const stopQuickListen = useCallback(() => {
    speechSessionRef.current += 1
    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel()
    }
    setSpeechStatus('idle')
    setSpeechChunkInfo(null)
  }, [])

  const revokeGeneratedAudio = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause()
      audioElRef.current.currentTime = 0
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    setGeneratedAudio(null)
  }, [])

  const cancelKokoro = useCallback(() => {
    if (kokoroAbortRef.current) {
      kokoroAbortRef.current.abort()
      kokoroAbortRef.current = null
    }
  }, [])

  // Load browser voices safely
  useEffect(() => {
    if (!speechSupported) return

    const loadVoices = () => {
      const sorted = sortVoicesPreferLocal(window.speechSynthesis.getVoices())
      setSystemVoices(sorted)
      setSelectedVoiceUri((prev) => {
        if (prev && sorted.some((v) => v.voiceURI === prev)) return prev
        return pickPreferredVoice(sorted)?.voiceURI ?? ''
      })
    }

    loadVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices)
    }
  }, [speechSupported])

  // Check WebGPU support only when user opens Generate & Download Audio mode
  useEffect(() => {
    if (voiceMode !== 'kokoro' || webGpuAvailable !== null) return
    let active = true
    isWebGpuSupported().then((supported) => {
      if (active) setWebGpuAvailable(supported)
    })
    return () => {
      active = false
    }
  }, [voiceMode, webGpuAvailable])

  // Cleanup all active resources on unmount
  useEffect(() => {
    return () => {
      extractAbortRef.current?.abort()
      kokoroAbortRef.current?.abort()
      if (isSpeechSynthesisSupported()) {
        window.speechSynthesis.cancel()
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current)
        audioUrlRef.current = null
      }
    }
  }, [])

  const selectedSystemVoice = useMemo(
    () => systemVoices.find((voice) => voice.voiceURI === selectedVoiceUri) ?? null,
    [systemVoices, selectedVoiceUri],
  )

  const handleFileSelected = useCallback(
    async (file: File | null) => {
      // Cancel any prior work and clean up old audio/speech
      extractAbortRef.current?.abort()
      stopQuickListen()
      cancelKokoro()
      revokeGeneratedAudio()
      setPdfError(null)
      setSpeechError(null)
      setKokoroError(null)
      setKokoroNotice(null)
      setKokoroGenProgress(null)
      setExtraction(null)
      setCopiedText(false)

      if (!file) {
        setSelectedFile(null)
        setExtractProgress(null)
        setIsExtracting(false)
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

      setSelectedFile(file)
      setIsExtracting(true)
      setExtractProgress({ page: 0, total: 0 })

      const controller = new AbortController()
      extractAbortRef.current = controller

      try {
        const result = await extractTextFromPdf(file, {
          signal: controller.signal,
          onProgress: (page, total) => setExtractProgress({ page, total }),
        })
        if (!controller.signal.aborted) {
          setExtraction(result)
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }
        if (error instanceof PdfExtractionError) {
          setPdfError(error.message)
        } else {
          setPdfError(
            error instanceof Error
              ? error.message
              : 'Could not extract text from this PDF.',
          )
        }
      } finally {
        if (extractAbortRef.current === controller) {
          extractAbortRef.current = null
        }
        if (!controller.signal.aborted) {
          setIsExtracting(false)
          setExtractProgress(null)
        }
      }
    },
    [cancelKokoro, revokeGeneratedAudio, stopQuickListen],
  )

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) {
      void handleFileSelected(dropped)
    }
  }

  const handleCopyText = async () => {
    if (!extraction?.text) return
    try {
      await navigator.clipboard.writeText(extraction.text)
      setCopiedText(true)
      window.setTimeout(() => setCopiedText(false), 1800)
    } catch {
      setCopiedText(false)
    }
  }

  const handleDownloadTxt = () => {
    if (!extraction?.text) return
    const blob = new Blob([extraction.text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${getBaseFilename(selectedFile?.name)}-extracted.txt`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Quick Listen playback
  const handlePlayQuickListen = () => {
    if (!extraction?.text || !speechSupported) return
    setSpeechError(null)

    if (speechStatus === 'paused') {
      window.speechSynthesis.resume()
      setSpeechStatus('playing')
      return
    }

    stopQuickListen()
    const chunks = splitTextIntoChunks(extraction.text, 240)
    if (chunks.length === 0) return

    speechChunksRef.current = chunks
    speechIndexRef.current = 0
    const sessionId = speechSessionRef.current
    const activeVoice = selectedSystemVoice
    const activeRate = speechRate

    const speakChunk = (index: number) => {
      if (!isSpeechSynthesisSupported() || sessionId !== speechSessionRef.current) {
        return
      }
      const queue = speechChunksRef.current
      if (index >= queue.length) {
        setSpeechStatus('idle')
        setSpeechChunkInfo(null)
        return
      }

      speechIndexRef.current = index
      setSpeechChunkInfo({ current: index + 1, total: queue.length })

      const utterance = new SpeechSynthesisUtterance(queue[index])
      if (activeVoice) {
        utterance.voice = activeVoice
        utterance.lang = activeVoice.lang
      }
      utterance.rate = activeRate

      utterance.onend = () => {
        if (sessionId !== speechSessionRef.current) return
        speakChunk(index + 1)
      }

      utterance.onerror = (event) => {
        if (sessionId !== speechSessionRef.current) return
        if (event.error === 'canceled' || event.error === 'interrupted') {
          return
        }
        setSpeechError(
          `Speech playback stopped (${event.error}). Try selecting a local system voice or adjusting the speed.`,
        )
        setSpeechStatus('idle')
        setSpeechChunkInfo(null)
      }

      window.speechSynthesis.speak(utterance)
    }

    setSpeechStatus('playing')
    speakChunk(0)
  }

  const handlePauseQuickListen = () => {
    if (!speechSupported || speechStatus !== 'playing') return
    window.speechSynthesis.pause()
    setSpeechStatus('paused')
  }

  // Kokoro.js WAV generation
  const handleGenerateKokoro = async () => {
    if (!extraction?.text || kokoroBusy) return
    stopQuickListen()
    revokeGeneratedAudio()
    setKokoroError(null)
    setKokoroNotice(null)
    setKokoroBusy(true)
    setKokoroGenProgress(null)
    setKokoroLoadProgress({
      phase: 'initializing',
      message: 'Preparing Kokoro.js…',
      percent: null,
    })

    const controller = new AbortController()
    kokoroAbortRef.current = controller

    try {
      const result = await generateKokoroWav({
        text: extraction.text,
        voice: kokoroVoice,
        speed: kokoroSpeed,
        profile: kokoroProfile,
        signal: controller.signal,
        onLoadProgress: (progress) => setKokoroLoadProgress(progress),
        onGenerateProgress: (progress) => setKokoroGenProgress(progress),
      })

      if (controller.signal.aborted) {
        return
      }

      const url = URL.createObjectURL(result.wavBlob)
      audioUrlRef.current = url

      setGeneratedAudio({
        url,
        size: result.wavBlob.size,
        durationSeconds: result.durationSeconds,
        sampleRate: result.sampleRate,
        chunkCount: result.chunkCount,
        device: result.device,
        dtype: result.dtype,
        fileName: `${getBaseFilename(selectedFile?.name)}-kokoro.wav`,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setKokoroNotice('Audio generation cancelled. Your extracted text is still ready below.')
      } else {
        setKokoroError(formatKokoroError(error))
      }
    } finally {
      if (kokoroAbortRef.current === controller) {
        kokoroAbortRef.current = null
      }
      setKokoroBusy(false)
    }
  }

  const handleDownloadWav = () => {
    if (!generatedAudio) return
    const link = document.createElement('a')
    link.href = generatedAudio.url
    link.download = generatedAudio.fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const handleSwitchMode = (mode: VoiceMode) => {
    if (mode === voiceMode) return
    stopQuickListen()
    setVoiceMode(mode)
  }

  const estimatedChunks = extraction
    ? splitTextIntoChunks(extraction.text, 260).length
    : 0

  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a
            href="/"
            className="back-link"
            onClick={(event) => {
              event.preventDefault()
              stopQuickListen()
              cancelKokoro()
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
        {/* Step 1: PDF Dropzone */}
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
            accept=".pdf,application/pdf"
            className="sr-only"
            id="file-input-pdf-to-voice"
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
                ({formatBytes(selectedFile.size)})
              </span>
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
              <p className="dropzone__title">Drop your PDF here</p>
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
            {isExtracting
              ? extractProgress && extractProgress.total > 0
                ? `Extracting text locally… page ${extractProgress.page} of ${extractProgress.total}`
                : 'Opening PDF locally with PDF.js…'
              : selectedFile
                ? extraction
                  ? 'Text extracted locally in your browser. Your PDF was never uploaded.'
                  : 'Drop another PDF or click Remove to try again.'
                : 'Select a text-based PDF (.pdf). Processed 100% locally in your browser — nothing is uploaded.'}
          </p>

          {selectedFile && !isExtracting && (
            <button
              type="button"
              className="browse-pill dropzone__replace"
              onClick={() => fileInputRef.current?.click()}
            >
              Choose a different PDF
            </button>
          )}
        </div>

        {/* PDF Error / Warning */}
        {pdfError && (
          <div className="ptv-alert ptv-alert--error" role="alert">
            <strong>Could not read this PDF</strong>
            <p>{pdfError}</p>
          </div>
        )}

        {extraction?.warning && (
          <div className="ptv-alert ptv-alert--warn" role="status">
            {extraction.warning}
          </div>
        )}

        {/* Step 2: Voice Mode Switcher & Controls */}
        {extraction && (
          <section
            className="ptv-section"
            aria-label="Choose how to listen to your PDF"
          >
            <div
              className="ptv-mode-grid"
              role="tablist"
              aria-label="Voice mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={voiceMode === 'quick'}
                className={`ptv-mode-card${voiceMode === 'quick' ? ' ptv-mode-card--active' : ''}`}
                onClick={() => handleSwitchMode('quick')}
              >
                <span className="ptv-mode-card__badge ptv-mode-card__badge--quick">
                  Instant · No download
                </span>
                <span className="ptv-mode-card__title">Quick Listen</span>
                <span className="ptv-mode-card__desc">
                  Reads aloud right away using your browser&apos;s built-in voices.
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={voiceMode === 'kokoro'}
                className={`ptv-mode-card${voiceMode === 'kokoro' ? ' ptv-mode-card--active' : ''}`}
                onClick={() => handleSwitchMode('kokoro')}
              >
                <span className="ptv-mode-card__badge ptv-mode-card__badge--kokoro">
                  AI Voice · WAV Export
                </span>
                <span className="ptv-mode-card__title">
                  Generate &amp; Download Audio
                </span>
                <span className="ptv-mode-card__desc">
                  Runs Kokoro.js locally to create a downloadable WAV file.
                </span>
              </button>
            </div>

            {/* Quick Listen Panel */}
            {voiceMode === 'quick' && (
              <div
                className="ptv-control-panel"
                role="tabpanel"
                aria-label="Quick Listen controls"
              >
                {!speechSupported ? (
                  <div className="ptv-alert ptv-alert--warn" role="alert">
                    Your browser does not support the Web Speech Synthesis API.
                    Try switching to <strong>Generate &amp; Download Audio</strong>{' '}
                    to create a WAV file locally.
                  </div>
                ) : (
                  <>
                    <div className="ptv-fields">
                      <label className="ptv-field">
                        <span className="ptv-field__label">Voice</span>
                        <select
                          className="ptv-select"
                          value={selectedVoiceUri}
                          onChange={(event) => {
                            stopQuickListen()
                            setSelectedVoiceUri(event.target.value)
                          }}
                        >
                          {systemVoices.length === 0 && (
                            <option value="">Default browser voice</option>
                          )}
                          {systemVoices.map((voice) => (
                            <option key={voice.voiceURI} value={voice.voiceURI}>
                              {voice.name} ({voice.lang}) —{' '}
                              {voice.localService ? 'Local' : 'Online'}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="ptv-field ptv-field--compact">
                        <span className="ptv-field__label">
                          Speed: <strong>{speechRate.toFixed(1)}×</strong>
                        </span>
                        <input
                          type="range"
                          className="ptv-range"
                          min="0.5"
                          max="2"
                          step="0.1"
                          value={speechRate}
                          onChange={(event) => {
                            const nextRate = Number(event.target.value)
                            setSpeechRate(nextRate)
                            if (speechStatus !== 'idle') {
                              stopQuickListen()
                            }
                          }}
                        />
                      </label>
                    </div>

                    {selectedSystemVoice && !selectedSystemVoice.localService && (
                      <p className="ptv-privacy-note">
                        Note: &ldquo;{selectedSystemVoice.name}&rdquo; is marked
                        by your browser as a remote voice and may send text to
                        your browser or OS vendor&apos;s online speech service.
                        Choose a <strong>Local</strong> voice to keep speech
                        strictly on this device.
                      </p>
                    )}

                    {selectedSystemVoice?.localService && (
                      <p className="ptv-privacy-note ptv-privacy-note--local">
                        On-device voice selected — speech stays on your device.
                      </p>
                    )}

                    <div className="ptv-button-row">
                      {speechStatus !== 'playing' ? (
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={handlePlayQuickListen}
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
                            {speechStatus === 'paused' ? 'Resume' : 'Play'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={handlePauseQuickListen}
                        >
                          <svg
                            width="17"
                            height="17"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            aria-hidden="true"
                          >
                            <line x1="9" y1="6" x2="9" y2="18" />
                            <line x1="15" y1="6" x2="15" y2="18" />
                          </svg>
                          <span>Pause</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-outline"
                        onClick={stopQuickListen}
                        disabled={speechStatus === 'idle'}
                      >
                        Stop
                      </button>

                      {speechChunkInfo && (
                        <span
                          className="ptv-chunk-status"
                          role="status"
                          aria-live="polite"
                        >
                          Chunk {speechChunkInfo.current} of{' '}
                          {speechChunkInfo.total}
                        </span>
                      )}
                    </div>

                    {speechChunkInfo && (
                      <div className="ptv-progress" aria-hidden="true">
                        <div
                          className="ptv-progress__bar"
                          style={{
                            width: `${Math.round(
                              (speechChunkInfo.current / speechChunkInfo.total) *
                                100,
                            )}%`,
                          }}
                        />
                      </div>
                    )}

                    {speechError && (
                      <div className="ptv-alert ptv-alert--error" role="alert">
                        {speechError}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Generate & Download Audio (Kokoro.js) Panel */}
            {voiceMode === 'kokoro' && (
              <div
                className="ptv-control-panel"
                role="tabpanel"
                aria-label="Generate and download WAV controls"
              >
                {!wasmAvailable ? (
                  <div className="ptv-alert ptv-alert--error" role="alert">
                    <strong>Device not supported</strong>
                    <p>
                      WebAssembly is unavailable in this browser, so Kokoro.js
                      cannot run locally. Use Quick Listen instead.
                    </p>
                    <button
                      type="button"
                      className="btn-outline ptv-inline-btn"
                      onClick={() => handleSwitchMode('quick')}
                    >
                      Switch to Quick Listen
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="ptv-fields">
                      <label className="ptv-field">
                        <span className="ptv-field__label">AI Voice</span>
                        <select
                          className="ptv-select"
                          value={kokoroVoice}
                          disabled={kokoroBusy}
                          onChange={(event) =>
                            setKokoroVoice(event.target.value as KokoroVoiceId)
                          }
                        >
                          <optgroup label="US English">
                            {KOKORO_VOICES.filter(
                              (v) => v.language === 'en-us',
                            ).map((voice) => (
                              <option key={voice.id} value={voice.id}>
                                {voice.name} · {voice.gender}
                                {voice.grade ? ` (Grade ${voice.grade})` : ''}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="UK English">
                            {KOKORO_VOICES.filter(
                              (v) => v.language === 'en-gb',
                            ).map((voice) => (
                              <option key={voice.id} value={voice.id}>
                                {voice.name} · {voice.gender}
                                {voice.grade ? ` (Grade ${voice.grade})` : ''}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </label>

                      <label className="ptv-field">
                        <span className="ptv-field__label">Engine / Quality</span>
                        <select
                          className="ptv-select"
                          value={kokoroProfile}
                          disabled={kokoroBusy}
                          onChange={(event) =>
                            setKokoroProfile(
                              event.target.value as KokoroProfileId,
                            )
                          }
                        >
                          <option value="auto">
                            Auto{' '}
                            {webGpuAvailable
                              ? '(WebGPU · fp32)'
                              : '(WASM · q8)'}
                          </option>
                          <option value="wasm-q8">
                            WASM · q8 (Balanced, recommended)
                          </option>
                          <option value="wasm-q4">
                            WASM · q4 (Smaller memory)
                          </option>
                          <option value="webgpu-fp32">
                            WebGPU · fp32{' '}
                            {webGpuAvailable === false
                              ? '(Unavailable here)'
                              : '(Faster on GPU)'}
                          </option>
                        </select>
                      </label>

                      <label className="ptv-field ptv-field--compact">
                        <span className="ptv-field__label">
                          Speed: <strong>{kokoroSpeed.toFixed(2)}×</strong>
                        </span>
                        <input
                          type="range"
                          className="ptv-range"
                          min="0.75"
                          max="1.5"
                          step="0.05"
                          value={kokoroSpeed}
                          disabled={kokoroBusy}
                          onChange={(event) =>
                            setKokoroSpeed(Number(event.target.value))
                          }
                        />
                      </label>
                    </div>

                    <p className="ptv-privacy-note">
                      First-time generation downloads the open-source{' '}
                      <strong>Kokoro-82M</strong> model from Hugging Face into
                      your browser{cacheAvailable ? ' and caches it locally for reuse' : ''}.
                      Your PDF text is processed locally on this device and never
                      uploaded. Split into <strong>{estimatedChunks}</strong>{' '}
                      {estimatedChunks === 1 ? 'chunk' : 'chunks'}.
                      {cachedModelInfo && (
                        <>
                          {' '}
                          Currently loaded:{' '}
                          <strong>
                            {cachedModelInfo.device.toUpperCase()} ·{' '}
                            {cachedModelInfo.dtype}
                          </strong>
                          .
                        </>
                      )}
                    </p>

                    <div className="ptv-button-row">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => void handleGenerateKokoro()}
                        disabled={kokoroBusy}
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
                          <path d="M12 3v12" />
                          <path d="m7 10 5 5 5-5" />
                          <path d="M5 20h14" />
                        </svg>
                        <span>
                          {kokoroBusy
                            ? 'Generating…'
                            : generatedAudio
                              ? 'Regenerate WAV'
                              : 'Generate WAV Audio'}
                        </span>
                      </button>

                      {kokoroBusy && (
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={cancelKokoro}
                        >
                          Cancel
                        </button>
                      )}
                    </div>

                    {/* Model loading progress */}
                    {kokoroBusy && kokoroLoadProgress && (
                      <div className="ptv-progress-group" role="status" aria-live="polite">
                        <div className="ptv-progress-meta">
                          <span>{kokoroLoadProgress.message}</span>
                          {kokoroLoadProgress.percent !== null && (
                            <span>{kokoroLoadProgress.percent}%</span>
                          )}
                        </div>
                        <div className="ptv-progress">
                          <div
                            className={`ptv-progress__bar${
                              kokoroLoadProgress.percent === null
                                ? ' ptv-progress__bar--indeterminate'
                                : ''
                            }`}
                            style={{
                              width:
                                kokoroLoadProgress.percent !== null
                                  ? `${kokoroLoadProgress.percent}%`
                                  : '35%',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Audio generation chunk progress */}
                    {kokoroBusy && kokoroGenProgress && (
                      <div className="ptv-progress-group" role="status" aria-live="polite">
                        <div className="ptv-progress-meta">
                          <span>
                            Generating audio chunk {kokoroGenProgress.chunkIndex}{' '}
                            of {kokoroGenProgress.totalChunks}…
                          </span>
                          <span>{kokoroGenProgress.percent}%</span>
                        </div>
                        <div className="ptv-progress">
                          <div
                            className="ptv-progress__bar ptv-progress__bar--aqua"
                            style={{ width: `${kokoroGenProgress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {kokoroNotice && (
                      <div className="ptv-alert ptv-alert--warn" role="status">
                        {kokoroNotice}
                      </div>
                    )}

                    {kokoroError && (
                      <div className="ptv-alert ptv-alert--error" role="alert">
                        <strong>Generation failed</strong>
                        <p>{kokoroError}</p>
                        <button
                          type="button"
                          className="btn-outline ptv-inline-btn"
                          onClick={() => handleSwitchMode('quick')}
                        >
                          Switch to Quick Listen
                        </button>
                      </div>
                    )}

                    {/* Generated WAV player + download */}
                    {generatedAudio && (
                      <div className="ptv-audio-result">
                        <div className="ptv-audio-result__meta">
                          <span>
                            <strong>WAV Ready</strong> ·{' '}
                            {formatDuration(generatedAudio.durationSeconds)} ·{' '}
                            {formatBytes(generatedAudio.size)} ·{' '}
                            {(generatedAudio.sampleRate / 1000).toFixed(0)} kHz
                            mono ({generatedAudio.device.toUpperCase()} ·{' '}
                            {generatedAudio.dtype})
                          </span>
                        </div>

                        <audio
                          ref={audioElRef}
                          className="ptv-audio-player"
                          controls
                          src={generatedAudio.url}
                        />

                        <div className="ptv-button-row">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={handleDownloadWav}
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
                              <path d="M12 4v11" />
                              <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                              <path d="M5 19h14" />
                            </svg>
                            <span>Download WAV</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {/* Step 3: Extracted Text Panel (reuses results-panel styling) */}
        <section className="results-panel" aria-labelledby="ptv-text-title">
          <div className="results-panel__header">
            <div className="ptv-results-heading">
              <h2 id="ptv-text-title" className="results-panel__title">
                Extracted Text
              </h2>
              {extraction && (
                <div className="ptv-stat-pills">
                  <span className="ptv-stat-pill">
                    {extraction.pageCount}{' '}
                    {extraction.pageCount === 1 ? 'page' : 'pages'}
                  </span>
                  <span className="ptv-stat-pill">
                    {extraction.wordCount.toLocaleString()}{' '}
                    {extraction.wordCount === 1 ? 'word' : 'words'}
                  </span>
                </div>
              )}
            </div>

            <div className="results-panel__controls">
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void handleCopyText()}
                disabled={!extraction?.text}
                title={
                  extraction?.text
                    ? 'Copy extracted text'
                    : 'Upload a PDF to extract text first'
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
                <span>{copiedText ? 'Copied' : 'Copy'}</span>
              </button>

              <span className="results-divider" aria-hidden="true" />

              <button
                type="button"
                className="icon-action-btn"
                onClick={handleDownloadTxt}
                disabled={!extraction?.text}
                title={
                  extraction?.text
                    ? 'Download extracted text as TXT'
                    : 'Upload a PDF to extract text first'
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
            </div>
          </div>

          <div className="results-panel__body results-panel__body--scroll">
            {extraction ? (
              <p className="results-panel__content">{extraction.text}</p>
            ) : (
              <p className="results-panel__placeholder">
                Extracted text from your PDF will appear here once uploaded.
              </p>
            )}
          </div>
        </section>

        {/* Concise Limitations & Privacy Note */}
        <p className="ptv-footnote">
          <strong>Good to know:</strong> PDF extraction runs locally via
          PDF.js. Scanned/image-only PDFs (without embedded text) require OCR and
          aren&apos;t supported yet. Very long PDFs may take longer or hit
          browser memory limits when generating WAV audio with Kokoro.js — Quick
          Listen is always available as a lightweight fallback.
        </p>
      </div>
    </div>
  )
}
