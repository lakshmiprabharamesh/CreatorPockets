import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import type { UtilityConfig } from '../../types/utility'
import { BurstRays } from '../BurstRays'
import { UtilityHeroArt } from '../UtilityHeroArt'
import { formatBytes } from '../../lib/wavEncoder'
import {
  IMAGE_ACCEPT_ATTRIBUTE,
  IMAGE_FORMAT_HINT,
  formatImageValidationError,
  validateImageFile,
  type ValidatedImage,
} from '../../lib/screenshot-tasks/imageValidation'
import {
  formatOcrError,
  recognizeScreenshot,
  type OcrProgress,
} from '../../lib/screenshot-tasks/ocr'
import {
  TASK_PRIORITY_OPTIONS,
  formatTasksAsCsv,
  formatTasksAsText,
  getExportBaseName,
} from '../../lib/screenshot-tasks/exporters'
import {
  createTaskId,
  extractTasks,
  type ExtractedTask,
  type TaskPriority,
} from '../../lib/screenshot-tasks/taskExtraction'

interface ScreenshotToTasksWorkspaceProps {
  utility: UtilityConfig
  onNavigate: (to: string) => void
}

type CopyState = 'idle' | 'copied' | 'error'

const CLIPBOARD_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
const LOW_CONFIDENCE_THRESHOLD = 70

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

function clipboardFileExtension(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg'
  if (mimeType === 'image/webp') return 'webp'
  return 'png'
}

export function ScreenshotToTasksWorkspace({
  utility,
  onNavigate,
}: ScreenshotToTasksWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const validationAbortRef = useRef<AbortController | null>(null)
  const ocrAbortRef = useRef<AbortController | null>(null)
  const selectionTokenRef = useRef(0)
  const ocrJobRef = useRef(0)
  const ocrInFlightRef = useRef(false)
  const copyTimerRef = useRef<number | null>(null)

  const [isDragging, setIsDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imageInfo, setImageInfo] = useState<ValidatedImage | null>(null)
  const [isValidating, setIsValidating] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [isReadingClipboard, setIsReadingClipboard] = useState(false)

  const [isRecognizing, setIsRecognizing] = useState(false)
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null)
  const [ocrError, setOcrError] = useState<string | null>(null)
  const [ocrNotice, setOcrNotice] = useState<string | null>(null)
  const [ocrText, setOcrText] = useState('')
  const [originalOcrText, setOriginalOcrText] = useState('')
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null)
  const [hasRecognized, setHasRecognized] = useState(false)
  const [lastExtractionCount, setLastExtractionCount] = useState<number | null>(null)

  const [tasks, setTasks] = useState<ExtractedTask[]>([])
  const [hasExtracted, setHasExtracted] = useState(false)
  const [manualTitle, setManualTitle] = useState('')
  const [copyState, setCopyState] = useState<CopyState>('idle')

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreviewUrl(null)
  }, [])

  const resetCopyState = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    setCopyState('idle')
  }, [])

  const showCopyState = useCallback((state: CopyState) => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    setCopyState(state)
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle')
      copyTimerRef.current = null
    }, 1800)
  }, [])

  useEffect(() => {
    return () => {
      selectionTokenRef.current += 1
      ocrJobRef.current += 1
      ocrInFlightRef.current = false
      validationAbortRef.current?.abort()
      ocrAbortRef.current?.abort()
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleFileSelected = useCallback(
    async (file: File | null) => {
      selectionTokenRef.current += 1
      ocrJobRef.current += 1
      const token = selectionTokenRef.current

      validationAbortRef.current?.abort()
      validationAbortRef.current = null
      ocrAbortRef.current?.abort()
      ocrAbortRef.current = null
      ocrInFlightRef.current = false

      clearPreview()
      resetCopyState()
      setImageError(null)
      setImageInfo(null)
      setIsValidating(false)
      setIsRecognizing(false)
      setOcrProgress(null)
      setOcrError(null)
      setOcrNotice(null)
      setOcrText('')
      setOriginalOcrText('')
      setOcrConfidence(null)
      setHasRecognized(false)
      setLastExtractionCount(null)
      setTasks([])
      setHasExtracted(false)
      setManualTitle('')

      if (!file) {
        setSelectedFile(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

      setSelectedFile(file)
      setIsValidating(true)

      const controller = new AbortController()
      validationAbortRef.current = controller

      try {
        const info = await validateImageFile(file, { signal: controller.signal })
        if (controller.signal.aborted || selectionTokenRef.current !== token) return
        const url = URL.createObjectURL(file)
        previewUrlRef.current = url
        setPreviewUrl(url)
        setImageInfo(info)
      } catch (error) {
        if (controller.signal.aborted || selectionTokenRef.current !== token) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        setImageError(formatImageValidationError(error))
        setSelectedFile(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
      } finally {
        if (validationAbortRef.current === controller) {
          validationAbortRef.current = null
        }
        if (!controller.signal.aborted && selectionTokenRef.current === token) {
          setIsValidating(false)
        }
      }
    },
    [clearPreview, resetCopyState],
  )

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      const clipboard = event.clipboardData
      if (!clipboard) return

      let imageFile: File | null = null
      for (const file of Array.from(clipboard.files ?? [])) {
        if (file.type.startsWith('image/')) {
          imageFile = file
          break
        }
      }
      if (!imageFile) {
        for (const item of Array.from(clipboard.items ?? [])) {
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            imageFile = item.getAsFile()
            if (imageFile) break
          }
        }
      }
      if (!imageFile) return

      event.preventDefault()
      void handleFileSelected(imageFile)
    }

    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [handleFileSelected])

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null
    event.target.value = ''
    if (picked) void handleFileSelected(picked)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) void handleFileSelected(dropped)
  }

  const handlePasteFromClipboard = async () => {
    if (isReadingClipboard) return
    setImageError(null)

    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setImageError(
        'The Paste button is not supported in this browser. Press Ctrl+V (or ⌘V) to paste a copied screenshot instead.',
      )
      return
    }

    setIsReadingClipboard(true)
    try {
      const clipboardItems = await navigator.clipboard.read()
      let imageFile: File | null = null

      for (const item of clipboardItems) {
        const mimeType = CLIPBOARD_IMAGE_TYPES.find((type) => item.types.includes(type))
        if (!mimeType) continue
        const blob = await item.getType(mimeType)
        imageFile = new File(
          [blob],
          `clipboard-screenshot-${Date.now()}.${clipboardFileExtension(mimeType)}`,
          { type: mimeType },
        )
        break
      }

      if (!imageFile) {
        setImageError(
          'No PNG, JPG, or WebP image was found on the clipboard. Copy a screenshot first, then try again.',
        )
        return
      }

      await handleFileSelected(imageFile)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      const blocked =
        error instanceof DOMException &&
        (error.name === 'NotAllowedError' || error.name === 'SecurityError')
      setImageError(
        blocked
          ? 'Clipboard access was blocked. Allow clipboard permission for this site, or press Ctrl+V (or ⌘V) to paste a screenshot instead.'
          : 'Could not read an image from the clipboard. Copy the screenshot again, then retry or press Ctrl+V (or ⌘V).',
      )
    } finally {
      setIsReadingClipboard(false)
    }
  }

  const runOcr = async () => {
    if (!selectedFile || !imageInfo || ocrInFlightRef.current) return

    ocrInFlightRef.current = true
    const controller = new AbortController()
    ocrAbortRef.current = controller
    const jobId = ++ocrJobRef.current
    const file = selectedFile

    setIsRecognizing(true)
    setOcrError(null)
    setOcrNotice(null)
    setOcrProgress({
      stage: 'engine',
      message: 'Preparing local OCR…',
      percent: 0,
    })
    resetCopyState()

    try {
      const result = await recognizeScreenshot(file, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (ocrJobRef.current === jobId) setOcrProgress(progress)
        },
      })

      if (controller.signal.aborted || ocrJobRef.current !== jobId) return

      setOcrText(result.text)
      setOriginalOcrText(result.text)
      setOcrConfidence(result.confidence)
      setHasRecognized(true)

      const extracted = extractTasks(result.text).tasks
      setLastExtractionCount(extracted.length)
      setTasks((previous) => [
        ...extracted,
        ...previous.filter((task) => task.origin === 'manual'),
      ])
      setHasExtracted(true)
      setCopyState('idle')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (ocrJobRef.current === jobId) {
          setOcrNotice(
            'OCR was cancelled. Your screenshot is still loaded so you can try again.',
          )
        }
        return
      }
      if (controller.signal.aborted || ocrJobRef.current !== jobId) return
      setOcrError(formatOcrError(error))
    } finally {
      if (ocrAbortRef.current === controller) {
        ocrAbortRef.current = null
      }
      if (ocrJobRef.current === jobId) {
        ocrInFlightRef.current = false
        setIsRecognizing(false)
        setOcrProgress(null)
      }
    }
  }

  const handleCancelOcr = () => {
    ocrAbortRef.current?.abort()
  }

  const updateTask = (
    id: string,
    patch: Partial<Pick<ExtractedTask, 'title' | 'completed' | 'deadline' | 'priority'>>,
  ) => {
    setTasks((previous) =>
      previous.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    )
    resetCopyState()
  }

  const handleDeleteTask = (id: string) => {
    setTasks((previous) => previous.filter((task) => task.id !== id))
    resetCopyState()
  }

  const handleAddManualTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = manualTitle.replace(/\s+/g, ' ').trim()
    if (!title) return

    setTasks((previous) => [
      ...previous,
      {
        id: createTaskId(),
        title,
        completed: false,
        deadline: '',
        priority: 'unspecified',
        sourceText: 'Added manually',
        origin: 'manual',
      },
    ])
    setHasExtracted(true)
    setManualTitle('')
    resetCopyState()
  }

  const handleReextract = () => {
    const extracted = extractTasks(ocrText).tasks
    setLastExtractionCount(extracted.length)
    setTasks((previous) => [
      ...extracted,
      ...previous.filter((task) => task.origin === 'manual'),
    ])
    setHasExtracted(true)
    resetCopyState()
  }

  const handleCopyAll = async () => {
    if (tasks.length === 0) return
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard is not available.')
      }
      await navigator.clipboard.writeText(formatTasksAsText(tasks, { title: 'Screenshot Tasks' }))
      showCopyState('copied')
    } catch {
      showCopyState('error')
    }
  }

  const handleDownloadTxt = () => {
    if (tasks.length === 0) return
    triggerDownload(
      formatTasksAsText(tasks, { title: 'Screenshot Tasks' }),
      `${getExportBaseName(selectedFile?.name)}-tasks.txt`,
      'text/plain;charset=utf-8',
    )
  }

  const handleDownloadCsv = () => {
    if (tasks.length === 0) return
    triggerDownload(
      `\uFEFF${formatTasksAsCsv(tasks)}`,
      `${getExportBaseName(selectedFile?.name)}-tasks.csv`,
      'text/csv;charset=utf-8',
    )
  }

  const completedCount = useMemo(
    () => tasks.filter((task) => task.completed).length,
    [tasks],
  )
  const remainingCount = tasks.length - completedCount

  const ocrWordCount = useMemo(() => {
    const trimmed = ocrText.trim()
    return trimmed ? trimmed.split(/\s+/).length : 0
  }, [ocrText])

  const lowConfidence =
    ocrText.trim().length > 0 &&
    ocrConfidence !== null &&
    ocrConfidence > 0 &&
    ocrConfidence < LOW_CONFIDENCE_THRESHOLD

  const hasWorkspaceContent = Boolean(
    selectedFile ||
      isValidating ||
      isRecognizing ||
      hasRecognized ||
      hasExtracted ||
      tasks.length > 0 ||
      imageError ||
      ocrError ||
      ocrText,
  )

  const showManualAdd = Boolean(selectedFile && imageInfo && !isValidating)

  const resultsPlaceholder = useMemo(() => {
    if (isValidating) return 'Checking your image locally…'
    if (isRecognizing) {
      return 'Reading your screenshot locally and looking for clear action items…'
    }
    if (imageError && !selectedFile) {
      return 'Choose a supported image above to continue.'
    }
    if (selectedFile && imageInfo && !hasRecognized && !hasExtracted) {
      return 'Your screenshot is ready. Choose Extract Tasks above to read it and find action items.'
    }
    if (ocrError && !hasRecognized) {
      return 'OCR did not complete. Check the error above, then try again or add a task manually below.'
    }
    if (hasRecognized && lastExtractionCount === 0) {
      return 'No clear action items were found. This extractor only keeps explicit tasks, requests, checklists, and assignments — it does not invent tasks from descriptive text. Edit the screenshot text above and re-extract, or add a task manually below.'
    }
    if (lastExtractionCount !== null && lastExtractionCount > 0) {
      return 'All extracted tasks have been removed. Re-extract from the screenshot text above, or add a task manually below.'
    }
    if (hasExtracted || hasRecognized) {
      return 'No tasks in your list yet. Add one manually below, or re-extract from the screenshot text once OCR is complete.'
    }
    return utility.resultsPlaceholder
  }, [
    isValidating,
    isRecognizing,
    imageError,
    selectedFile,
    imageInfo,
    hasRecognized,
    hasExtracted,
    lastExtractionCount,
    ocrError,
    utility.resultsPlaceholder,
  ])

  const manualAddForm = showManualAdd ? (
    <form className="s2t-manual-add" onSubmit={handleAddManualTask}>
      <label htmlFor="s2t-manual-task" className="sr-only">
        Add a task manually
      </label>
      <input
        id="s2t-manual-task"
        type="text"
        className="s2t-manual-add__input"
        value={manualTitle}
        onChange={(event) => setManualTitle(event.target.value)}
        placeholder="Add a task manually…"
        disabled={isRecognizing}
        maxLength={300}
      />
      <button
        type="submit"
        className="btn-outline s2t-small-btn"
        disabled={isRecognizing || !manualTitle.trim()}
      >
        Add task
      </button>
    </form>
  ) : null

  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a
            href="/"
            className="back-link"
            onClick={(event) => {
              event.preventDefault()
              void handleFileSelected(null)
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
            <span className="status-pill__dot status-pill__dot--ready" aria-hidden="true" />
            <span>Runs locally in your browser — No uploads</span>
          </span>
        </div>

        <div className="workspace-hero__art">
          <UtilityHeroArt slug={utility.slug} title={utility.title} />
        </div>
      </section>

      <div className="workspace-body">
        <div
          className={`dropzone${isDragging ? ' dropzone--dragging' : ''}${
            previewUrl && imageInfo ? ' s2t-dropzone--loaded' : ''
          }`}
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
            accept={IMAGE_ACCEPT_ATTRIBUTE}
            className="sr-only"
            id="file-input-screenshot-to-tasks"
            aria-label="Upload a screenshot image"
            onChange={handleFileInputChange}
          />

          {previewUrl && imageInfo && selectedFile ? (
            <>
              <div className="s2t-preview">
                <img
                  src={previewUrl}
                  alt={`Preview of ${selectedFile.name}`}
                  className="s2t-preview__image"
                />
                <div className="s2t-preview__meta">
                  <p className="s2t-preview__name">{selectedFile.name}</p>
                  <p className="s2t-preview__details">
                    {formatBytes(selectedFile.size)} · {imageInfo.width} × {imageInfo.height} px
                  </p>
                  <span className="ptv-stat-pill">
                    {isRecognizing
                      ? 'Reading screenshot…'
                      : hasRecognized
                        ? 'Local OCR complete'
                        : 'Image ready — nothing uploaded'}
                  </span>
                  <div className="s2t-preview__actions">
                    <button
                      type="button"
                      className="browse-pill"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isRecognizing}
                    >
                      Replace image
                    </button>
                    <button
                      type="button"
                      className="staged-file__remove"
                      onClick={() => void handleFileSelected(null)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
              <p className="dropzone__hint s2t-dropzone__loaded-hint">
                Drop another image here to replace it. {IMAGE_FORMAT_HINT}
              </p>
            </>
          ) : isValidating && selectedFile ? (
            <>
              <div className="dropzone__icon-wrap">
                <svg width="74" height="56" viewBox="0 0 74 56" fill="none" aria-hidden="true">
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
                  style={{ width: 30, height: 30, position: 'absolute', top: -8, right: -30 }}
                />
              </div>
              <p className="dropzone__title">{selectedFile.name}</p>
              <p className="dropzone__hint s2t-validating" role="status" aria-live="polite">
                Checking image format, size, and dimensions locally…
              </p>
            </>
          ) : (
            <>
              <div className="dropzone__icon-wrap">
                <svg width="74" height="56" viewBox="0 0 74 56" fill="none" aria-hidden="true">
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
                  style={{ width: 30, height: 30, position: 'absolute', top: -8, right: -30 }}
                />
              </div>

              <p className="dropzone__title">
                {utility.dropzoneLabel ?? 'Drop your screenshot here'}
              </p>
              <div className="dropzone__or-row s2t-dropzone__or-row">
                <span>or</span>
                <button
                  type="button"
                  className="browse-pill"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Browse Files
                </button>
                <button
                  type="button"
                  className="browse-pill"
                  onClick={() => void handlePasteFromClipboard()}
                  disabled={isReadingClipboard}
                >
                  {isReadingClipboard ? 'Reading clipboard…' : 'Paste Image'}
                </button>
              </div>
              <p className="dropzone__hint">
                {utility.dropzoneHint ??
                  `${IMAGE_FORMAT_HINT} Paste with Ctrl+V / ⌘V. Processed locally — nothing is uploaded.`}
              </p>
            </>
          )}
        </div>

        {imageError && (
          <div className="ptv-alert ptv-alert--error" role="alert">
            <strong>Could not use this image</strong>
            <p>{imageError}</p>
          </div>
        )}

        {selectedFile && imageInfo && (
          <section className="ptv-control-panel s2t-ocr-panel-wrap" aria-label="Screenshot OCR">
            <div className="s2t-ocr-head">
              <div className="s2t-ocr-head__copy">
                <h2 className="s2t-section-title">
                  {hasRecognized ? 'Screenshot text & recognition' : 'Extract tasks from your screenshot'}
                </h2>
                <p className="ptv-privacy-note ptv-privacy-note--local">
                  {hasRecognized
                    ? 'Edit the recognised text if needed, then re-extract tasks. Running OCR again replaces the text and extracted tasks; manually added tasks are kept.'
                    : 'Uses Tesseract.js English OCR locally in your browser. On first run, the OCR engine and English data (a few MB) download from a CDN and are cached; your image never leaves this device.'}
                </p>
              </div>

              <div className="ptv-button-row">
                {isRecognizing ? (
                  <button type="button" className="btn-outline" onClick={handleCancelOcr}>
                    Cancel OCR
                  </button>
                ) : (
                  <button
                    type="button"
                    className={
                      hasRecognized ? 'btn-outline' : 'btn-primary workspace-action__btn'
                    }
                    onClick={() => void runOcr()}
                  >
                    {hasRecognized ? 'Read Screenshot Again' : utility.actionLabel}
                  </button>
                )}
              </div>
            </div>

            {isRecognizing && (
              <div className="ptv-progress-group" role="status" aria-live="polite">
                <div className="ptv-progress-meta">
                  <span>{ocrProgress?.message ?? 'Preparing local OCR…'}</span>
                  <span>{ocrProgress ? `${ocrProgress.percent}%` : ''}</span>
                </div>
                <div
                  className="ptv-progress"
                  role="progressbar"
                  aria-label="OCR progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ocrProgress?.percent ?? 0}
                >
                  <div
                    className="ptv-progress__bar"
                    style={{ width: `${ocrProgress?.percent ?? 0}%` }}
                  />
                </div>
              </div>
            )}

            {ocrError && (
              <div className="ptv-alert ptv-alert--error" role="alert">
                <strong>OCR could not finish</strong>
                <p>{ocrError}</p>
              </div>
            )}

            {ocrNotice && (
              <div className="ptv-alert ptv-alert--warn" role="status">
                {ocrNotice}
              </div>
            )}

            {hasRecognized && (
              <div className="s2t-ocr-panel">
                <div className="s2t-ocr-panel__head">
                  <h3 className="s2t-subtitle">Recognised text (editable)</h3>
                  <div className="ptv-stat-pills">
                    {ocrConfidence !== null && ocrConfidence > 0 && (
                      <span className="ptv-stat-pill">OCR confidence {ocrConfidence}%</span>
                    )}
                    <span className="ptv-stat-pill">English</span>
                  </div>
                </div>

                {!ocrText.trim() && !isRecognizing && (
                  <div className="ptv-alert ptv-alert--warn" role="status">
                    No readable text was detected. Try a clearer or tighter screenshot, or
                    type/paste the text below and choose Re-extract tasks from text.
                  </div>
                )}

                {lowConfidence && (
                  <div className="ptv-alert ptv-alert--warn" role="status">
                    OCR confidence is low ({ocrConfidence}%). Review or edit the text below
                    before relying on the extracted tasks.
                  </div>
                )}

                <label htmlFor="s2t-ocr-text" className="sr-only">
                  Recognised screenshot text
                </label>
                <textarea
                  id="s2t-ocr-text"
                  className="s2t-ocr-textarea"
                  value={ocrText}
                  onChange={(event) => setOcrText(event.target.value)}
                  placeholder="No text yet. Type or paste the screenshot text here, then re-extract tasks."
                  rows={9}
                  disabled={isRecognizing}
                  spellCheck={false}
                />

                <div className="s2t-ocr-panel__footer">
                  <span>
                    {ocrWordCount} {ocrWordCount === 1 ? 'word' : 'words'} · {ocrText.length}{' '}
                    characters
                  </span>
                  <div className="ptv-button-row">
                    {ocrText !== originalOcrText && (
                      <button
                        type="button"
                        className="btn-outline s2t-small-btn"
                        onClick={() => setOcrText(originalOcrText)}
                        disabled={isRecognizing}
                      >
                        Restore OCR text
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-primary s2t-small-btn"
                      onClick={handleReextract}
                      disabled={isRecognizing}
                    >
                      Re-extract tasks from text
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        <section className="results-panel" aria-labelledby="s2t-results-title">
          <div className="results-panel__header">
            <div className="ptv-results-heading">
              <h2 id="s2t-results-title" className="results-panel__title">
                {utility.resultsTitle}
              </h2>
              {tasks.length > 0 && (
                <div className="ptv-stat-pills">
                  <span className="ptv-stat-pill">
                    {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}
                  </span>
                  <span className="ptv-stat-pill">{completedCount} completed</span>
                  <span className="ptv-stat-pill">{remainingCount} open</span>
                </div>
              )}
            </div>

            <div className="results-panel__controls s2t-results-controls">
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void handleCopyAll()}
                disabled={tasks.length === 0}
                title={tasks.length > 0 ? 'Copy all tasks to clipboard' : 'Extract tasks first'}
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
                <span>
                  {copyState === 'copied'
                    ? 'Copied'
                    : copyState === 'error'
                      ? 'Copy failed'
                      : 'Copy all'}
                </span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={handleDownloadTxt}
                disabled={tasks.length === 0}
                title={tasks.length > 0 ? 'Download tasks as TXT' : 'Extract tasks first'}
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
              <button
                type="button"
                className="icon-action-btn"
                onClick={handleDownloadCsv}
                disabled={tasks.length === 0}
                title={tasks.length > 0 ? 'Download tasks as CSV' : 'Extract tasks first'}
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
                <span>Download CSV</span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void handleFileSelected(null)}
                disabled={!hasWorkspaceContent}
                title="Clear this screenshot and start over"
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
                  <path d="M4 12a8 8 0 1 0 2.35-5.65" />
                  <path d="M4 4v5h5" />
                </svg>
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div
            className={`results-panel__body${
              tasks.length > 0 ? ' results-panel__body--scroll s2t-results-body' : ''
            }`}
          >
            {tasks.length === 0 ? (
              <div className="s2t-empty">
                <p className="results-panel__placeholder">{resultsPlaceholder}</p>
                {manualAddForm}
              </div>
            ) : (
              <>
                <ul className="s2t-task-list">
                  {tasks.map((task, index) => {
                    const source = task.sourceText.trim()
                    const showSource =
                      task.origin !== 'manual' &&
                      source.length > 0 &&
                      source.toLowerCase() !== task.title.trim().toLowerCase()

                    return (
                      <li
                        key={task.id}
                        className={`s2t-task${task.completed ? ' s2t-task--done' : ''}`}
                      >
                        <div className="s2t-task__top">
                          <input
                            type="checkbox"
                            className="s2t-task__checkbox"
                            checked={task.completed}
                            onChange={(event) =>
                              updateTask(task.id, { completed: event.target.checked })
                            }
                            aria-label={`Mark "${
                              task.title.trim() || `task ${index + 1}`
                            }" as ${task.completed ? 'not completed' : 'completed'}`}
                          />
                          <input
                            type="text"
                            className="s2t-task__title"
                            value={task.title}
                            onChange={(event) =>
                              updateTask(task.id, { title: event.target.value })
                            }
                            aria-label={`Task ${index + 1} title`}
                            placeholder="Task title"
                            maxLength={300}
                          />
                          <button
                            type="button"
                            className="s2t-task__delete"
                            onClick={() => handleDeleteTask(task.id)}
                            aria-label={`Delete task ${index + 1}`}
                            title="Delete task"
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
                              <path d="M4 7h16" />
                              <path d="M9 7V4.5h6V7" />
                              <path d="M6.5 7 7.5 20h9L17.5 7" />
                              <path d="M10 11v5M14 11v5" />
                            </svg>
                          </button>
                        </div>

                        <div className="s2t-task__meta">
                          <label className="s2t-task__field">
                            <span className="s2t-task__label">Deadline</span>
                            <input
                              type="text"
                              className="s2t-task__input"
                              value={task.deadline}
                              onChange={(event) =>
                                updateTask(task.id, { deadline: event.target.value })
                              }
                              placeholder="No deadline"
                              maxLength={120}
                            />
                          </label>
                          <label className="s2t-task__field">
                            <span className="s2t-task__label">Priority</span>
                            <select
                              className="s2t-task__select"
                              value={task.priority}
                              onChange={(event) =>
                                updateTask(task.id, {
                                  priority: event.target.value as TaskPriority,
                                })
                              }
                            >
                              {TASK_PRIORITY_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {task.origin === 'manual' ? (
                          <p className="s2t-task__source">Added manually</p>
                        ) : (
                          showSource && (
                            <p className="s2t-task__source">
                              <span>From screenshot:</span> “{source}”
                            </p>
                          )
                        )}
                      </li>
                    )
                  })}
                </ul>
                {manualAddForm}
              </>
            )}
          </div>
        </section>

        <p className="ptv-footnote">
          <strong>Good to know:</strong> Image check, OCR, task extraction, and exports run
          locally in your browser — your image and text are never uploaded. On the first OCR
          run, the Tesseract.js engine and English language data (a few MB) are downloaded
          from a CDN and cached by your browser. OCR works best on clear, high-contrast
          screenshots with standard English text — handwriting and very low-resolution images
          are not reliably supported. Task extraction is conservative and leaves priority
          unspecified unless you set it, so review and edit results before sharing them.
        </p>
      </div>
    </div>
  )
}
