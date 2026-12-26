interface ChatRetroBackgroundProps {
  isDark: boolean;
}

/**
 * Latar belakang gradien dengan lengkungan pelangi retro bertumpuk (oranye, pink, magenta, ungu)
 * berbasis SVG/CSS murni. Diletakkan di belakang kontainer scroll agar selalu diam saat pesan digulir.
 */
export function ChatRetroBackground({ isDark }: ChatRetroBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      className="lc-chat-canvas-bg pointer-events-none absolute inset-0 overflow-hidden select-none"
      data-testid="livechat-retro-bg"
      data-theme={isDark ? 'dark' : 'light'}
    >
      <svg
        viewBox="0 0 800 800"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full lc-retro-arches"
      >
        {/* Lengkungan utama bertumpuk di sisi bawah-tengah */}
        <g fill="none" strokeLinecap="round">
          <path
            d="M 40 830 A 380 380 0 0 1 800 830"
            stroke="#FF8A4C"
            strokeWidth="44"
          />
          <path
            d="M 96 830 A 324 324 0 0 1 744 830"
            stroke="#FF5FA2"
            strokeWidth="44"
          />
          <path
            d="M 152 830 A 268 268 0 0 1 688 830"
            stroke="#D92EC2"
            strokeWidth="44"
          />
          <path
            d="M 208 830 A 212 212 0 0 1 632 830"
            stroke="#8A2BE2"
            strokeWidth="44"
          />
        </g>

        {/* Lengkungan pendamping lembut di sisi kanan atas agar komposisi seimbang */}
        <g
          fill="none"
          strokeLinecap="round"
          opacity={isDark ? '0.6' : '0.45'}
          transform="translate(560, -130) rotate(18)"
        >
          <circle cx="180" cy="140" r="248" stroke="#FF8A4C" strokeWidth="24" />
          <circle cx="180" cy="140" r="212" stroke="#FF5FA2" strokeWidth="24" />
          <circle cx="180" cy="140" r="176" stroke="#D92EC2" strokeWidth="24" />
          <circle cx="180" cy="140" r="140" stroke="#8A2BE2" strokeWidth="24" />
        </g>
      </svg>

      {/* Lapisan scrim lembut agar teks di atas latar selalu nyaman dibaca */}
      <div className="lc-chat-canvas-scrim absolute inset-0" />
    </div>
  );
}
