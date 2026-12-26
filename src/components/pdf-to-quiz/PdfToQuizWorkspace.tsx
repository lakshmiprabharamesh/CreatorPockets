import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { UtilityConfig } from '../../types/utility'
import { BurstRays } from '../BurstRays'
import { UtilityHeroArt } from '../UtilityHeroArt'
import {
  extractTextFromPdf,
  PdfExtractionError,
  type PdfExtractionResult,
} from '../../lib/pdfExtractor'
import { formatBytes } from '../../lib/wavEncoder'
import { generateQuickQuiz } from '../../lib/pdf-quiz/quickQuiz'
import {
  AI_MODEL_DOWNLOAD_NOTE,
  formatAiQuizError,
  isWebGpuSupported,
  runAiQuiz,
  terminateAiQuizWorker,
} from '../../lib/pdf-quiz/aiQuizClient'
import type {
  AiModelLoadProgress,
  AiGenerationProgress,
  QuestionType,
  QuizConfig,
  QuizDifficulty,
  QuizMode,
  QuizQuestion,
} from '../../lib/pdf-quiz/types'

interface PdfToQuizWorkspaceProps {
  utility: UtilityConfig
  onNavigate: (to: string) => void
}

interface QuizAnswerState {
  selected: string | null
  checked: boolean
}

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: 'multiple-choice', label: 'Multiple choice' },
  { value: 'true-false', label: 'True / false' },
  { value: 'mixed', label: 'Mixed' },
]

const DIFFICULTY_OPTIONS: Array<{ value: QuizDifficulty; label: string }> = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
]

const COUNT_OPTIONS: Array<5 | 10 | 15 | 20> = [5, 10, 15, 20]

function getBaseFilename(fileName: string | undefined): string {
  if (!fileName) return 'pdf-quiz'
  return fileName.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'pdf-quiz'
}

function formatQuizAsText(
  questions: QuizQuestion[],
  title: string,
  mode: QuizMode,
): string {
  const lines: string[] = []
  lines.push(`${title}`)
  lines.push(`Mode: ${mode === 'ai' ? 'AI Smart Quiz' : 'Quick Quiz'}`)
  lines.push(`Questions: ${questions.length}`)
  lines.push('')
  questions.forEach((q, i) => {
    lines.push(`Q${i + 1}. ${q.question}`)
    q.options.forEach((opt, idx) => {
      const label = String.fromCharCode(65 + idx)
      lines.push(`   ${label}. ${opt}`)
    })
    lines.push('')
  })
  lines.push('Answer Key')
  lines.push('----------')
  questions.forEach((q, i) => {
    lines.push(`Q${i + 1} Answer: ${q.correctAnswer}`)
    lines.push(`Explanation: ${q.explanation}`)
    lines.push(`Evidence: "${q.evidence}"`)
    lines.push('')
  })
  return lines.join('\n').trim() + '\n'
}

function scoreQuiz(questions: QuizQuestion[], answers: Record<string, QuizAnswerState>): number {
  let score = 0
  for (const q of questions) {
    if (answers[q.id]?.selected === q.correctAnswer) score += 1
  }
  return score
}

export function PdfToQuizWorkspace({ utility, onNavigate }: PdfToQuizWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const extractAbortRef = useRef<AbortController | null>(null)
  const aiAbortRef = useRef<AbortController | null>(null)
  const cancelledRef = useRef(false)

  const [isDragging, setIsDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractProgress, setExtractProgress] = useState<{ page: number; total: number } | null>(null)
  const [extraction, setExtraction] = useState<PdfExtractionResult | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const [mode, setMode] = useState<QuizMode>('quick')
  const [questionType, setQuestionType] = useState<QuestionType>('multiple-choice')
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('easy')
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15 | 20>(5)

  const [isGenerating, setIsGenerating] = useState(false)
  const [generationError, setGenerationError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, QuizAnswerState>>({})
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  const [webGpuAvailable, setWebGpuAvailable] = useState<boolean | null>(null)
  const [aiLoadProgress, setAiLoadProgress] = useState<AiModelLoadProgress | null>(null)
  const [aiGenProgress, setAiGenProgress] = useState<AiGenerationProgress | null>(null)
  const [aiDeviceInfo, setAiDeviceInfo] = useState<{ device: string; dtype: string } | null>(null)
  const [showAiDownloadConfirm, setShowAiDownloadConfirm] = useState(false)

  const config: QuizConfig = useMemo(
    () => ({ mode, questionType, difficulty, questionCount }),
    [mode, questionType, difficulty, questionCount],
  )

  useEffect(() => {
    return () => {
      extractAbortRef.current?.abort()
      aiAbortRef.current?.abort()
      terminateAiQuizWorker()
    }
  }, [])

  useEffect(() => {
    if (mode !== 'ai' || webGpuAvailable !== null) return
    let active = true
    void isWebGpuSupported().then((supported) => {
      if (active) setWebGpuAvailable(supported)
    })
    return () => {
      active = false
    }
  }, [mode, webGpuAvailable])

  const resetQuizState = useCallback((keepExtraction = true) => {
    setGenerationError(null)
    setWarnings([])
    setQuestions([])
    setAnswers({})
    setCurrentIndex(0)
    setIsSubmitted(false)
    setCopyState('idle')
    setAiLoadProgress(null)
    setAiGenProgress(null)
    if (!keepExtraction) {
      setExtraction(null)
    }
  }, [])

  const cancelActiveWork = useCallback(() => {
    cancelledRef.current = true
    extractAbortRef.current?.abort()
    extractAbortRef.current = null
    aiAbortRef.current?.abort()
    aiAbortRef.current = null
    terminateAiQuizWorker()
    setIsGenerating(false)
    setIsExtracting(false)
    setExtractProgress(null)
    setAiLoadProgress(null)
    setAiGenProgress(null)
  }, [])

  const handleFileSelected = useCallback(async (file: File | null) => {
    cancelActiveWork()
    cancelledRef.current = false
    setPdfError(null)
    resetQuizState(false)
    if (!file) {
      setSelectedFile(null)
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
      if (!controller.signal.aborted) setExtraction(result)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (error instanceof PdfExtractionError) setPdfError(error.message)
      else setPdfError(error instanceof Error ? error.message : 'Could not extract text from this PDF.')
    } finally {
      if (extractAbortRef.current === controller) extractAbortRef.current = null
      if (!controller.signal.aborted) {
        setIsExtracting(false)
        setExtractProgress(null)
      }
    }
  }, [cancelActiveWork, resetQuizState])

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) void handleFileSelected(dropped)
  }

  const startGeneration = useCallback(async (requestedMode: QuizMode) => {
    if (!extraction?.text || isGenerating) return
    cancelledRef.current = false
    setGenerationError(null)
    setWarnings([])
    setQuestions([])
    setAnswers({})
    setCurrentIndex(0)
    setIsSubmitted(false)
    setCopyState('idle')
    setAiLoadProgress(null)
    setAiGenProgress(null)

    if (requestedMode === 'quick') {
      setIsGenerating(true)
      try {
        const result = generateQuickQuiz(extraction.text, { ...config, mode: 'quick' })
        if (cancelledRef.current) return
        setWarnings(result.warnings)
        setQuestions(result.questions)
        if (result.questions.length === 0) {
          setGenerationError(result.warnings[0] ?? 'Could not generate a quiz from this PDF.')
        }
      } catch (error) {
        if (!cancelledRef.current) {
          setGenerationError(error instanceof Error ? error.message : 'Quick Quiz generation failed.')
        }
      } finally {
        if (!cancelledRef.current) setIsGenerating(false)
      }
      return
    }

    // AI mode
    setIsGenerating(true)
    const controller = new AbortController()
    aiAbortRef.current = controller
    try {
      const result = await runAiQuiz({
        config: { ...config, mode: 'ai' },
        sourceText: extraction.text,
        signal: controller.signal,
        onLoadProgress: (p) => setAiLoadProgress(p),
        onDeviceSelected: (device, dtype) => setAiDeviceInfo({ device, dtype }),
        onGenerateProgress: (p) => setAiGenProgress(p),
      })
      if (controller.signal.aborted || cancelledRef.current) return
      setQuestions(result.questions)
      const nextWarnings: string[] = []
      if (result.questions.length === 0) {
        nextWarnings.push('AI generation did not produce valid, source-grounded questions for this document.')
      } else if (result.questions.length < config.questionCount) {
        nextWarnings.push(`Only ${result.questions.length} valid AI questions passed source validation (requested ${config.questionCount}).`)
      }
      nextWarnings.push('AI questions were validated against extracted PDF text, but evidence matching does not guarantee factual correctness. Review before relying on results.')
      setWarnings(nextWarnings)
      if (result.questions.length === 0) {
        setGenerationError('No valid AI questions could be generated from this PDF.')
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setGenerationError('AI quiz generation was cancelled.')
      } else {
        setGenerationError(formatAiQuizError(error))
      }
    } finally {
      if (aiAbortRef.current === controller) aiAbortRef.current = null
      if (!cancelledRef.current) {
        setIsGenerating(false)
        setAiLoadProgress(null)
      }
    }
  }, [config, extraction, isGenerating])

  const handleGenerateClick = () => {
    if (!extraction?.text || isGenerating) return
    if (mode === 'ai') {
      setShowAiDownloadConfirm(true)
      return
    }
    void startGeneration('quick')
  }

  const confirmAiGeneration = () => {
    setShowAiDownloadConfirm(false)
    void startGeneration('ai')
  }

  const handleSelectAnswer = (questionId: string, option: string) => {
    if (isSubmitted) return
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { selected: option, checked: true },
    }))
  }

  const goToQuestion = (index: number) => {
    setCurrentIndex(Math.max(0, Math.min(index, questions.length - 1)))
  }

  const handleSubmit = () => {
    setIsSubmitted(true)
    setCurrentIndex(0)
  }

  const handleRetake = () => {
    setAnswers({})
    setCurrentIndex(0)
    setIsSubmitted(false)
    setCopyState('idle')
  }

  const handleGenerateNew = () => {
    void startGeneration(mode)
  }

  const handleCopyQuiz = async () => {
    if (questions.length === 0) return
    try {
      await navigator.clipboard.writeText(
        formatQuizAsText(questions, selectedFile?.name ?? utility.title, mode),
      )
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1800)
    } catch {
      setCopyState('error')
      window.setTimeout(() => setCopyState('idle'), 1800)
    }
  }

  const handleDownloadTxt = () => {
    if (questions.length === 0) return
    const content = formatQuizAsText(questions, selectedFile?.name ?? utility.title, mode)
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${getBaseFilename(selectedFile?.name)}-quiz.txt`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const currentQuestion = questions[currentIndex] ?? null
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined
  const answeredCount = questions.filter((q) => answers[q.id]?.selected).length
  const allAnswered = questions.length > 0 && answeredCount === questions.length
  const score = scoreQuiz(questions, answers)
  const percentScore = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0
  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a
            href="/"
            className="back-link"
            onClick={(event) => {
              event.preventDefault()
              cancelActiveWork()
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
            id="file-input-pdf-to-quiz"
            onChange={(event) => {
              const picked = event.target.files?.[0] ?? null
              void handleFileSelected(picked)
            }}
          />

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
            <BurstRays color="#ffd000" style={{ width: 30, height: 30, position: 'absolute', top: -8, right: -30 }} />
          </div>

          {selectedFile ? (
            <div className="staged-file" aria-live="polite">
              <span className="staged-file__name">{selectedFile.name}</span>
              <span className="staged-file__size">({formatBytes(selectedFile.size)})</span>
              <button type="button" className="staged-file__remove" onClick={() => void handleFileSelected(null)}>
                Remove
              </button>
            </div>
          ) : (
            <>
              <p className="dropzone__title">{utility.dropzoneLabel ?? 'Drop your PDF here'}</p>
              <div className="dropzone__or-row">
                <span>or</span>
                <button type="button" className="browse-pill" onClick={() => fileInputRef.current?.click()}>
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
                  ? 'Text extracted locally. Choose quiz settings below and generate your quiz.'
                  : 'Drop another PDF or click Remove to try again.'
                : 'Select a text-based PDF (.pdf). Processed 100% locally in your browser — nothing is uploaded.'}
          </p>

          {selectedFile && !isExtracting && (
            <button type="button" className="browse-pill dropzone__replace" onClick={() => fileInputRef.current?.click()}>
              Choose a different PDF
            </button>
          )}
        </div>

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

        {extraction && (
          <section className="ptv-section" aria-label="Quiz settings">
            <div className="ptv-mode-grid" role="tablist" aria-label="Quiz mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'quick'}
                className={`ptv-mode-card${mode === 'quick' ? ' ptv-mode-card--active' : ''}`}
                onClick={() => setMode('quick')}
                disabled={isGenerating}
              >
                <span className="ptv-mode-card__badge ptv-mode-card__badge--quick">Instant — No AI download</span>
                <span className="ptv-mode-card__title">Quick Quiz</span>
                <span className="ptv-mode-card__desc">
                  Deterministic, rule-based questions generated from your PDF text right away.
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                className={`ptv-mode-card${mode === 'ai' ? ' ptv-mode-card--active' : ''}`}
                onClick={() => setMode('ai')}
                disabled={isGenerating}
              >
                <span className="ptv-mode-card__badge ptv-mode-card__badge--kokoro">Optional AI — Model download</span>
                <span className="ptv-mode-card__title">AI Smart Quiz</span>
                <span className="ptv-mode-card__desc">
                  Uses a small local model in your browser for more natural questions. Source-validated before showing.
                </span>
              </button>
            </div>

            <div className="ptv-control-panel" aria-label="Quiz configuration">
              <div className="ptv-fields">
                <label className="ptv-field">
                  <span className="ptv-field__label">Question type</span>
                  <select className="ptv-select" value={questionType} disabled={isGenerating} onChange={(e) => setQuestionType(e.target.value as QuestionType)}>
                    {QUESTION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>

                <label className="ptv-field">
                  <span className="ptv-field__label">Difficulty</span>
                  <select className="ptv-select" value={difficulty} disabled={isGenerating} onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}>
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>

                <label className="ptv-field">
                  <span className="ptv-field__label">Number of questions</span>
                  <select className="ptv-select" value={questionCount} disabled={isGenerating} onChange={(e) => setQuestionCount(Number(e.target.value) as 5 | 10 | 15 | 20)}>
                    {COUNT_OPTIONS.map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                </label>
              </div>

              {mode === 'quick' ? (
                <p className="ptv-privacy-note ptv-privacy-note--local">
                  Quick Quiz runs fully on-device with deterministic rules. Difficulty is approximate (based on sentence selection and question style), not AI reasoning.
                </p>
              ) : (
                <p className="ptv-privacy-note">
                  AI Smart Quiz uses <strong>onnx-community/Qwen2.5-0.5B-Instruct</strong> locally in your browser.
                  {' '}First run downloads model files (about <strong>483 MB</strong> for WebGPU q4f16, or about <strong>512 MB</strong> for WASM q8; tokenizer/config files add a small amount).
                  {' '}Your PDF text stays local and is never uploaded.
                  {webGpuAvailable === false && ' WebGPU is unavailable here, so WASM fallback will be used (slower).'}
                  {aiDeviceInfo && <> Active engine: <strong>{aiDeviceInfo.device.toUpperCase()} · {aiDeviceInfo.dtype}</strong>.</>}
                </p>
              )}

              <div className="ptv-button-row">
                <button type="button" className="btn-primary workspace-action__btn" onClick={handleGenerateClick} disabled={isGenerating || isExtracting || !extraction}>
                  <span>{isGenerating ? 'Generating…' : questions.length > 0 ? 'Generate New Quiz' : utility.actionLabel}</span>
                </button>
                {isGenerating && (
                  <button type="button" className="btn-outline" onClick={cancelActiveWork}>Cancel</button>
                )}
              </div>

              {showAiDownloadConfirm && !isGenerating && (
                <div className="ptv-alert ptv-alert--warn" role="status">
                  <strong>AI model download required (first time)</strong>
                  <p>{AI_MODEL_DOWNLOAD_NOTE}</p>
                  <div className="ptv-button-row">
                    <button type="button" className="btn-primary" onClick={confirmAiGeneration}>Download model &amp; generate</button>
                    <button type="button" className="btn-outline" onClick={() => { setShowAiDownloadConfirm(false); setMode('quick'); }}>Use Quick Quiz instead</button>
                  </div>
                </div>
              )}

              {isGenerating && mode === 'ai' && aiLoadProgress && (
                <div className="ptv-progress-group" role="status" aria-live="polite">
                  <div className="ptv-progress-meta">
                    <span>{aiLoadProgress.message}</span>
                    {aiLoadProgress.percent !== null && <span>{aiLoadProgress.percent}%</span>}
                  </div>
                  <div className="ptv-progress">
                    <div
                      className={`ptv-progress__bar${aiLoadProgress.percent === null ? ' ptv-progress__bar--indeterminate' : ''}`}
                      style={{ width: aiLoadProgress.percent !== null ? `${aiLoadProgress.percent}%` : '35%' }}
                    />
                  </div>
                </div>
              )}

              {isGenerating && mode === 'ai' && aiGenProgress && (
                <div className="ptv-progress-group" role="status" aria-live="polite">
                  <div className="ptv-progress-meta">
                    <span>Generating batch {aiGenProgress.batchIndex} of {aiGenProgress.totalBatches}… ({aiGenProgress.acceptedCount} validated)</span>
                    <span>{aiGenProgress.percent}%</span>
                  </div>
                  <div className="ptv-progress">
                    <div className="ptv-progress__bar ptv-progress__bar--aqua" style={{ width: `${aiGenProgress.percent}%` }} />
                  </div>
                </div>
              )}

              {isGenerating && mode === 'quick' && (
                <div className="ptv-progress-group" role="status" aria-live="polite">
                  <div className="ptv-progress-meta"><span>Generating quiz locally from extracted text…</span></div>
                  <div className="ptv-progress"><div className="ptv-progress__bar ptv-progress__bar--indeterminate" style={{ width: '35%' }} /></div>
                </div>
              )}

              {generationError && (
                <div className="ptv-alert ptv-alert--error" role="alert">
                  <strong>Quiz generation issue</strong>
                  <p>{generationError}</p>
                  {mode === 'ai' && (
                    <button type="button" className="btn-outline ptv-inline-btn" onClick={() => { setMode('quick'); setGenerationError(null); }}>
                      Switch to Quick Quiz
                    </button>
                  )}
                </div>
              )}

              {warnings.length > 0 && (
                <div className="ptv-alert ptv-alert--warn" role="status">
                  {warnings.map((warning) => <p key={warning}>{warning}</p>)}
                </div>
              )}
            </div>
          </section>
        )}
        <section className="results-panel" aria-labelledby="quiz-results-title">
          <div className="results-panel__header">
            <div className="ptv-results-heading">
              <h2 id="quiz-results-title" className="results-panel__title">{utility.resultsTitle}</h2>
              {questions.length > 0 && (
                <div className="ptv-stat-pills">
                  <span className="ptv-stat-pill">{questions.length} {questions.length === 1 ? 'question' : 'questions'}</span>
                  <span className="ptv-stat-pill">{answeredCount}/{questions.length} answered</span>
                  {isSubmitted && <span className="ptv-stat-pill">Score: {score}/{questions.length} ({percentScore}%)</span>}
                </div>
              )}
            </div>

            <div className="results-panel__controls">
              <button type="button" className="icon-action-btn" onClick={() => void handleCopyQuiz()} disabled={questions.length === 0} title={questions.length > 0 ? 'Copy quiz to clipboard' : 'Generate a quiz first'}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="11" height="11" rx="2.5" />
                  <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
                </svg>
                <span>{copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Copy failed' : 'Copy Quiz'}</span>
              </button>
              <span className="results-divider" aria-hidden="true" />
              <button type="button" className="icon-action-btn" onClick={handleDownloadTxt} disabled={questions.length === 0} title={questions.length > 0 ? 'Download quiz as TXT' : 'Generate a quiz first'}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4v11" />
                  <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
                  <path d="M5 19h14" />
                </svg>
                <span>Download TXT</span>
              </button>
            </div>
          </div>

          <div className="results-panel__body results-panel__body--scroll">
            {questions.length === 0 ? (
              <p className="results-panel__placeholder">
                {isGenerating ? 'Generating your quiz…' : utility.resultsPlaceholder}
              </p>
            ) : !isSubmitted && currentQuestion ? (
              <div className="quiz-player" aria-live="polite">
                <div className="quiz-player__top">
                  <span className="ptv-stat-pill">Question {currentIndex + 1} of {questions.length}</span>
                  <div className="quiz-progress" aria-hidden="true">
                    <div className="quiz-progress__bar" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }} />
                  </div>
                </div>

                <div className="quiz-question-card">
                  <p className="quiz-question-card__meta">
                    {currentQuestion.type === 'true-false' ? 'True / False' : 'Multiple choice'}
                  </p>
                  <h3 className="quiz-question-card__question">{currentQuestion.question}</h3>

                  <div className="quiz-options" role="radiogroup" aria-label={`Answer choices for question ${currentIndex + 1}`}>
                    {currentQuestion.options.map((option, idx) => {
                      const selected = currentAnswer?.selected === option
                      const checked = Boolean(currentAnswer?.checked)
                      const isCorrect = option === currentQuestion.correctAnswer
                      let className = 'quiz-option'
                      if (selected) className += ' quiz-option--selected'
                      if (checked && isCorrect) className += ' quiz-option--correct'
                      if (checked && selected && !isCorrect) className += ' quiz-option--incorrect'
                      return (
                        <button
                          key={`${currentQuestion.id}-${idx}`}
                          type="button"
                          className={className}
                          onClick={() => handleSelectAnswer(currentQuestion.id, option)}
                          aria-pressed={selected}
                        >
                          <span className="quiz-option__label">{String.fromCharCode(65 + idx)}</span>
                          <span className="quiz-option__text">{option}</span>
                        </button>
                      )
                    })}
                  </div>

                  {currentAnswer?.checked && (
                    <div className={`quiz-feedback ${currentAnswer.selected === currentQuestion.correctAnswer ? 'quiz-feedback--correct' : 'quiz-feedback--incorrect'}`} role="status">
                      <p className="quiz-feedback__title">
                        {currentAnswer.selected === currentQuestion.correctAnswer ? 'Correct' : 'Not quite'}
                      </p>
                      <p><strong>Correct answer:</strong> {currentQuestion.correctAnswer}</p>
                      <p><strong>Why:</strong> {currentQuestion.explanation}</p>
                      <p className="quiz-feedback__evidence"><strong>Evidence from PDF:</strong> “{currentQuestion.evidence}”</p>
                    </div>
                  )}
                </div>

                <div className="ptv-button-row quiz-nav-row">
                  <button type="button" className="btn-outline" onClick={() => goToQuestion(currentIndex - 1)} disabled={currentIndex === 0}>Previous</button>
                  {currentIndex < questions.length - 1 ? (
                    <button type="button" className="btn-primary" onClick={() => goToQuestion(currentIndex + 1)}>Next</button>
                  ) : (
                    <button type="button" className="btn-primary" onClick={handleSubmit} disabled={!allAnswered} title={allAnswered ? 'Submit quiz' : 'Answer all questions to submit'}>
                      Submit Quiz
                    </button>
                  )}
                  <span className="ptv-chunk-status" aria-live="polite">
                    {allAnswered ? 'All questions answered' : `${questions.length - answeredCount} unanswered`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="quiz-results" aria-live="polite">
                <div className="quiz-score-card">
                  <p className="quiz-score-card__eyebrow">Quiz complete</p>
                  <h3 className="quiz-score-card__score">{score} / {questions.length}</h3>
                  <p className="quiz-score-card__percent">{percentScore}%</p>
                  <p className="quiz-score-card__summary">
                    {score === questions.length
                      ? 'Perfect score. Every answer matched the generated key.'
                      : `You got ${score} out of ${questions.length} correct. Review the explanations below.`}
                  </p>
                  <div className="ptv-button-row" style={{ justifyContent: 'center' }}>
                    <button type="button" className="btn-primary" onClick={handleRetake}>Retake Quiz</button>
                    <button type="button" className="btn-outline" onClick={handleGenerateNew} disabled={isGenerating}>Generate New Quiz</button>
                  </div>
                </div>

                <div className="quiz-review-list">
                  {questions.map((q, index) => {
                    const answer = answers[q.id]?.selected ?? null
                    const correct = answer === q.correctAnswer
                    return (
                      <article key={q.id} className={`quiz-review-item ${correct ? 'quiz-review-item--correct' : 'quiz-review-item--incorrect'}`}>
                        <p className="quiz-review-item__meta">Question {index + 1} · {correct ? 'Correct' : 'Incorrect'}</p>
                        <h4 className="quiz-review-item__question">{q.question}</h4>
                        <p><strong>Your answer:</strong> {answer ?? 'No answer'}</p>
                        <p><strong>Correct answer:</strong> {q.correctAnswer}</p>
                        <p><strong>Why:</strong> {q.explanation}</p>
                        <p className="quiz-feedback__evidence"><strong>Evidence from PDF:</strong> “{q.evidence}”</p>
                      </article>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        <p className="ptv-footnote">
          <strong>Good to know:</strong> PDF text extraction and quiz generation run locally in your browser. Scanned/image-only PDFs need OCR and are not supported. Quick Quiz uses deterministic rules (approximate difficulty). AI Smart Quiz validates output against extracted PDF text, but evidence matching does not guarantee factual correctness. For very large PDFs, generation may be slower or memory-limited.
        </p>
      </div>
    </div>
  )
}
