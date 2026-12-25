interface CheckerboardBandProps {
  variant: 'header' | 'footer'
}

const COLORS = {
  cream: '#fff9f5',
  softCream: '#fbf2e8',
  pink: '#ff89b8',
  yellow: '#ffd100',
  aqua: '#7ae3da',
  lilac: '#efc1fa',
} as const

// Repeating 10-column pattern matching the reference pastel-saturated checkerboard rhythm
const HEADER_ROWS: (keyof typeof COLORS)[][] = [
  ['pink', 'cream', 'yellow', 'cream', 'pink', 'cream', 'lilac', 'cream', 'aqua', 'cream'],
  ['cream', 'lilac', 'cream', 'pink', 'cream', 'yellow', 'cream', 'aqua', 'cream', 'yellow'],
]

const FOOTER_ROWS: (keyof typeof COLORS)[][] = [
  ['lilac', 'softCream', 'pink', 'softCream', 'yellow', 'softCream', 'aqua', 'softCream', 'lilac', 'softCream'],
  ['softCream', 'aqua', 'softCream', 'yellow', 'softCream', 'pink', 'softCream', 'lilac', 'softCream', 'yellow'],
  ['pink', 'softCream', 'lilac', 'softCream', 'aqua', 'softCream', 'yellow', 'softCream', 'pink', 'softCream'],
]

export function CheckerboardBand({ variant }: CheckerboardBandProps) {
  const isHeader = variant === 'header'
  const tileSize = isHeader ? 34 : 58
  const rows = isHeader ? HEADER_ROWS : FOOTER_ROWS
  const patternId = isHeader ? 'cp-checker-header' : 'cp-checker-footer'
  const patternWidth = tileSize * rows[0].length
  const patternHeight = tileSize * rows.length

  return (
    <div
      className="checkerboard-strip"
      style={{
        height: isHeader
          ? 'calc(var(--checker-header-size) * 2)'
          : 'calc(var(--checker-footer-size) * 3)',
      }}
      aria-hidden="true"
    >
      <svg
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={patternId}
            width={patternWidth}
            height={patternHeight}
            patternUnits="userSpaceOnUse"
          >
            {rows.map((row, rowIndex) =>
              row.map((colorKey, colIndex) => (
                <rect
                  key={`${rowIndex}-${colIndex}`}
                  x={colIndex * tileSize}
                  y={rowIndex * tileSize}
                  width={tileSize + 0.5}
                  height={tileSize + 0.5}
                  fill={COLORS[colorKey]}
                />
              )),
            )}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  )
}
