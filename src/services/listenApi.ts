export interface CatalogTrack {
  provider: string;
  externalId: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string | null;
  streamUrl: string;
  isLocal?: boolean;
}

export type RepeatMode = 'off' | 'all' | 'one';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000';

export function getTrackKey(track: Pick<CatalogTrack, 'provider' | 'externalId'>): string {
  return `${track.provider}:${track.externalId}`;
}

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const safe = Math.floor(totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export async function getTrendingTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/catalog/trending`);
  if (!res.ok) throw new Error('Falha ao carregar faixas em alta');
  return res.json();
}

export async function searchCatalogTracks(query: string): Promise<CatalogTrack[]> {
  if (!query.trim()) return [];
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search?q=${encodeURIComponent(query.trim())}`,
  );
  if (!res.ok) throw new Error('Falha ao buscar músicas na Audius');
  return res.json();
}

export async function getLikedTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`);
  if (!res.ok) throw new Error('Falha ao carregar curtidas');
  return res.json();
}

export async function toggleLikeTrack(
  track: CatalogTrack,
): Promise<{ externalId: string; isLiked: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(track),
  });
  if (!res.ok) throw new Error('Falha ao atualizar curtida no banco');
  return res.json();
}