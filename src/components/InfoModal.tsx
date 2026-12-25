import { useEffect, useRef } from 'react'
import { SITE_META } from '../data/utilities'

export type InfoModalType = 'about' | 'how-it-works' | null

interface InfoModalProps {
  modalType: InfoModalType
  onClose: () => void
}

export function InfoModal({ modalType, onClose }: InfoModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!modalType) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    closeButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      previouslyFocused?.focus()
    }
  }, [modalType, onClose])

  if (!modalType) return null

  const isAbout = modalType === 'about'

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-modal-title"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close dialog"
        >
          ×
        </button>

        <h2 id="info-modal-title" className="modal-title">
          {isAbout ? 'About CreatorPockets' : 'How it Works'}
        </h2>

        <div className="modal-body">
          {isAbout ? (
            <>
              <p>
                <strong>CreatorPockets</strong> is an open-source, browser-based
                toolkit designed to turn everyday creative and study tasks into
                lightweight, cheerful little utilities.
              </p>
              <p>
                Every tool lives in one calm workspace with its own shareable
                link — no accounts, no database, and no cluttered dashboards.
              </p>
              <p>
                This release focuses on the frontend experience. In-browser AI
                processing for all ten utilities is marked as{' '}
                <strong>coming soon</strong>, so nothing you stage is uploaded
                or sent to an external service.
              </p>
            </>
          ) : (
            <>
              <p>
                CreatorPockets keeps your workflow simple in three gentle steps:
              </p>
              <ol className="modal-steps">
                <li>
                  <strong>Pick a pocket tool</strong> from the grid, or filter
                  by PDF, Video, Audio, Images, or Text.
                </li>
                <li>
                  <strong>Stage your input</strong> inside the tool&apos;s
                  workspace — upload a file, paste text, or preview the voice
                  recorder.
                </li>
                <li>
                  <strong>Copy or download results</strong> once browser-based
                  processing launches. Right now, processing features are marked
                  as <strong>coming soon</strong>.
                </li>
              </ol>
              <p>
                No files leave your browser in this preview, and no fake results
                are generated.
              </p>
            </>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            Got it
          </button>
          <a
            href={SITE_META.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline"
          >
            GitHub Repo
          </a>
        </div>
      </div>
    </div>
  )
}
