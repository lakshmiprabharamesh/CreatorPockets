import { useMemo, useState } from 'react'
import { SITE_META, UTILITIES } from '../data/utilities'
import type { CategoryId } from '../types/utility'
import { CategoryFilters } from '../components/CategoryFilters'
import { HeroIllustration } from '../components/HeroIllustration'
import { SearchBar } from '../components/SearchBar'
import { UtilityGrid } from '../components/UtilityGrid'

interface HomePageProps {
  onNavigate: (to: string) => void
  onOpenHowItWorks: () => void
}

export function HomePage({ onNavigate, onOpenHowItWorks }: HomePageProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<CategoryId>('all')

  const filteredUtilities = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return UTILITIES.filter((utility) => {
      const matchesCategory =
        activeCategory === 'all' || utility.categories.includes(activeCategory)
      if (!matchesCategory) return false
      if (!query) return true
      return (
        utility.title.toLowerCase().includes(query) ||
        utility.shortDescription.toLowerCase().includes(query) ||
        utility.categories.some((category) => category.includes(query)) ||
        utility.keywords.some((keyword) => keyword.toLowerCase().includes(query))
      )
    })
  }, [searchQuery, activeCategory])

  const handleExploreClick = () => {
    document
      .getElementById('tools-section')
      ?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div className="container">
      <section className="hero" aria-label="Introduction">
        <div className="hero__grid">
          <div className="hero__copy">
            <div className="eyebrow-row">
              <span className="eyebrow-text">{SITE_META.eyebrow}</span>
              <span className="eyebrow-line" aria-hidden="true" />
            </div>

            <h1 className="hero__title">
              Little tools.
              <br />
              Big{' '}
              <span className="hero__title-accent">
                possibilities.
                <svg
                  className="hero__underline"
                  viewBox="0 0 360 20"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4 15 C92 4 218 3 356 12"
                    stroke="#ffa1ce"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>

            <p className="hero__subtitle">{SITE_META.subtitle}</p>

            <div className="hero__actions">
              <button
                type="button"
                className="btn-primary"
                onClick={handleExploreClick}
              >
                <span>Explore Tools</span>
                <span aria-hidden="true">→</span>
              </button>

              <button
                type="button"
                className="btn-outline"
                onClick={onOpenHowItWorks}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9.5" />
                  <polygon points="10 8.6 15.6 12 10 15.4 10 8.6" />
                </svg>
                <span>How it Works</span>
              </button>
            </div>
          </div>

          <div className="hero__art">
            <HeroIllustration />
          </div>
        </div>
      </section>

      <section
        id="tools-section"
        className="tools-section"
        aria-label="Creative utilities"
      >
        <SearchBar value={searchQuery} onChange={setSearchQuery} />
        <CategoryFilters
          activeCategory={activeCategory}
          onSelect={setActiveCategory}
        />
        <UtilityGrid
          utilities={filteredUtilities}
          onNavigate={onNavigate}
          onResetFilters={() => {
            setSearchQuery('')
            setActiveCategory('all')
          }}
        />
      </section>
    </div>
  )
}
