import { useState, type ReactNode } from 'react';

export type CoverKey =
  | 'infinito'
  | 'mix01'
  | 'mix02'
  | 'mix03'
  | 'mix04'
  | 'polyphia';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 240 240" className="size-full" aria-hidden="true">
      {children}
    </svg>
  );
}

const COVERS: Record<CoverKey, ReactNode> = {
  infinito: (
    <Svg>
      <rect width="240" height="240" fill="#18181b" />
      <circle cx="156" cy="84" r="46" fill="#e4e4e7" fillOpacity="0.12" />
      <circle cx="156" cy="84" r="28" fill="#fafafa" fillOpacity="0.2" />
      <path d="M 0 175 Q 90 140 240 185 L 240 240 L 0 240 Z" fill="#09090b" />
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
      <polygon
        points="120,22 210,195 30,195"
        fill="none"
        stroke="#e4e4e7"
        strokeWidth="1.2"
        strokeOpacity="0.45"
      />
      <circle cx="120" cy="128" r="34" fill="#fafafa" fillOpacity="0.16" />
    </Svg>
  ),
  mix03: (
    <Svg>
      <rect width="240" height="240" fill="#0d0d0f" />
      <circle
        cx="120"
        cy="112"
        r="76"
        fill="none"
        stroke="#f4f4f5"
        strokeWidth="1.5"
        strokeOpacity="0.65"
      />
      <circle cx="120" cy="112" r="56" fill="#18181b" stroke="#71717a" strokeWidth="0.75" />
    </Svg>
  ),
  mix04: (
    <Svg>
      <rect width="240" height="240" fill="#161618" />
      <circle cx="120" cy="110" r="64" fill="#27272a" />
      <path d="M 56 110 A 64 64 0 0 1 184 110" fill="#e4e4e7" fillOpacity="0.2" />
      <rect
        x="74"
        y="96"
        width="92"
        height="26"
        rx="13"
        fill="#09090b"
        stroke="#a1a1aa"
        strokeWidth="1"
      />
    </Svg>
  ),
  polyphia: (
    <Svg>
      <rect width="240" height="240" fill="#121215" />
      <circle
        cx="120"
        cy="120"
        r="68"
        fill="none"
        stroke="#e4e4e7"
        strokeWidth="1"
        strokeOpacity="0.5"
      />
      <polygon
        points="120,42 188,162 52,162"
        fill="none"
        stroke="#fafafa"
        strokeWidth="1.2"
        strokeOpacity="0.8"
      />
    </Svg>
  ),
};

interface AlbumArtProps {
  artworkUrl?: string | null;
  alt?: string;
  coverKey?: CoverKey;
  className?: string;
}

export function AlbumArt({
  artworkUrl,
  alt = '',
  coverKey = 'infinito',
  className = 'size-12 rounded-md',
}: AlbumArtProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(artworkUrl) && !imgFailed;

  return (
    <span
      className={`relative block shrink-0 overflow-hidden border border-white/10 bg-panel ${className}`}
    >
      {showImage ? (
        <img
          src={artworkUrl!}
          alt={alt}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        COVERS[coverKey]
      )}
    </span>
  );
}