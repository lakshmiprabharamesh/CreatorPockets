import { useState } from 'react'

interface WorkspaceResultsProps {
  title: string
  placeholder: string
  resultText: string
  downloadFilename: string
}

export function WorkspaceResults({
  title,
  placeholder,
  resultText,
  downloadFilename,
}: WorkspaceResultsProps) {
  const [copied, setCopied] = useState(false)
  const hasResult = resultText.trim().length > 0

  const handleCopy = async () => {
    if (!hasResult) return
    try {
      await navigator.clipboard.writeText(resultText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleDownload = () => {
    if (!hasResult) return
    const blob = new Blob([resultText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = downloadFilename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="results-panel" aria-labelledby="results-panel-title">
      <div className="results-panel__header">
        <h2 id="results-panel-title" className="results-panel__title">
          {title}
        </h2>

        <div className="results-panel__controls">
          <button
            type="button"
            className="icon-action-btn"
            onClick={handleCopy}
            disabled={!hasResult}
            title={
              hasResult
                ? 'Copy result to clipboard'
                : 'Available once results are generated'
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
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <span className="results-divider" aria-hidden="true" />

          <button
            type="button"
            className="icon-action-btn"
            onClick={handleDownload}
            disabled={!hasResult}
            title={
              hasResult
                ? 'Download result'
                : 'Available once results are generated'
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
            <span>Download</span>
          </button>
        </div>
      </div>

      <div className="results-panel__body">
        {hasResult ? (
          <p className="results-panel__content">{resultText}</p>
        ) : (
          <p className="results-panel__placeholder">{placeholder}</p>
        )}
      </div>
    </section>
  )
}
