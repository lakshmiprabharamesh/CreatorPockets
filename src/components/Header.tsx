import { SITE_META } from '../data/utilities'
import { BrandMark } from './BrandMark'
import { CheckerboardBand } from './CheckerboardBand'

interface HeaderProps {
  activeSection: 'tools' | 'workspace'
  onNavigate: (to: string) => void
  onOpenAbout: () => void
}

export function Header({
  activeSection,
  onNavigate,
  onOpenAbout,
}: HeaderProps) {
  const handleHomeClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    onNavigate('/')
  }

  const handleToolsClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    if (activeSection === 'tools') {
      document
        .getElementById('tools-section')
        ?.scrollIntoView({ behavior: 'smooth' })
    } else {
      onNavigate('/#tools-section')
    }
  }

  return (
    <header className="site-header">
      <CheckerboardBand variant="header" />
      <div className="container site-header__inner">
        <a
          href="/"
          className="brand-link"
          onClick={handleHomeClick}
          aria-label="CreatorPockets home"
        >
          <BrandMark
            variant={activeSection === 'workspace' ? 'workspace' : 'home'}
          />
          <span className="brand-wordmark">{SITE_META.brand}</span>
        </a>

        <nav className="site-nav" aria-label="Main navigation">
          <a
            href="/#tools-section"
            className="nav-link nav-link--active"
            onClick={handleToolsClick}
          >
            Tools
          </a>
          <button type="button" className="nav-link" onClick={onOpenAbout}>
            About
          </button>
          <a
            href={SITE_META.githubUrl}
            className="nav-link"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg
              className="nav-github-icon"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.59 2 12.253c0 4.53 2.865 8.374 6.839 9.73.5.095.682-.222.682-.493 0-.244-.009-.89-.014-1.747-2.782.62-3.369-1.372-3.369-1.372-.455-1.183-1.11-1.498-1.11-1.498-.908-.636.069-.623.069-.623 1.004.072 1.532 1.055 1.532 1.055.892 1.564 2.341 1.112 2.91.85.091-.66.35-1.112.636-1.368-2.221-.259-4.555-1.137-4.555-5.062 0-1.118.39-2.032 1.029-2.748-.103-.26-.446-1.303.098-2.716 0 0 .84-.275 2.75 1.05A9.36 9.36 0 0 1 12 6.844a9.36 9.36 0 0 1 2.504.345c1.909-1.325 2.747-1.05 2.747-1.05.546 1.413.203 2.456.1 2.716.64.716 1.028 1.63 1.028 2.748 0 3.935-2.338 4.8-4.566 5.054.359.316.678.94.678 1.895 0 1.368-.012 2.472-.012 2.808 0 .273.18.592.688.492C19.138 20.623 22 16.78 22 12.253 22 6.59 17.523 2 12 2Z" />
            </svg>
            GitHub
          </a>
        </nav>
      </div>
    </header>
  )
}
