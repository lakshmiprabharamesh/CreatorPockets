import type { UtilitySlug } from '../types/utility'

interface UtilityIconProps {
  slug: UtilitySlug
  className?: string
  showRays?: boolean
}

export function UtilityIcon({
  slug,
  className,
  showRays = true,
}: UtilityIconProps) {
  switch (slug) {
    case 'video-to-text':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#ffd000" strokeWidth="3.8" strokeLinecap="round">
              <line x1="80" y1="22" x2="86" y2="10" />
              <line x1="86" y1="27" x2="98" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(18, 12) rotate(-9)">
            {/* Top clapper arm */}
            <g transform="rotate(-11, 2, 22)">
              <rect
                x="0"
                y="7"
                width="58"
                height="13"
                rx="4"
                fill="#c28bf8"
                stroke="#462350"
                strokeWidth="3"
              />
              <path
                d="M11 8 L5 19 M26 8 L20 19 M41 8 L35 19 M54 8 L48 19"
                stroke="#ffffff"
                strokeWidth="4.5"
                strokeLinecap="square"
              />
              <rect
                x="0"
                y="7"
                width="58"
                height="13"
                rx="4"
                stroke="#462350"
                strokeWidth="3"
              />
            </g>
            {/* Body */}
            <rect
              x="2"
              y="22"
              width="58"
              height="40"
              rx="8"
              fill="#ffffff"
              stroke="#462350"
              strokeWidth="3"
            />
            <path
              d="M25 32.5 C25 30.8 26.8 29.8 28.2 30.6 L41 38.4 C42.4 39.2 42.4 41.2 41 42 L28.2 49.8 C26.8 50.6 25 49.6 25 47.9 Z"
              fill="#f85a6a"
            />
          </g>
        </svg>
      )

    case 'audio-to-text':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#ffd000" strokeWidth="3.8" strokeLinecap="round">
              <line x1="78" y1="22" x2="84" y2="9" />
              <line x1="85" y1="28" x2="96" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(29, 9)">
            <rect
              x="12"
              y="4"
              width="26"
              height="38"
              rx="13"
              fill="#ff8ec0"
              stroke="#462350"
              strokeWidth="3"
            />
            <path
              d="M5 31 C5 42.5 14 51 25 51 C36 51 45 42.5 45 31"
              stroke="#a84369"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <line
              x1="25"
              y1="51"
              x2="25"
              y2="61"
              stroke="#a84369"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <line
              x1="15"
              y1="61"
              x2="35"
              y2="61"
              stroke="#a84369"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      )

    case 'pdf-to-voice':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#5cd6cc" strokeWidth="3.8" strokeLinecap="round">
              <line x1="78" y1="22" x2="84" y2="9" />
              <line x1="85" y1="28" x2="97" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(26, 9)">
            <path
              d="M8 2 H34 L50 18 V56 C50 59.3 47.3 62 44 62 H8 C4.7 62 2 59.3 2 56 V8 C2 4.7 4.7 2 8 2 Z"
              fill="#ffffff"
              stroke="#462350"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M34 2 V14 C34 16.2 35.8 18 38 18 H50"
              fill="#f3e5f8"
              stroke="#462350"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <rect x="6" y="29" width="40" height="20" rx="5" fill="#f85a6a" />
            <text
              x="26"
              y="43.5"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontSize="12.5"
              fontWeight="700"
              letterSpacing="0.04em"
            >
              PDF
            </text>
          </g>
        </svg>
      )

    case 'pdf-to-quiz':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#ffd000" strokeWidth="3.8" strokeLinecap="round">
              <line x1="80" y1="22" x2="86" y2="10" />
              <line x1="86" y1="28" x2="98" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(22, 12) rotate(-9)">
            <rect
              x="2"
              y="2"
              width="50"
              height="56"
              rx="10"
              fill="#ffffff"
              stroke="#462350"
              strokeWidth="3"
            />
            {[16, 30, 44].map((y) => (
              <g key={y}>
                <path
                  d={`M11 ${y} L14.5 ${y + 3.5} L21 ${y - 3.5}`}
                  stroke="#9b4ae6"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line
                  x1="27"
                  y1={y}
                  x2="42"
                  y2={y}
                  stroke="#b466f7"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              </g>
            ))}
          </g>
        </svg>
      )

    case 'screenshot-to-tasks':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#5cd6cc" strokeWidth="3.8" strokeLinecap="round">
              <line x1="80" y1="22" x2="86" y2="10" />
              <line x1="86" y1="28" x2="98" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(24, 12)">
            {/* Four viewfinder corners */}
            <path
              d="M4 20 V11 C4 7.1 7.1 4 11 4 H20"
              stroke="#a255f0"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M40 4 H49 C52.9 4 56 7.1 56 11 V20"
              stroke="#a255f0"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M4 38 V47 C4 50.9 7.1 54 11 54 H20"
              stroke="#a255f0"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M40 54 H49 C52.9 54 56 50.9 56 47 V38"
              stroke="#a255f0"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {/* Glowing aqua camera lens center */}
            <circle
              cx="30"
              cy="29"
              r="11"
              fill="#7ee7de"
              stroke="#462350"
              strokeWidth="3"
            />
            <circle cx="26.5" cy="25.5" r="3" fill="#ffffff" fillOpacity="0.85" />
          </g>
        </svg>
      )

    case 'voice-to-notes':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          <g transform="translate(15, 9)">
            <rect
              x="12"
              y="4"
              width="25"
              height="36"
              rx="12.5"
              fill="#ff8ec0"
              stroke="#a84369"
              strokeWidth="3"
            />
            <path
              d="M5 30 C5 41.2 13.5 49.5 24.5 49.5 C35.5 49.5 44 41.2 44 30"
              stroke="#a84369"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              x1="24.5"
              y1="49.5"
              x2="24.5"
              y2="59"
              stroke="#a84369"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              x1="15"
              y1="59"
              x2="34"
              y2="59"
              stroke="#a84369"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Purple voice soundwave bars */}
            <g stroke="#a855f7" strokeWidth="4" strokeLinecap="round">
              <line x1="54" y1="22" x2="54" y2="38" />
              <line x1="62" y1="14" x2="62" y2="46" />
              <line x1="70" y1="20" x2="70" y2="40" />
              <line x1="78" y1="25" x2="78" y2="35" />
            </g>
          </g>
        </svg>
      )

    case 'text-to-notes':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          <g transform="translate(18, 12)">
            {/* Tilted note pad */}
            <g transform="rotate(-11, 28, 30)">
              <rect
                x="4"
                y="6"
                width="48"
                height="48"
                rx="9"
                fill="#ffffff"
                stroke="#462350"
                strokeWidth="3"
              />
              <line x1="14" y1="20" x2="40" y2="20" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
              <line x1="14" y1="31" x2="36" y2="31" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
              <line x1="14" y1="42" x2="30" y2="42" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
            </g>
            {/* Bright yellow pencil */}
            <g transform="translate(64, 4) rotate(36)">
              <rect
                x="0"
                y="8"
                width="14"
                height="32"
                rx="2"
                fill="#ffd000"
                stroke="#462350"
                strokeWidth="2.8"
              />
              <path
                d="M0 10 C0 5 3 2 7 2 C11 2 14 5 14 10 Z"
                fill="#ff8ec0"
                stroke="#462350"
                strokeWidth="2.8"
              />
              <path
                d="M0 40 L7 52 L14 40 Z"
                fill="#ffefcf"
                stroke="#462350"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              <path d="M4.8 48 L7 52 L9.2 48 Z" fill="#462350" />
            </g>
          </g>
        </svg>
      )

    case 'transcript-to-content':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#b670f2" strokeWidth="3.8" strokeLinecap="round">
              <line x1="78" y1="20" x2="84" y2="8" />
              <line x1="85" y1="26" x2="97" y2="16" />
              <line x1="88" y1="34" x2="100" y2="31" />
            </g>
          )}
          <g transform="translate(22, 11)">
            <rect
              x="2"
              y="2"
              width="48"
              height="54"
              rx="10"
              fill="#ffffff"
              stroke="#462350"
              strokeWidth="3"
            />
            <line x1="12" y1="18" x2="39" y2="18" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
            <line x1="12" y1="29" x2="35" y2="29" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
            <line x1="12" y1="40" x2="27" y2="40" stroke="#a855f7" strokeWidth="4" strokeLinecap="round" />
            {/* Overlapping purple play circle */}
            <circle
              cx="50"
              cy="44"
              r="14.5"
              fill="#b466f7"
              stroke="#462350"
              strokeWidth="3"
            />
            <path
              d="M46 37.8 C46 36.6 47.3 35.8 48.3 36.5 L57.5 42.7 C58.4 43.3 58.4 44.7 57.5 45.3 L48.3 51.5 C47.3 52.2 46 51.4 46 50.2 Z"
              fill="#ffffff"
            />
          </g>
        </svg>
      )

    case 'audio-to-subtitles':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#5cd6cc" strokeWidth="3.8" strokeLinecap="round">
              <line x1="80" y1="22" x2="86" y2="10" />
              <line x1="86" y1="28" x2="98" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(20, 12)">
            {/* Headphone arc */}
            <path
              d="M8 39 V28 C8 15.8 17.8 6 30 6 C42.2 6 52 15.8 52 28 V39"
              stroke="#462350"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M8 39 V28 C8 15.8 17.8 6 30 6 C42.2 6 52 15.8 52 28 V39"
              stroke="#6ee2d8"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* Ear cups */}
            <rect
              x="3"
              y="32"
              width="12"
              height="24"
              rx="6"
              fill="#6ee2d8"
              stroke="#462350"
              strokeWidth="3"
            />
            <rect
              x="45"
              y="32"
              width="12"
              height="24"
              rx="6"
              fill="#6ee2d8"
              stroke="#462350"
              strokeWidth="3"
            />
            {/* CC badge */}
            <rect
              x="30"
              y="30"
              width="38"
              height="25"
              rx="7"
              fill="#b466f7"
              stroke="#462350"
              strokeWidth="2.8"
            />
            <text
              x="49"
              y="47.5"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontSize="14"
              fontWeight="700"
              letterSpacing="0.03em"
            >
              CC
            </text>
          </g>
        </svg>
      )

    case 'lecture-to-notes':
      return (
        <svg viewBox="0 0 112 78" fill="none" className={className} aria-hidden="true">
          {showRays && (
            <g stroke="#ffd000" strokeWidth="3.8" strokeLinecap="round">
              <line x1="80" y1="22" x2="86" y2="10" />
              <line x1="86" y1="28" x2="98" y2="18" />
              <line x1="88" y1="36" x2="100" y2="33" />
            </g>
          )}
          <g transform="translate(18, 13)">
            {/* Cap base */}
            <path
              d="M16 34 V46 C16 51 25 56 35 56 C45 56 54 51 54 46 V34"
              fill="#ff85b8"
              stroke="#a84369"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {/* Diamond mortarboard */}
            <path
              d="M35 8 L67 24 L35 39 L3 24 Z"
              fill="#ffa2cb"
              stroke="#a84369"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {/* Tassel */}
            <path
              d="M54 30 V48"
              stroke="#ffca28"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <circle cx="54" cy="50" r="3.6" fill="#ffd000" stroke="#a84369" strokeWidth="2" />
          </g>
        </svg>
      )
  }
}
