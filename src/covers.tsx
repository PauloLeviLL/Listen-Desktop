import { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface AlbumArtProps {
  artworkUrl: string | null | undefined;
  alt: string;
  className?: string;
}

export function AlbumArt({ artworkUrl, alt, className = 'size-11 rounded-md' }: AlbumArtProps) {
  const normalizedUrl = artworkUrl || null;
  const [prevUrl, setPrevUrl] = useState<string | null>(normalizedUrl);
  const [src, setSrc] = useState<string | null>(normalizedUrl);
  const [failed, setFailed] = useState(false);

  if (prevUrl !== normalizedUrl) {
    setPrevUrl(normalizedUrl);
    setSrc(normalizedUrl);
    setFailed(false);
  }

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={`flex shrink-0 items-center justify-center border border-line bg-surface text-pale-slate ${className}`}
      >
        <Disc3 className="size-5 opacity-75" />
      </div>
    );
  }

  const isLetterboxedYtThumb = src.includes('i.ytimg.com/vi/') && src.includes('default.jpg');

  return (
    <div className={`relative shrink-0 overflow-hidden bg-surface ${className}`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => {
          if (!src.includes('hqdefault.jpg')) {
            const match = src.match(/\/vi\/([^/]+)\//);
            if (match?.[1]) {
              setSrc(`https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`);
              return;
            }
          }
          setFailed(true);
        }}
        className={`size-full object-cover ${isLetterboxedYtThumb ? 'scale-[1.34]' : ''}`}
      />
    </div>
  );
}