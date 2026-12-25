import { useEffect, useState } from 'react'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { InfoModal, type InfoModalType } from './components/InfoModal'
import { SITE_META, getUtilityBySlug } from './data/utilities'
import { useSpaRoute } from './lib/router'
import { HomePage } from './pages/HomePage'
import { UtilityPage } from './pages/UtilityPage'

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
        {activeUtility ? (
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
