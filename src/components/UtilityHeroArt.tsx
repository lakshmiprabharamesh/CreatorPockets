import type { UtilitySlug } from '../types/utility'
import { UtilityIcon } from './UtilityIcon'

interface UtilityHeroArtProps {
  slug: UtilitySlug
  title: string
}

export function UtilityHeroArt({ slug, title }: UtilityHeroArtProps) {
  return (
    <svg
      className="workspace-hero-svg"
      viewBox="0 0 540 320"
      fill="none"
      role="img"
      aria-label={`${title} illustration`}
    >
      {/* Yellow dome peeking bottom-left */}
      <path d="M50 320 A96 96 0 0 1 242 320 Z" fill="#ffd000" />

      {/* Large soft pink organic blob */}
      <path
        d="M158 242 C136 164 176 74 260 44 C338 16 420 26 462 92 C504 158 482 246 410 282 C336 318 228 310 180 268 Z"
        fill="#ffadd4"
      />

      {/* Smiling tangerine circle peeking top-right */}
      <circle cx="468" cy="108" r="82" fill="#ff9114" />
      <g
        transform="translate(426, 88) rotate(5)"
        stroke="#462350"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      >
        <path d="M10 10 C14 20 24 20 28 10" />
        <path d="M36 8 C40 18 50 18 54 8" />
        <path d="M4 25 C22 42 46 40 62 20" strokeWidth="4.4" />
      </g>

      {/* Playful yellow burst rays top-left of main icon */}
      <g stroke="#ffd000" strokeWidth="5.5" strokeLinecap="round">
        <line x1="126" y1="54" x2="144" y2="78" />
        <line x1="102" y1="78" x2="130" y2="92" />
        <line x1="108" y1="112" x2="134" y2="108" />
      </g>

      {/* Centered large custom utility illustration */}
      <g transform="translate(88, 62) scale(2.85)">
        <svg x="0" y="0" width="112" height="78" viewBox="0 0 112 78" fill="none">
          <UtilityIcon slug={slug} showRays={false} />
        </svg>
      </g>

      {/* Floating checkerboard pixel cluster on bottom-right */}
      <g>
        <rect x="498" y="192" width="32" height="32" fill="#ffd000" />
        <rect x="466" y="224" width="32" height="32" fill="#ff82b5" />
        <rect x="498" y="224" width="32" height="32" fill="#f9efe5" />
        <rect x="434" y="256" width="32" height="32" fill="#78e2d8" />
        <rect x="466" y="256" width="32" height="32" fill="#f9efe5" />
        <rect x="498" y="256" width="32" height="32" fill="#edc0f9" />
        <rect x="402" y="288" width="32" height="32" fill="#ff89b8" />
        <rect x="434" y="288" width="32" height="32" fill="#f9efe5" />
        <rect x="466" y="288" width="32" height="32" fill="#ffd000" />
      </g>
    </svg>
  )
}
