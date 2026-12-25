interface BrandMarkProps {
  variant?: 'home' | 'workspace'
}

export function BrandMark({ variant = 'home' }: BrandMarkProps) {
  const topColor = variant === 'workspace' ? '#ff9114' : '#ff7ab8'
  const leftColor = variant === 'workspace' ? '#f2a8f8' : '#ff89bd'

  return (
    <svg
      className="brand-mark"
      viewBox="0 0 58 48"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="17" cy="30" r="12" fill={leftColor} fillOpacity="0.82" />
      <circle cx="24" cy="18" r="12" fill={topColor} fillOpacity="0.86" />
      <circle cx="34" cy="30" r="11.5" fill="#ffd000" fillOpacity="0.92" />
      <circle cx="24" cy="24" r="5" fill="#f785b7" fillOpacity="0.35" />
    </svg>
  )
}
