import type { ReactNode } from 'react';
import type { CoverKey } from './data.ts';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 240 240" className="size-full" aria-hidden="true">
      {children}
    </svg>
  );
}

// Capas abstratas e monocromáticas, desenhadas em SVG.
const COVERS: Record<CoverKey, ReactNode> = {
  infinito: (
    <Svg>
      <rect width="240" height="240" fill="#18181b" />
      <circle cx="156" cy="84" r="46" fill="#e4e4e7" fillOpacity="0.12" />
      <circle cx="156" cy="84" r="28" fill="#fafafa" fillOpacity="0.2" />
      <path d="M 0 175 Q 90 140 240 185 L 240 240 L 0 240 Z" fill="#09090b" />
      <text x="20" y="36" fill="#f4f4f5" fontSize="11" letterSpacing="3" opacity="0.75">
        JORGE VERCILLO
      </text>
      <text x="20" y="216" fill="#a1a1aa" fontSize="10" fontStyle="italic" fontFamily="Georgia, serif">
        Em tudo que é belo
      </text>
    </Svg>
  ),
  mix01: (
    <Svg>
      <rect width="240" height="240" fill="#141416" />
      <rect x="28" y="34" width="38" height="145" rx="2" fill="#27272a" />
      <rect x="76" y="24" width="38" height="155" rx="2" fill="#3f3f46" />
      <rect x="124" y="30" width="38" height="149" rx="2" fill="#52525b" />
      <rect x="172" y="38" width="38" height="141" rx="2" fill="#27272a" />
      <line x1="0" y1="179" x2="240" y2="179" stroke="#71717a" strokeWidth="1" />
    </Svg>
  ),
  mix02: (
    <Svg>
      <rect width="240" height="240" fill="#111113" />
      <polygon points="120,22 210,195 30,195" fill="none" stroke="#e4e4e7" strokeWidth="1.2" strokeOpacity="0.45" />
      <circle cx="120" cy="128" r="34" fill="#fafafa" fillOpacity="0.16" />
      <line x1="20" y1="70" x2="220" y2="165" stroke="#ffffff" strokeWidth="0.8" strokeOpacity="0.3" />
    </Svg>
  ),
  mix03: (
    <Svg>
      <rect width="240" height="240" fill="#0d0d0f" />
      <circle cx="120" cy="112" r="76" fill="none" stroke="#f4f4f5" strokeWidth="1.5" strokeOpacity="0.65" />
      <circle cx="120" cy="112" r="56" fill="#18181b" stroke="#71717a" strokeWidth="0.75" />
      <text x="120" y="108" textAnchor="middle" fill="#fafafa" fontSize="16" fontWeight="700" letterSpacing="1.5">
        BLACK
      </text>
      <text x="120" y="128" textAnchor="middle" fill="#d4d4d8" fontSize="15" fontWeight="700" letterSpacing="1.5">
        SABBATH
      </text>
    </Svg>
  ),
  mix04: (
    <Svg>
      <rect width="240" height="240" fill="#161618" />
      <circle cx="120" cy="110" r="64" fill="#27272a" />
      <path d="M 56 110 A 64 64 0 0 1 184 110" fill="#e4e4e7" fillOpacity="0.2" />
      <rect x="74" y="96" width="92" height="26" rx="13" fill="#09090b" stroke="#a1a1aa" strokeWidth="1" />
    </Svg>
  ),
  mix05: (
    <Svg>
      <rect width="240" height="240" fill="#121214" />
      {[40, 72, 104, 136, 168].map((y, i) => (
        <line
          key={y}
          x1="28"
          y1={y}
          x2="212"
          y2={y}
          stroke="#f4f4f5"
          strokeWidth={i === 2 ? 2 : 0.8}
          strokeOpacity={i === 2 ? 0.8 : 0.28}
        />
      ))}
    </Svg>
  ),
  diverDown: (
    <Svg>
      <rect width="240" height="240" fill="#1c1c1f" />
      <polygon points="0,0 56,0 240,184 240,240 184,240 0,56" fill="#f4f4f5" />
      <text x="224" y="26" textAnchor="end" fill="#e4e4e7" fontSize="11" fontWeight="700" letterSpacing="1.5">
        VAN HALEN
      </text>
      <text x="16" y="224" fill="#e4e4e7" fontSize="11" fontWeight="700" letterSpacing="1.5">
        DIVER DOWN
      </text>
    </Svg>
  ),
  rubberSoul: (
    <Svg>
      <rect width="240" height="240" fill="#141416" />
      <ellipse cx="120" cy="132" rx="74" ry="82" fill="#27272a" />
      <circle cx="95" cy="108" r="18" fill="#3f3f46" />
      <circle cx="145" cy="108" r="18" fill="#3f3f46" />
      <circle cx="92" cy="150" r="17" fill="#52525b" />
      <circle cx="148" cy="150" r="17" fill="#52525b" />
      <text x="20" y="36" fill="#f4f4f5" fontSize="16" fontWeight="700" letterSpacing="-0.5">
        RUBBER SOUL
      </text>
    </Svg>
  ),
  agentProvocateur: (
    <Svg>
      <rect width="240" height="240" fill="#0b0b0d" />
      <polygon points="48,195 108,45 132,45 72,195" fill="#f4f4f5" />
      <polygon points="108,45 132,45 192,195 168,195" fill="#71717a" />
      <rect x="74" y="132" width="92" height="18" fill="#e4e4e7" />
      <text x="120" y="28" textAnchor="middle" fill="#d4d4d8" fontSize="11" fontWeight="600" letterSpacing="3">
        FOREIGNER
      </text>
    </Svg>
  ),
  reckless: (
    <Svg>
      <rect width="240" height="240" fill="#1a1a1d" />
      <circle cx="122" cy="96" r="40" fill="#d4d4d8" fillOpacity="0.22" />
      <path d="M 62 225 C 62 162, 182 162, 182 225" fill="#09090b" />
      <text x="20" y="34" fill="#fafafa" fontSize="14" fontWeight="700" letterSpacing="1">
        BRYAN ADAMS
      </text>
      <text x="20" y="50" fill="#a1a1aa" fontSize="10" letterSpacing="2">
        RECKLESS
      </text>
    </Svg>
  ),
  withTheBeatles: (
    <Svg>
      <rect width="240" height="240" fill="#09090b" />
      {[
        [56, 76],
        [116, 76],
        [176, 76],
        [56, 152],
      ].map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="22" fill="#27272a" />
          <path d={`M ${cx} ${cy - 22} A 22 22 0 0 1 ${cx} ${cy + 22} Z`} fill="#e4e4e7" fillOpacity="0.85" />
        </g>
      ))}
      <text x="20" y="30" fill="#f4f4f5" fontSize="11" fontWeight="600" letterSpacing="1">
        with the beatles
      </text>
    </Svg>
  ),
  polyphia: (
    <Svg>
      <rect width="240" height="240" fill="#121215" />
      <circle cx="120" cy="120" r="68" fill="none" stroke="#e4e4e7" strokeWidth="1" strokeOpacity="0.5" />
      <polygon points="120,42 188,162 52,162" fill="none" stroke="#fafafa" strokeWidth="1.2" strokeOpacity="0.8" />
    </Svg>
  ),
};

interface AlbumArtProps {
  coverKey: CoverKey;
  /** Tamanho e arredondamento, ex.: "size-12 rounded-md". */
  className?: string;
}

export function AlbumArt({ coverKey, className = 'size-12 rounded-md' }: AlbumArtProps) {
  return (
    <span className={`relative block shrink-0 overflow-hidden border border-white/10 bg-panel ${className}`}>
      {COVERS[coverKey]}
    </span>
  );
}
