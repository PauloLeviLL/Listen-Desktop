import { Heart, ListPlus, Play, Radio, Shuffle, X } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type ArtistProfile,
  type CatalogTrack,
  type RecommendedAlbum,
} from '../services/listenApi.ts';

export interface ArtistPageProps {
  profile: ArtistProfile;
  currentTrackKey: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  onBack: () => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onShufflePlay: (tracks: readonly CatalogTrack[]) => void;
  onOpenAlbum: (album: RecommendedAlbum) => void;
  onPlayAlbum: (album: RecommendedAlbum) => void;
  onSelectArtist: (artistName: string) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
}

export function ArtistPage({
  profile,
  currentTrackKey,
  isPlaying,
  likedIds,
  onBack,
  onPlayTrack,
  onShufflePlay,
  onOpenAlbum,
  onPlayAlbum,
  onSelectArtist,
  onQueueTrack,
  onToggleLike,
}: ArtistPageProps) {
  const allArtistTracks = [
    ...profile.topTracks,
    ...profile.singles,
    ...profile.albums.flatMap((a) => a.tracks),
  ];

  const heroImage = profile.bannerUrl || profile.avatarUrl;

  return (
    <main className="min-w-0 flex-1 overflow-y-auto rounded-xl border border-line bg-panel">
      <div className="relative overflow-hidden border-b border-line bg-surface">
        {heroImage && (
          <img
            src={heroImage}
            alt={profile.name}
            loading="eager"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 size-full object-cover object-center opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-linear-to-t from-panel via-panel/65 to-black/30" />

        <div className="relative flex flex-col justify-between gap-6 p-6 pt-8 sm:pt-14">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="size-20 shrink-0 overflow-hidden rounded-full border border-white/15 bg-surface shadow-xl sm:size-24">
                <AlbumArt
                  artworkUrl={profile.avatarUrl}
                  alt={profile.name}
                  className="size-full rounded-full"
                />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                  {profile.subtitle}
                </p>
                <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  {profile.name}
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={onBack}
              className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-black/70 px-3.5 text-xs font-medium text-pale-slate backdrop-blur-md transition-colors hover:text-white"
            >
              <X className="size-3.5" />
              Voltar
            </button>
          </div>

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
                className="flex h-9 items-center gap-2 rounded-full border border-white/20 bg-black/65 px-4 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-surface"
              >
                <Radio className="size-3.5" />
                Mix
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-10 p-6">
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
    </main>
  );
}