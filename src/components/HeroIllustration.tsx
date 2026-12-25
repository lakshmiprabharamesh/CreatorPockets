export function HeroIllustration() {
  return (
    <svg
      className="hero-illustration"
      viewBox="0 0 600 410"
      fill="none"
      role="img"
      aria-label="Smiling pocket holding colorful image, video, and document cards"
    >
      {/* Sunny yellow dome peeking bottom-left */}
      <path d="M22 396 A102 102 0 0 1 206 396 Z" fill="#ffd000" />

      {/* Large soft pink organic blob */}
      <path
        d="M170 302 C125 220 158 106 254 68 C334 36 420 6 476 58 C532 110 538 220 492 292 C448 360 364 388 278 368 C222 356 196 346 170 302 Z"
        fill="#ffadd4"
      />

      {/* Smiling tangerine circle peeking top-right */}
      <circle cx="518" cy="112" r="88" fill="#ff9114" />
      <g
        transform="translate(472, 92) rotate(5)"
        stroke="#462350"
        strokeWidth="4.2"
        strokeLinecap="round"
        fill="none"
      >
        <path d="M12 10 C16 20 26 20 30 10" />
        <path d="M40 8 C44 18 54 18 58 8" />
        <path d="M6 26 C24 44 50 42 66 22" strokeWidth="4.6" />
      </g>

      {/* Playful yellow burst rays top-left of pocket */}
      <g stroke="#ffd000" strokeWidth="6" strokeLinecap="round">
        <line x1="164" y1="84" x2="184" y2="108" />
        <line x1="138" y1="108" x2="168" y2="122" />
        <line x1="146" y1="144" x2="174" y2="140" />
      </g>

      {/* Aqua image card peeking top-left */}
      <g transform="translate(242, 108) rotate(-5)">
        <rect
          x="0"
          y="0"
          width="112"
          height="100"
          rx="16"
          fill="#6ee2d8"
          stroke="#462350"
          strokeWidth="4.5"
        />
        <circle cx="28" cy="27" r="10.5" fill="#ffd000" />
        <path
          d="M6 72 L38 40 L62 63 L80 46 L106 72 L106 84 C106 91 100 97 93 97 L19 97 C12 97 6 91 6 84 Z"
          fill="#169891"
        />
        <path
          d="M36 42 L60 64 L80 47 L106 72 L106 84 C106 91 100 97 93 97 L48 97 Z"
          fill="#0f7c76"
          fillOpacity="0.45"
        />
      </g>

      {/* White document card peeking top-right */}
      <g transform="translate(362, 114) rotate(22)">
        <rect
          x="0"
          y="0"
          width="96"
          height="122"
          rx="16"
          fill="#ffffff"
          stroke="#8a42db"
          strokeWidth="4.5"
        />
        <line
          x1="20"
          y1="30"
          x2="74"
          y2="30"
          stroke="#a255f0"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <line
          x1="20"
          y1="52"
          x2="74"
          y2="52"
          stroke="#a255f0"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <line
          x1="20"
          y1="74"
          x2="58"
          y2="74"
          stroke="#a255f0"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
      </g>

      {/* Hot pink video card peeking front-left */}
      <g transform="translate(216, 174) rotate(-13)">
        <rect
          x="0"
          y="0"
          width="112"
          height="92"
          rx="18"
          fill="#ff78b4"
          stroke="#462350"
          strokeWidth="4.5"
        />
        <path
          d="M46 28 C46 25.5 48.8 24 51 25.4 L75 41.4 C77 42.7 77 45.8 75 47.1 L51 63.1 C48.8 64.5 46 63 46 60.5 Z"
          fill="#462350"
        />
      </g>

      {/* Cute smiling cream/peach pocket in front */}
      <g transform="translate(242, 214) rotate(-8)">
        {/* Soft shadow underneath pocket */}
        <path
          d="M16 40 L204 40 L198 118 C194 176 149 208 102 206 C53 204 16 168 15 112 Z"
          fill="#f2a7ca"
          fillOpacity="0.45"
          transform="translate(-4, 12)"
        />
        {/* Pocket main body */}
        <path
          d="M10 30 Q10 18 22 18 L188 18 Q200 18 200 30 L194 106 C190 164 146 198 98 196 C48 194 12 158 10 102 Z"
          fill="#fff1d8"
          stroke="#ffce44"
          strokeWidth="4"
        />
        {/* Subtle inner warm bottom crescent */}
        <path
          d="M16 112 C20 156 52 186 98 188 C144 190 182 158 188 112 C180 152 142 178 98 176 C54 174 26 150 16 112 Z"
          fill="#ffe0a3"
        />
        {/* Golden dashed stitch line */}
        <path
          d="M23 31 L187 31 L182 104 C178 154 140 182 99 180 C56 178 24 148 23 102 Z"
          fill="none"
          stroke="#ffca28"
          strokeWidth="3.5"
          strokeDasharray="11 9"
          strokeLinecap="round"
        />
        {/* Closed smiling eyes */}
        <g
          transform="translate(72, 92)"
          stroke="#462350"
          strokeWidth="3.8"
          strokeLinecap="round"
          fill="none"
        >
          <path d="M0 0 C4 14 20 14 24 0" />
          <path d="M36 -2 C40 12 56 12 60 -2" />
        </g>
      </g>

      {/* Playful checkerboard pixel cluster on bottom-right edge */}
      <g>
        <rect x="548" y="218" width="38" height="38" fill="#ffd000" />
        <rect x="510" y="256" width="38" height="38" fill="#ff82b5" />
        <rect x="548" y="256" width="38" height="38" fill="#f9efe5" />
        <rect x="472" y="294" width="38" height="38" fill="#78e2d8" />
        <rect x="510" y="294" width="38" height="38" fill="#f9efe5" />
        <rect x="548" y="294" width="38" height="38" fill="#edc0f9" />
        <rect x="434" y="332" width="38" height="38" fill="#ff89b8" />
        <rect x="472" y="332" width="38" height="38" fill="#f9efe5" />
        <rect x="510" y="332" width="38" height="38" fill="#ffd000" />
      </g>
    </svg>
  )
}
