import { memo, useEffect, useMemo, useState } from 'react';
import { Heart, ListPlus, Play, Radio, Shuffle, X } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  prefetchArtistProfile,
  type ArtistProfile,
  type CatalogTrack,
  type RecommendedAlbum,
} from '../services/listenApi.ts';
import { FlowButton } from './ui/flow-button.tsx';
import { IconButton } from './ui/icon-button.tsx';
import { MorphingPageDots } from './ui/MorphingPageDots.tsx';

const MIN_BANNER_WIDTH = 500;
const MIN_BANNER_ASPECT_RATIO = 1.0;

const blockedBannerUrlsCache = new Set<string>();

export interface ArtistPageProps {
  profile: ArtistProfile;
  isLoading?: boolean;
  albumsStatus?: 'loading' | 'success' | 'empty' | 'error' | 'timeout';
  onRetryAlbums?: () => void;
  currentTrackKey: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  bannerPosition?: string;
  onBack: () => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onShufflePlay: (tracks: readonly CatalogTrack[]) => void;
  onOpenAlbum: (album: RecommendedAlbum) => void;
  onPlayAlbum: (album: RecommendedAlbum) => void;
  onSelectArtist: (artistName: string) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
}

function getViewportPageSize(): number {
  if (typeof window === 'undefined') return 8;
  if (window.innerWidth < 640) return 4;
  if (window.innerWidth < 1024) return 6;
  return 8;
}

function useResponsiveAlbumPageSize(): number {
  const [pageSize, setPageSize] = useState<number>(getViewportPageSize);

  useEffect(() => {
    const smQuery = window.matchMedia('(max-width: 639px)');
    const mdQuery = window.matchMedia('(min-width: 640px) and (max-width: 1023px)');

    const update = () => {
      setPageSize(getViewportPageSize());
    };

    smQuery.addEventListener('change', update);
    mdQuery.addEventListener('change', update);
    return () => {
      smQuery.removeEventListener('change', update);
      mdQuery.removeEventListener('change', update);
    };
  }, []);

  return pageSize;
}

function ArtistSkeletonSections() {
  return (
    <div className="space-y-10 bg-canvas p-5 sm:p-8">
      <section className="space-y-3">
        <div className="h-6 w-36 animate-pulse rounded bg-surface" />
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3.5 rounded-xl border border-white/6 bg-surface/75 p-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div className="h-3.5 w-6 animate-pulse rounded bg-white/10" />
                <div className="size-11 shrink-0 animate-pulse rounded bg-white/10" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-2/5 animate-pulse rounded bg-white/10" />
                  <div className="h-3 w-1/4 animate-pulse rounded bg-white/6" />
                </div>
              </div>
              <div className="h-3.5 w-11 animate-pulse rounded bg-white/10" />
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded bg-surface" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <div className="aspect-square w-full animate-pulse rounded-lg border border-white/10 bg-surface" />
              <div className="space-y-1.5">
                <div className="h-4 w-3/4 animate-pulse rounded bg-surface" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export const ArtistPage = memo(function ArtistPage({
  profile,
  isLoading = false,
  albumsStatus = 'success',
  onRetryAlbums,
  currentTrackKey,
  isPlaying,
  likedIds,
  bannerPosition = '50% 45%',
  onBack,
  onPlayTrack,
  onShufflePlay,
  onOpenAlbum,
  onPlayAlbum,
  onSelectArtist,
  onQueueTrack,
  onToggleLike,
}: ArtistPageProps) {
  const [blockedUrls, setBlockedUrls] = useState<Set<string>>(() => new Set(blockedBannerUrlsCache));
  const [lastArtistName, setLastArtistName] = useState<string>(profile.name);
  const [discographyPage, setDiscographyPage] = useState(0);
  const albumsPerPage = useResponsiveAlbumPageSize();

  if (profile.name !== lastArtistName) {
    setLastArtistName(profile.name);
    setDiscographyPage(0);
  }

  const rawBannerUrl = profile.bannerUrl?.trim() ?? '';
  const rawAvatarUrl = profile.avatarUrl?.trim() ?? '';

  const candidateBannerUrl =
    rawBannerUrl && !blockedUrls.has(rawBannerUrl) ? rawBannerUrl : '';
  const fallbackImageUrl =
    rawAvatarUrl && !blockedUrls.has(rawAvatarUrl) ? rawAvatarUrl : '';

  const [lastBannerUrl, setLastBannerUrl] = useState<string>(candidateBannerUrl);
  const [bannerStatus, setBannerStatus] = useState<'loading' | 'valid' | 'fallback'>(
    candidateBannerUrl ? 'loading' : 'fallback',
  );

  if (candidateBannerUrl !== lastBannerUrl) {
    setLastBannerUrl(candidateBannerUrl);
    setBannerStatus(candidateBannerUrl ? 'loading' : 'fallback');
  }

  const uniqueAlbums = useMemo(() => {
    const map = new Map<string, RecommendedAlbum>();

    for (const album of profile.albums ?? []) {
      const cleanTitle = (album.title || '').trim();
      if (!cleanTitle) continue;

      const cleanArtist = (album.artist || profile.name).trim();
      const key = `${cleanArtist.toLowerCase()}::${cleanTitle.toLowerCase()}`;
      const existing = map.get(key);

      if (existing) {
        const seenTracks = new Set(existing.tracks.map((t) => getTrackKey(t)));
        for (const tr of album.tracks ?? []) {
          const tk = getTrackKey(tr);
          if (!seenTracks.has(tk)) {
            seenTracks.add(tk);
            existing.tracks.push(tr);
          }
        }
        existing.trackCount = Math.max(existing.tracks.length, album.trackCount ?? 0);
        if (!existing.artworkUrl && album.artworkUrl) {
          existing.artworkUrl = album.artworkUrl;
        }
      } else {
        const uniqueTracks: CatalogTrack[] = [];
        const seenTracks = new Set<string>();
        for (const tr of album.tracks ?? []) {
          const tk = getTrackKey(tr);
          if (!seenTracks.has(tk)) {
            seenTracks.add(tk);
            uniqueTracks.push(tr);
          }
        }
        map.set(key, {
          ...album,
          title: cleanTitle,
          artist: cleanArtist,
          artworkUrl: album.artworkUrl || uniqueTracks[0]?.artworkUrl || '',
          tracks: uniqueTracks,
          trackCount: Math.max(uniqueTracks.length, album.trackCount ?? 0),
        });
      }
    }

    return Array.from(map.values());
  }, [profile.albums, profile.name]);

  const totalAlbumPages = Math.max(1, Math.ceil(uniqueAlbums.length / albumsPerPage));
  const activeDiscographyPage = Math.min(discographyPage, totalAlbumPages - 1);

  const visibleAlbums = useMemo(() => {
    const start = activeDiscographyPage * albumsPerPage;
    return uniqueAlbums.slice(start, start + albumsPerPage);
  }, [uniqueAlbums, activeDiscographyPage, albumsPerPage]);

  useEffect(() => {
    console.info('[Perf.ArtistProfile] rendered', {
      artist: profile.name,
      tracks: profile.topTracks.length,
      singles: profile.singles.length,
      albums: uniqueAlbums.length,
      visibleAlbums: visibleAlbums.length,
      loading: isLoading,
    });
  }, [isLoading, profile.name, profile.singles.length, profile.topTracks.length, uniqueAlbums.length, visibleAlbums.length]);

  const allArtistTracks = useMemo(
    () => [
      ...profile.topTracks,
      ...profile.singles,
      ...uniqueAlbums.flatMap((a) => a.tracks),
    ],
    [profile.topTracks, profile.singles, uniqueAlbums],
  );

  const markUrlBlocked = (url: string) => {
    if (!url) return;
    blockedBannerUrlsCache.add(url);
    setBlockedUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const hasPanoramicBanner = Boolean(candidateBannerUrl) && bannerStatus === 'valid';
  const showBannerPulse = isLoading && !hasPanoramicBanner && !fallbackImageUrl;

  return (
    <main className="min-w-0 flex-1 overflow-y-auto bg-canvas">
      <div className="relative h-136 w-full overflow-hidden bg-black sm:h-176">
        {showBannerPulse && (
          <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-surface/70" />
        )}

        {candidateBannerUrl && bannerStatus !== 'fallback' && (
          <img
            key={candidateBannerUrl}
            src={candidateBannerUrl}
            alt={profile.name}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalWidth <= 0 || naturalHeight <= 0) {
                markUrlBlocked(candidateBannerUrl);
                setBannerStatus('fallback');
                return;
              }
              const aspectRatio = naturalWidth / naturalHeight;
              if (
                naturalWidth < MIN_BANNER_WIDTH ||
                aspectRatio < MIN_BANNER_ASPECT_RATIO
              ) {
                setBannerStatus('fallback');
                return;
              }
              setBannerStatus('valid');
            }}
            onError={() => {
              markUrlBlocked(candidateBannerUrl);
              setBannerStatus('fallback');
            }}
            style={{ objectPosition: bannerPosition }}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${
              hasPanoramicBanner ? 'opacity-90' : 'opacity-0'
            }`}
          />
        )}

        {!hasPanoramicBanner && fallbackImageUrl && (
          <img
            key={fallbackImageUrl}
            src={fallbackImageUrl}
            alt={profile.name}
            decoding="async"
            referrerPolicy="no-referrer"
            style={{ objectPosition: bannerPosition }}
            onError={() => {
              markUrlBlocked(fallbackImageUrl);
            }}
            className="absolute inset-0 size-full object-cover opacity-75"
          />
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0.2) 52%, rgba(0, 0, 0, 0.86) 85%, #000000 100%)',
          }}
        />

        <div className="relative flex h-full flex-col justify-between px-5 pt-16 pb-6 sm:px-8 sm:pt-20 sm:pb-8">
          <div className="flex items-start justify-between gap-4">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-300">
              {profile.subtitle}
            </span>

            <FlowButton
              type="button"
              variant="secondary"
              size="sm"
              withArrow={false}
              onClick={onBack}
            >
              <X className="size-4" />
              <span>Voltar</span>
            </FlowButton>
          </div>

          <div className="space-y-4">
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
              {profile.name}
            </h1>

            {isLoading ? (
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-32 animate-pulse rounded-full bg-white/15" />
                <div className="h-10 w-24 animate-pulse rounded-full bg-white/10" />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {profile.topTracks.length > 0 && (
                  <FlowButton
                    type="button"
                    variant="primary"
                    size="md"
                    withArrow={false}
                    onClick={() => onShufflePlay(profile.topTracks)}
                  >
                    <Shuffle className="size-4" />
                    <span>Aleatório</span>
                  </FlowButton>
                )}
                {allArtistTracks.length > 0 && (
                  <FlowButton
                    type="button"
                    variant="secondary"
                    size="md"
                    withArrow={false}
                    onClick={() => onPlayTrack(allArtistTracks[0], allArtistTracks)}
                  >
                    <Radio className="size-4" />
                    <span>Mix</span>
                  </FlowButton>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isLoading ? <ArtistSkeletonSections /> : (
      <div className="space-y-10 bg-canvas p-5 sm:p-8">
          {profile.topTracks.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-xl font-bold tracking-tight text-white">Só as tops</h2>
              <div className="space-y-1.5">
                {profile.topTracks.map((track, idx) => {
                  const key = getTrackKey(track);
                  const isCurrent = currentTrackKey === key;
                  const isLiked = likedIds.has(track.externalId);
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-3.5 rounded-xl border p-2.5 transition-colors ${
                        isCurrent
                          ? 'border-white/25 bg-[#1b1b20]'
                          : 'border-white/6 bg-surface/75 hover:border-white/15 hover:bg-[#19191e]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, profile.topTracks)}
                        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                      >
                        <span className="w-6 text-center text-xs tabular-nums text-zinc-400">
                          {isCurrent && isPlaying ? '▶' : idx + 1}
                        </span>
                        <AlbumArt
                          artworkUrl={track.artworkUrl}
                          alt={track.title}
                          className="size-11 shrink-0 rounded"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-white">
                            {track.title}
                          </span>
                          <span className="block truncate text-xs text-zinc-400">
                            {track.artist}
                            {track.album ? ` · ${track.album}` : ''}
                          </span>
                        </span>
                      </button>

                      <span className="hidden text-xs tabular-nums text-zinc-400 sm:inline">
                        {formatTime(track.durationSeconds)}
                      </span>

                      <IconButton
                        label="Adicionar à fila"
                        size="sm"
                        onClick={() => onQueueTrack(track, false)}
                      >
                        <ListPlus className="size-4" />
                      </IconButton>

                      <IconButton
                        label={isLiked ? 'Descurtir' : 'Curtir'}
                        size="sm"
                        active={isLiked}
                        onClick={() => onToggleLike(track)}
                      >
                        <Heart className={`size-4 ${isLiked ? 'fill-white text-white' : ''}`} />
                      </IconButton>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {uniqueAlbums.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-bold tracking-tight text-white">Álbuns</h2>
                <span className="text-xs tabular-nums text-zinc-400">
                  {uniqueAlbums.length} {uniqueAlbums.length === 1 ? 'álbum' : 'álbuns'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleAlbums.map((album) => (
                  <div key={album.id} className="group space-y-3">
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-white/10 bg-surface">
                      <button
                        type="button"
                        onClick={() => onOpenAlbum(album)}
                        className="block size-full text-left"
                      >
                        <AlbumArt
                          artworkUrl={album.artworkUrl}
                          alt={album.title}
                          className="size-full rounded-none transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </button>
                      <IconButton
                        label={`Tocar ${album.title}`}
                        variant="solid"
                        size="lg"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayAlbum(album);
                        }}
                        className="absolute right-4 bottom-4 size-12 opacity-0 shadow-lg transition-all duration-200 group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <Play className="ml-0.5 size-4.5 fill-black text-black" />
                      </IconButton>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenAlbum(album)}
                        className="block w-full truncate text-left text-base font-semibold text-white hover:underline"
                      >
                        {album.title}
                      </button>
                      <p className="truncate text-xs text-zinc-400">
                        {album.trackCount > 0
                          ? `Álbum · ${album.trackCount} ${album.trackCount === 1 ? 'faixa' : 'faixas'}`
                          : 'Álbum'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {totalAlbumPages > 1 && (
                <MorphingPageDots
                  total={totalAlbumPages}
                  activeIndex={activeDiscographyPage}
                  onChange={setDiscographyPage}
                />
              )}
            </section>
          )}

          {uniqueAlbums.length === 0 && (albumsStatus === 'loading' || albumsStatus === 'empty' || albumsStatus === 'error' || albumsStatus === 'timeout') && (
            <section className="space-y-3 rounded-xl border border-white/10 p-5">
              <h2 className="text-xl font-bold tracking-tight text-white">Álbuns</h2>
              {albumsStatus === 'loading' ? (
                <p className="text-sm text-zinc-400">Carregando discografia…</p>
              ) : albumsStatus === 'empty' ? (
                <p className="text-sm text-zinc-400">Nenhum álbum encontrado para este artista.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-zinc-400">{albumsStatus === 'timeout' ? 'A discografia demorou demais para responder.' : 'Não foi possível carregar os álbuns.'}</p>
                  <FlowButton type="button" onClick={onRetryAlbums}>Tentar novamente</FlowButton>
                </div>
              )}
            </section>
          )}

          {profile.singles.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-bold tracking-tight text-white">Singles e EPs</h2>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {profile.singles.map((track) => (
                  <button
                    key={getTrackKey(track)}
                    type="button"
                    onClick={() => onPlayTrack(track, profile.singles)}
                    className="group space-y-3 text-left"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-white/10 bg-surface">
                      <AlbumArt
                        artworkUrl={track.artworkUrl}
                        alt={track.title}
                        className="size-full rounded-none transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-base font-semibold text-white group-hover:underline">
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-zinc-400">Single</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {profile.libraryTracks.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-bold tracking-tight text-white">Da sua biblioteca</h2>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {profile.libraryTracks.map((track) => (
                  <button
                    key={getTrackKey(track)}
                    type="button"
                    onClick={() => onPlayTrack(track, profile.libraryTracks)}
                    className="group space-y-3 text-left"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-white/10 bg-surface">
                      <AlbumArt
                        artworkUrl={track.artworkUrl}
                        alt={track.title}
                        className="size-full rounded-none transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-base font-semibold text-white group-hover:underline">
                        {track.title}
                      </p>
                      <p className="truncate text-xs text-zinc-400">Música · {track.artist}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {profile.relatedArtists.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-bold tracking-tight text-white">
                Os fãs também podem curtir...
              </h2>
              <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                {profile.relatedArtists.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onMouseEnter={() => prefetchArtistProfile(artist.name)}
                    onClick={() => onSelectArtist(artist.name)}
                    className="group flex flex-col items-center space-y-2.5 text-center"
                  >
                    <div className="aspect-square w-full overflow-hidden rounded-full border border-white/10 bg-surface">
                      <AlbumArt
                        artworkUrl={artist.avatarUrl}
                        alt={artist.name}
                        className="size-full rounded-full transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="w-full min-w-0">
                      <p className="truncate text-sm font-semibold text-white group-hover:underline">
                        {artist.name}
                      </p>
                      <p className="truncate text-xs text-zinc-400">{artist.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
      </div>
      )}
    </main>
  );
});
