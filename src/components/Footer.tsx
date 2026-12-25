import { SITE_META } from '../data/utilities'
import { CheckerboardBand } from './CheckerboardBand'

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-colophon">
        {SITE_META.brand} · Open-source, browser-first creative utilities ·{' '}
        <a
          href={SITE_META.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          View source on GitHub
        </a>
      </div>
      <CheckerboardBand variant="footer" />
    </footer>
  )
}
