import { BurstRays } from './BurstRays'

interface SearchBarProps {
  value: string
  onChange: (value: string) => void
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  return (
    <div className="search-wrap">
      <div className="search-bar" role="search">
        <svg
          className="search-bar__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.2" y2="16.2" />
        </svg>

        <label htmlFor="tool-search" className="sr-only">
          Search utilities
        </label>
        <input
          id="tool-search"
          type="search"
          className="search-bar__input"
          placeholder="Find a tool..."
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
        />

        {value && (
          <button
            type="button"
            className="search-bar__clear"
            onClick={() => onChange('')}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
      </div>

      <BurstRays color="#ffd000" className="search-rays" />
    </div>
  )
}
