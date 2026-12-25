import { getUtilityPath } from '../data/utilities'
import type { UtilityConfig } from '../types/utility'
import { UtilityIcon } from './UtilityIcon'

interface UtilityGridProps {
  utilities: UtilityConfig[]
  onNavigate: (to: string) => void
  onResetFilters: () => void
}

export function UtilityGrid({
  utilities,
  onNavigate,
  onResetFilters,
}: UtilityGridProps) {
  if (utilities.length === 0) {
    return (
      <div className="empty-state" role="status" aria-live="polite">
        <h3 className="empty-state__title">No matching tools yet</h3>
        <p className="empty-state__text">
          Try a different keyword or switch back to all categories.
        </p>
        <button type="button" className="btn-outline" onClick={onResetFilters}>
          Show all tools
        </button>
      </div>
    )
  }

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        Showing {utilities.length}{' '}
        {utilities.length === 1 ? 'utility' : 'utilities'}.
      </p>
      <ul className="utility-grid">
        {utilities.map((utility) => {
          const href = getUtilityPath(utility.slug)
          return (
            <li key={utility.slug}>
              <a
                href={href}
                className="utility-item"
                onClick={(event) => {
                  event.preventDefault()
                  onNavigate(href)
                }}
              >
                <span className="utility-item__icon-wrap">
                  <UtilityIcon
                    slug={utility.slug}
                    className="utility-item__svg"
                  />
                </span>
                <span className="utility-item__title">{utility.title}</span>
                <span className="utility-item__desc">
                  {utility.shortDescription}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
    </>
  )
}
