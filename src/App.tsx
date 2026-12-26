import { Suspense, lazy, useEffect, useState } from 'react'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { InfoModal, type InfoModalType } from './components/InfoModal'
import { SITE_META, getUtilityBySlug } from './data/utilities'
import { useSpaRoute } from './lib/router'
import { HomePage } from './pages/HomePage'
import { UtilityPage } from './pages/UtilityPage'

const PdfToVoiceWorkspace = lazy(() =>
  import('./components/pdf-to-voice/PdfToVoiceWorkspace').then((mod) => ({
    default: mod.PdfToVoiceWorkspace,
  })),
)

const TranscriptionWorkspace = lazy(() =>
  import('./components/transcription/TranscriptionWorkspace').then((mod) => ({
    default: mod.TranscriptionWorkspace,
  })),
)

const ScreenshotToTasksWorkspace = lazy(() =>
  import('./components/screenshot-to-tasks/ScreenshotToTasksWorkspace').then((mod) => ({
    default: mod.ScreenshotToTasksWorkspace,
  })),
)

const VoiceToNotesWorkspace = lazy(() =>
  import('./components/voice-to-notes/VoiceToNotesWorkspace').then((mod) => ({
    default: mod.VoiceToNotesWorkspace,
  })),
)

// PDF to Quiz workspace is intentionally not mounted while the feature is marked Coming Soon.

function isTranscriptionSlug(
  slug: string,
): slug is 'video-to-text' | 'audio-to-text' | 'audio-to-subtitles' {
  return (
    slug === 'video-to-text' ||
    slug === 'audio-to-text' ||
    slug === 'audio-to-subtitles'
  )
}

export function App() {
  const { route, navigate } = useSpaRoute()
  const [modalType, setModalType] = useState<InfoModalType>(null)

  const activeUtility =
    route.kind === 'utility' ? getUtilityBySlug(route.slug) : undefined

  useEffect(() => {
    if (activeUtility) {
      document.title = `${activeUtility.title} — ${SITE_META.brand}`
    } else {
      document.title = `${SITE_META.brand} — ${SITE_META.tagline}`
    }
  }, [activeUtility])

  return (
    <div className="app-shell">
      <Header
        activeSection={activeUtility ? 'workspace' : 'tools'}
        onNavigate={navigate}
        onOpenAbout={() => setModalType('about')}
      />

      <main className="app-main">
        {activeUtility?.slug === 'pdf-to-voice' ? (
          <Suspense
            fallback={
              <div className="container workspace" aria-live="polite">
                <p className="results-panel__placeholder">
                  Loading PDF to Voice workspace…
                </p>
              </div>
            }
          >
            <PdfToVoiceWorkspace
              key={activeUtility.slug}
              utility={activeUtility}
              onNavigate={navigate}
            />
          </Suspense>
        ) : activeUtility && isTranscriptionSlug(activeUtility.slug) ? (
          <Suspense
            fallback={
              <div className="container workspace" aria-live="polite">
                <p className="results-panel__placeholder">
                  Loading {activeUtility.title} workspace…
                </p>
              </div>
            }
          >
            <TranscriptionWorkspace
              key={activeUtility.slug}
              utility={activeUtility}
              mode={activeUtility.slug}
              onNavigate={navigate}
            />
          </Suspense>
        ) : activeUtility?.slug === 'screenshot-to-tasks' ? (
          <Suspense
            fallback={
              <div className="container workspace" aria-live="polite">
                <p className="results-panel__placeholder">
                  Loading Screenshot to Tasks workspace…
                </p>
              </div>
            }
          >
            <ScreenshotToTasksWorkspace
              key={activeUtility.slug}
              utility={activeUtility}
              onNavigate={navigate}
            />
          </Suspense>
        ) : activeUtility?.slug === 'voice-to-notes' ? (
          <Suspense
            fallback={
              <div className="container workspace" aria-live="polite">
                <p className="results-panel__placeholder">
                  Loading Voice to Notes workspace...
                </p>
              </div>
            }
          >
            <VoiceToNotesWorkspace
              key={activeUtility.slug}
              utility={activeUtility}
              onNavigate={navigate}
            />
          </Suspense>
        ) : activeUtility ? (
          <UtilityPage
            key={activeUtility.slug}
            utility={activeUtility}
            onNavigate={navigate}
          />
        ) : (
          <HomePage
            onNavigate={navigate}
            onOpenHowItWorks={() => setModalType('how-it-works')}
          />
        )}
      </main>

      <Footer />

      <InfoModal modalType={modalType} onClose={() => setModalType(null)} />
    </div>
  )
}

export default App
