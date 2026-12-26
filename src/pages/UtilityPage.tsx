import { useState } from 'react'
import { UtilityHeroArt } from '../components/UtilityHeroArt'
import { WorkspaceInput } from '../components/WorkspaceInput'
import { WorkspaceResults } from '../components/WorkspaceResults'
import type { InputMode, UtilityConfig } from '../types/utility'

interface UtilityPageProps {
  utility: UtilityConfig
  onNavigate: (to: string) => void
}

export function UtilityPage({ utility, onNavigate }: UtilityPageProps) {
  const [activeMode, setActiveMode] = useState<InputMode>(
    utility.defaultInputMode,
  )
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [textValue, setTextValue] = useState('')
  const [showNotice, setShowNotice] = useState(false)
  const isComingSoon = utility.slug === 'pdf-to-quiz'

  const handleBackClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    onNavigate('/')
  }

  return (
    <div className="container workspace">
      <section className="workspace-hero">
        <div>
          <a href="/" className="back-link" onClick={handleBackClick}>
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
            <span className="status-pill__dot" aria-hidden="true" />
            <span>{isComingSoon ? 'Coming soon' : 'Processing coming soon'}</span>
          </span>
        </div>

        <div className="workspace-hero__art">
          <UtilityHeroArt slug={utility.slug} title={utility.title} />
        </div>
      </section>

      <div className="workspace-body">
        <WorkspaceInput
          utility={utility}
          activeMode={activeMode}
          onModeChange={(mode) => {
            setActiveMode(mode)
            setShowNotice(false)
          }}
          selectedFile={selectedFile}
          onSelectFile={(file) => {
            setSelectedFile(file)
            setShowNotice(false)
          }}
          textValue={textValue}
          onTextChange={(value) => {
            setTextValue(value)
            setShowNotice(false)
          }}
          onTriggerComingSoon={() => setShowNotice(true)}
        />

        <div className="workspace-action">
          <button
            type="button"
            className="btn-primary workspace-action__btn"
            disabled={isComingSoon}
            onClick={() => setShowNotice(true)}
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
            <span>{utility.actionLabel}</span>
          </button>

          {(showNotice || isComingSoon) && (
            <div className="coming-soon-notice" role="status" aria-live="polite">
              {utility.processingNote}
            </div>
          )}
        </div>

        <WorkspaceResults
          title={utility.resultsTitle}
          placeholder={utility.resultsPlaceholder}
          resultText=""
          downloadFilename={utility.downloadFilename}
        />
      </div>
    </div>
  )
}
