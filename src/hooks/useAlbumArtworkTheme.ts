import { useEffect, useState } from 'react';
import {
  AlbumArtworkThemeRequestGuard,
  createAlbumArtworkTheme,
  DEFAULT_ALBUM_ARTWORK_THEME,
  extractArtworkColorSamples,
  selectVibrantColor,
  type AlbumArtworkTheme,
} from '../utils/albumArtworkTheme.ts';

const themeCache = new Map<string, AlbumArtworkTheme | null>();
const pendingThemes = new Map<string, Promise<AlbumArtworkTheme | null>>();

function extractThemeFromArtwork(url: string): Promise<AlbumArtworkTheme | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 48;
        canvas.height = 48;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const base = selectVibrantColor(extractArtworkColorSamples(pixels));
        resolve(base ? createAlbumArtworkTheme(base) : DEFAULT_ALBUM_ARTWORK_THEME);
      } catch {
        // Canvas can be unreadable for external images that do not allow CORS.
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function getArtworkTheme(url: string): Promise<AlbumArtworkTheme | null> {
  if (themeCache.has(url)) return Promise.resolve(themeCache.get(url) ?? null);

  const pending = pendingThemes.get(url);
  if (pending) return pending;

  const request = extractThemeFromArtwork(url)
    .catch(() => null)
    .then((theme) => {
      themeCache.set(url, theme);
      return theme;
    })
    .finally(() => pendingThemes.delete(url));
  pendingThemes.set(url, request);
  return request;
}

export function useAlbumArtworkTheme(
  trackKey: string | null,
  artworkUrl: string | null | undefined,
): AlbumArtworkTheme {
  const [theme, setTheme] = useState(DEFAULT_ALBUM_ARTWORK_THEME);
  const [guard] = useState(() => new AlbumArtworkThemeRequestGuard());

  useEffect(() => {
    const requestVersion = guard.start();
    const url = artworkUrl?.trim() || null;
    if (!trackKey || !url) {
      return () => guard.cancel(requestVersion);
    }

    void getArtworkTheme(url).then((nextTheme) => {
      if (nextTheme && guard.isCurrent(requestVersion)) setTheme(nextTheme);
    });
    return () => guard.cancel(requestVersion);
  }, [artworkUrl, guard, trackKey]);

  return trackKey && artworkUrl?.trim() ? theme : DEFAULT_ALBUM_ARTWORK_THEME;
}
