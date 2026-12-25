import { CATEGORIES } from '../data/utilities'
import type { CategoryId } from '../types/utility'

interface CategoryFiltersProps {
  activeCategory: CategoryId
  onSelect: (category: CategoryId) => void
}

function CategoryIcon({ id }: { id: CategoryId }) {
  switch (id) {
    case 'all':
      return null
    case 'pdf':
      return (
        <svg
          className="filter-pill__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
          <path d="M14 3v5h5" />
        </svg>
      )
    case 'video':
      return (
        <svg
          className="filter-pill__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polygon points="7 5 19 12 7 19 7 5" />
        </svg>
      )
    case 'audio':
      return (
        <svg
          className="filter-pill__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0" />
          <line x1="12" y1="18" x2="12" y2="21" />
        </svg>
      )
    case 'images':
      return (
        <svg
          className="filter-pill__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 15-4.5-4.5L7 20" />
        </svg>
      )
    case 'text':
      return (
        <svg
          className="filter-pill__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 6V4h14v2" />
          <line x1="12" y1="4" x2="12" y2="20" />
          <line x1="9" y1="20" x2="15" y2="20" />
        </svg>
      )
  }
}

export function CategoryFilters({
  activeCategory,
  onSelect,
}: CategoryFiltersProps) {
  return (
    <div
      className="filter-pills"
      role="group"
      aria-label="Filter tools by category"
    >
      {CATEGORIES.map((category) => {
        const isActive = category.id === activeCategory
        return (
          <button
            key={category.id}
            type="button"
            className={`filter-pill${isActive ? ' filter-pill--active' : ''}`}
            aria-pressed={isActive}
            onClick={() => onSelect(category.id)}
          >
            <CategoryIcon id={category.id} />
            <span>{category.label}</span>
          </button>
        )
      })}
    </div>
  )
}
