import type { CatalogTrack, RecommendedAlbum } from './listenApi.ts';

export function buildAlbumsFromCandidates(
  trendingTracks: readonly CatalogTrack[],
  recommendedAlbums: readonly RecommendedAlbum[],
  discoveryTracks: readonly CatalogTrack[],
): RecommendedAlbum[] {
  const existingAlbumKeys = new Set(
    recommendedAlbums.map((album) => `${album.title.toLowerCase()}::${album.artist.toLowerCase()}`),
  );
  const sourceTracks = [...discoveryTracks, ...trendingTracks.slice().reverse()];
  const grouped = new Map<string, { title: string; artist: string; artworkUrl: string; tracks: CatalogTrack[] }>();

  for (const track of sourceTracks) {
    const artist = (track.artist || 'Artista').trim();
    const title = (track.album || '').trim();
    const validAlbum = Boolean(title)
      && title.toLowerCase() !== 'youtube'
      && title.toLowerCase() !== 'biblioteca local'
      && title.toLowerCase() !== track.title.trim().toLowerCase();
    if (!validAlbum) continue;

    const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (existingAlbumKeys.has(key)) continue;
    const current = grouped.get(key);
    if (current) {
      if (!current.tracks.some((item) => item.provider === track.provider && item.externalId === track.externalId)) {
        current.tracks.push(track);
      }
    } else {
      grouped.set(key, { title, artist, artworkUrl: track.artworkUrl || '', tracks: [track] });
    }
    if (grouped.size >= 12) break;
  }

  return Array.from(grouped.entries()).map(([key, album], index) => ({
    id: `discovery-album-${index}-${key.replace(/[^a-z0-9]+/g, '-')}`,
    title: album.title,
    artist: album.artist,
    artworkUrl: album.artworkUrl,
    trackCount: album.tracks.length,
    tracks: album.tracks,
    tracksLoaded: true,
  }));
}
