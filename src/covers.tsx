import { memo, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface AlbumArtProps {
  artworkUrl: string | null | undefined;
  alt: string;
  className?: string;
}

const failedArtworkUrls = new Set<string>();

export const AlbumArt = memo(function AlbumArt({
  artworkUrl,
  alt,
  className = 'size-11 rounded-md',
}: AlbumArtProps) {
  const normalizedUrl = artworkUrl || null;
  const [prevUrl, setPrevUrl] = useState<string | null>(normalizedUrl);
  const [src, setSrc] = useState<string | null>(() =>
    normalizedUrl && failedArtworkUrls.has(normalizedUrl) ? null : normalizedUrl,
  );
  const [failed, setFailed] = useState<boolean>(() =>
    Boolean(normalizedUrl && failedArtworkUrls.has(normalizedUrl)),
  );

  if (prevUrl !== normalizedUrl) {
    setPrevUrl(normalizedUrl);
    const alreadyFailed = Boolean(normalizedUrl && failedArtworkUrls.has(normalizedUrl));
    setSrc(alreadyFailed ? null : normalizedUrl);
    setFailed(alreadyFailed);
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
        decoding="async"
        onError={() => {
          if (!src.includes('hqdefault.jpg')) {
            const match = src.match(/\/vi\/([^/]+)\//);
            if (match?.[1]) {
              const fallbackUrl = `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`;
              if (!failedArtworkUrls.has(fallbackUrl)) {
                setSrc(fallbackUrl);
                return;
              }
            }
          }
          failedArtworkUrls.add(src);
          if (normalizedUrl) failedArtworkUrls.add(normalizedUrl);
          setFailed(true);
        }}
        className={`size-full object-cover ${isLetterboxedYtThumb ? 'scale-[1.34]' : ''}`}
      />
    </div>
  );
});