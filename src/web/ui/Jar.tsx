/** A glass jar that fills with coins. Each coin is worth ₹250, up to a full jar. */
export function Jar({ saved }: { saved: number }) {
  const coins = Math.min(30, Math.ceil(saved / 250));
  return (
    <svg
      className="jar"
      viewBox="0 0 240 280"
      role="img"
      aria-label={saved ? `A jar holding ₹${Math.round(saved).toLocaleString('en-IN')}` : 'An empty jar'}
    >
      <defs>
        <linearGradient id="glass" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".75" />
          <stop offset=".18" stopColor="#fff" stopOpacity=".18" />
          <stop offset=".8" stopColor="#fff" stopOpacity=".1" />
          <stop offset="1" stopColor="#fff" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="lid" x1="0" x2="1">
          <stop offset="0" stopColor="#8e0a3c" />
          <stop offset=".3" stopColor="#e63b77" />
          <stop offset=".55" stopColor="#c4155a" />
          <stop offset="1" stopColor="#7d0834" />
        </linearGradient>
        <linearGradient id="rim" x1="0" x2="1">
          <stop offset="0" stopColor="#b97700" />
          <stop offset=".35" stopColor="#ffe28a" />
          <stop offset=".7" stopColor="#f0a81c" />
          <stop offset="1" stopColor="#a56600" />
        </linearGradient>
        <radialGradient id="face" cx=".38" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff0b0" />
          <stop offset=".5" stopColor="#ffcf3d" />
          <stop offset="1" stopColor="#ee9f12" />
        </radialGradient>
        <clipPath id="inside">
          <path d="M52 60c-20 10-28 26-28 48v120c0 24 14 38 38 38h116c24 0 38-14 38-38V108c0-22-8-38-28-48z" />
        </clipPath>
      </defs>
      <ellipse cx="120" cy="268" rx="96" ry="9" fill="#5a3500" opacity=".28" />
      <path
        d="M52 60c-20 10-28 26-28 48v120c0 24 14 38 38 38h116c24 0 38-14 38-38V108c0-22-8-38-28-48z"
        fill="#fff"
        opacity=".28"
      />
      <g clipPath="url(#inside)">
        {Array.from({ length: coins }, (_, i) => {
          const row = Math.floor(i / 5),
            x = 56 + (i % 5) * 32 + (row % 2) * 9 - 4 + ((i * 7) % 5) - 2,
            y = 252 - row * 22 - (i % 2) * 6;
          return (
            <g className="coin" key={i} style={{ ['--i' as string]: i }}>
              <g transform={`rotate(${((i * 41) % 26) - 13} ${x} ${y})`}>
                <ellipse cx={x} cy={y + 6} rx="24" ry="12" fill="url(#rim)" />
                <ellipse cx={x} cy={y} rx="24" ry="12" fill="url(#face)" />
                <ellipse cx={x} cy={y} rx="17" ry="8" fill="none" stroke="#c98400" strokeWidth="1.500" opacity=".7" />
                <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="#8a5a00">
                  ₹
                </text>
              </g>
            </g>
          );
        })}
      </g>
      <path
        d="M52 60c-20 10-28 26-28 48v120c0 24 14 38 38 38h116c24 0 38-14 38-38V108c0-22-8-38-28-48z"
        fill="url(#glass)"
        stroke="#fff"
        strokeOpacity=".85"
        strokeWidth="3"
      />
      <path
        d="M40 112c0-14 4-22 12-28M39 128v84"
        stroke="#fff"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
        opacity=".85"
      />
      <path d="M202 206c0 22-6 34-20 40" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity=".5" />
      <rect x="44" y="46" width="152" height="16" rx="6" fill="#fff" opacity=".5" />
      <rect x="38" y="16" width="164" height="36" rx="11" fill="url(#lid)" />
      <rect x="38" y="16" width="164" height="9" rx="4.500" fill="#fff" opacity=".28" />
      {Array.from({ length: 20 }, (_, i) => (
        <rect key={i} x={45 + i * 7.9} y="28" width="2" height="22" fill="#5b0526" opacity=".28" />
      ))}
    </svg>
  );
}
