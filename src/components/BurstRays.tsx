interface BurstRaysProps {
  color?: string
  className?: string
  style?: React.CSSProperties
}

export function BurstRays({
  color = '#ffd000',
  className,
  style,
}: BurstRaysProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <line
        x1="11"
        y1="26"
        x2="18"
        y2="8"
        stroke={color}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <line
        x1="17"
        y1="29"
        x2="31"
        y2="16"
        stroke={color}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <line
        x1="20"
        y1="34"
        x2="34"
        y2="30"
        stroke={color}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
