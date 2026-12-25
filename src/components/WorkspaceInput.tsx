import { useRef, useState } from 'react'
import type { InputMode, UtilityConfig } from '../types/utility'
import { BurstRays } from './BurstRays'

interface WorkspaceInputProps {
  utility: UtilityConfig
  activeMode: InputMode
  onModeChange: (mode: InputMode) => void
  selectedFile: File | null
  onSelectFile: (file: File | null) => void
  textValue: string
  onTextChange: (value: string) => void
  onTriggerComingSoon: () => void
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

const MODE_LABELS: Record<InputMode, string> = {
  file: 'Upload file',
  text: 'Paste text',
  recording: 'Record voice',
}

export function WorkspaceInput({
  utility,
  activeMode,
  onModeChange,
  selectedFile,
  onSelectFile,
  textValue,
  onTextChange,
  onTriggerComingSoon,
}: WorkspaceInputProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const droppedFile = event.dataTransfer.files?.[0]
    if (droppedFile) {
      onSelectFile(droppedFile)
    }
  }

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null
    onSelectFile(picked)
  }

  const wordCount = textValue.trim()
    ? textValue.trim().split(/\s+/).length
    : 0

  return (
    <>
      {utility.inputModes.length > 1 && (
        <div
          className="mode-tabs"
          role="tablist"
          aria-label="Choose input method"
        >
          {utility.inputModes.map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={activeMode === mode}
              className={`mode-tab${activeMode === mode ? ' mode-tab--active' : ''}`}
              onClick={() => onModeChange(mode)}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      )}

      {activeMode === 'file' && (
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
            className="sr-only"
            id={`file-input-${utility.slug}`}
            onChange={handleFileInput}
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
                ({formatFileSize(selectedFile.size)})
              </span>
              <button
                type="button"
                className="staged-file__remove"
                onClick={() => {
                  onSelectFile(null)
                  if (fileInputRef.current) fileInputRef.current.value = ''
                }}
              >
                Remove
              </button>
            </div>
          ) : (
            <>
              <p className="dropzone__title">
                {utility.dropzoneLabel ?? 'Drop your file here'}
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

          <p className="dropzone__hint">
            {selectedFile
              ? 'File selected locally for preview only — it is not uploaded. Processing is coming soon.'
              : utility.dropzoneHint}
          </p>
        </div>
      )}

      {activeMode === 'text' && (
        <div className="text-input-panel">
          <label htmlFor={`text-input-${utility.slug}`} className="sr-only">
            {utility.title} text input
          </label>
          <textarea
            id={`text-input-${utility.slug}`}
            className="text-input-panel__textarea"
            placeholder={utility.textPlaceholder}
            value={textValue}
            onChange={(event) => onTextChange(event.target.value)}
          />
          <div className="text-input-panel__footer">
            <span>
              {wordCount} {wordCount === 1 ? 'word' : 'words'} ·{' '}
              {textValue.length} characters
            </span>
            {textValue && (
              <button
                type="button"
                className="staged-file__remove"
                onClick={() => onTextChange('')}
              >
                Clear text
              </button>
            )}
          </div>
        </div>
      )}

      {activeMode === 'recording' && (
        <div className="dropzone">
          <button
            type="button"
            className="record-btn"
            onClick={onTriggerComingSoon}
            aria-label="Start recording (coming soon)"
          >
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
          </button>
          <p className="dropzone__title">Voice recording is coming soon</p>
          <p className="dropzone__hint">
            Microphone capture and automatic note organisation are not enabled
            yet. You can switch to &ldquo;Upload file&rdquo; above to preview
            staging an audio file locally.
          </p>
        </div>
      )}
    </>
  )
}
