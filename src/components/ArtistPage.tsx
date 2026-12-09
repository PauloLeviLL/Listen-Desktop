import { useState } from 'react';
import { Heart, ListPlus, Play, Radio, Shuffle, X } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type ArtistProfile,
  type CatalogTrack,
  type RecommendedAlbum,
} from '../services/listenApi.ts';

const MIN_BANNER_WIDTH = 500;
const MIN_BANNER_ASPECT_RATIO = 1.0;

export interface ArtistPageProps {
  profile: ArtistProfile;
  isLoading?: boolean;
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

function ArtistSkeletonSections() {
  return (
    <div className="space-y-10 bg-canvas p-5 sm:p-8">
      <section className="space-y-3">
        <div className="h-6 w-32 animate-pulse rounded bg-surface/80" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 rounded-lg p-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-3 w-5 animate-pulse rounded bg-surface/60" />
                <div className="size-10 shrink-0 animate-pulse rounded bg-surface/80" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface/80" />
                  <div className="h-3 w-1/4 animate-pulse rounded bg-surface/60" />
                </div>
              </div>
              <div className="h-3 w-10 animate-pulse rounded bg-surface/60" />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="h-6 w-28 animate-pulse rounded bg-surface/80" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <div className="aspect-square w-full animate-pulse rounded-lg border border-line bg-surface/70" />
              <div className="space-y-1.5">
                <div className="h-4 w-3/4 animate-pulse rounded bg-surface/80" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface/60" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ArtistPage({
  profile,
  isLoading = false,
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
  const [blockedUrls, setBlockedUrls] = useState<Set<string>>(() => new Set());

  const rawBannerUrl = profile.bannerUrl?.trim() ?? '';
  const rawAvatarUrl = profile.avatarUrl?.trim() ?? '';

  const candidateBannerUrl = rawBannerUrl && !blockedUrls.has(rawBannerUrl) ? rawBannerUrl : '';
  const fallbackImageUrl = rawAvatarUrl && !blockedUrls.has(rawAvatarUrl) ? rawAvatarUrl : '';

  const [lastBannerUrl, setLastBannerUrl] = useState<string>(candidateBannerUrl);
  const [bannerStatus, setBannerStatus] = useState<'loading' | 'valid' | 'fallback'>(
    candidateBannerUrl ? 'loading' : 'fallback',
  );

  if (candidateBannerUrl !== lastBannerUrl) {
    setLastBannerUrl(candidateBannerUrl);
    setBannerStatus(candidateBannerUrl ? 'loading' : 'fallback');
  }

  const allArtistTracks = [
    ...profile.topTracks,
    ...profile.singles,
    ...profile.albums.flatMap((a) => a.tracks),
  ];

  const markUrlBlocked = (url: string) => {
    if (!url) return;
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
      <div className="relative h-128 w-full overflow-hidden bg-black sm:h-166">
        {showBannerPulse && (
          <div
            aria-hidden="true"
            className="absolute inset-0 animate-pulse bg-surface/60"
          />
        )}

        {candidateBannerUrl && bannerStatus !== 'fallback' && (
          <img
            key={candidateBannerUrl}
            src={candidateBannerUrl}
            alt={profile.name}
            loading="eager"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalWidth <= 0 || naturalHeight <= 0) {
                markUrlBlocked(candidateBannerUrl);
                setBannerStatus('fallback');
                return;
              }
              const aspectRatio = naturalWidth / naturalHeight;
              if (naturalWidth < MIN_BANNER_WIDTH || aspectRatio < MIN_BANNER_ASPECT_RATIO) {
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
              'linear-gradient(to bottom, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0.2) 52%, rgba(0, 0, 0, 0.84) 85%, #000000 100%)',
          }}
        />

        <div className="relative flex h-full flex-col justify-between px-5 pb-5 pt-16 sm:px-8 sm:pb-8 sm:pt-18">
          <div className="flex items-start justify-between gap-4">
            <span className="text-xs font-medium uppercase tracking-wider text-pale-slate">
              {profile.subtitle}
            </span>

            <button
              type="button"
              onClick={onBack}
              className="flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-surface"
            >
              <X className="size-3.5" />
              Voltar
            </button>
          </div>

          <div className="space-y-4">
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
              {profile.name}
            </h1>

            {isLoading ? (
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-28 animate-pulse rounded-full bg-white/15" />
                <div className="h-9 w-20 animate-pulse rounded-full bg-white/10" />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                {profile.topTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onShufflePlay(profile.topTracks)}
                    className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
                  >
                    <Shuffle className="size-3.5" />
                    Aleatório
                  </button>
                )}
                {allArtistTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayTrack(allArtistTracks[0], allArtistTracks)}
                    className="flex h-9 items-center gap-2 rounded-full border border-white/20 bg-black/70 px-4 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-surface"
                  >
                    <Radio className="size-3.5" />
                    Mix
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isLoading ? (
        <ArtistSkeletonSections />
      ) : (
        <div className="space-y-10 bg-canvas p-5 sm:p-8">
          {profile.topTracks.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xl font-bold tracking-tight text-white">Só as tops</h2>
              <div className="space-y-1">
                {profile.topTracks.map((track, idx) => {
                  const key = getTrackKey(track);
                  const isCurrent = currentTrackKey === key;
                  const isLiked = likedIds.has(track.externalId);
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-3 rounded-lg p-2 transition-colors ${
                        isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, profile.topTracks)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="w-5 text-center text-xs tabular-nums text-pale-slate">
                          {isCurrent && isPlaying ? '▶' : idx + 1}
                        </span>
                        <AlbumArt
                          artworkUrl={track.artworkUrl}
                          alt={track.title}
                          className="size-10 rounded"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-white">
                            {track.title}
                          </span>
                          <span className="block truncate text-xs text-pale-slate">
                            {track.artist}
                            {track.album ? ` · ${track.album}` : ''}
                          </span>
                        </span>
                      </button>

                      <span className="hidden text-xs tabular-nums text-pale-slate sm:inline">
                        {formatTime(track.durationSeconds)}
                      </span>

                      <button
                        type="button"
                        title="Adicionar à fila"
                        onClick={() => onQueueTrack(track, false)}
                        className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                      >
                        <ListPlus className="size-4" />
                      </button>

                      <button
                        type="button"
                        title={isLiked ? 'Descurtir' : 'Curtir'}
                        onClick={() => onToggleLike(track)}
                        className={`rounded-md p-1.5 transition-colors hover:bg-gunmetal ${
                          isLiked ? 'text-white' : 'text-pale-slate hover:text-white'
                        }`}
                      >
                        <Heart className={`size-4 ${isLiked ? 'fill-white' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {profile.albums.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-bold tracking-tight text-white">Álbuns</h2>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {profile.albums.map((album) => (
                  <div key={album.id} className="group space-y-3">
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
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
                      <button
                        type="button"
                        title={`Tocar ${album.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayAlbum(album);
                        }}
                        className="absolute bottom-3.5 right-3.5 flex size-11 items-center justify-center rounded-full bg-black/85 text-white opacity-0 shadow-xl backdrop-blur-sm transition-opacity hover:bg-black group-hover:opacity-100"
                      >
                        <Play className="size-4 fill-white" />
                      </button>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenAlbum(album)}
                        className="block w-full truncate text-left text-base font-semibold text-white hover:underline"
                      >
                        {album.title}
                      </button>
                      <p className="truncate text-xs text-pale-slate">
                        Álbum · {album.trackCount} faixas
                      </p>
                    </div>
                  </div>
                ))}
              </div>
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
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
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
                      <p className="truncate text-xs text-pale-slate">Single</p>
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
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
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
                      <p className="truncate text-xs text-pale-slate">Música · {track.artist}</p>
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
                    onClick={() => onSelectArtist(artist.name)}
                    className="group flex flex-col items-center space-y-2.5 text-center"
                  >
                    <div className="aspect-square w-full overflow-hidden rounded-full border border-line bg-surface shadow-md">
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
                      <p className="truncate text-xs text-pale-slate">{artist.subtitle}</p>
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
}