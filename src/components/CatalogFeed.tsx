import { memo, useMemo, useState } from 'react';
import {
  Clock,
  Heart,
  ListPlus,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogSearchOverview,
  type CatalogTrack,
  type PlaylistSummary,
  type RecommendationShelf,
  type RecommendedAlbum,
} from '../services/listenApi.ts';

export type SectionTab = 'Tudo' | 'Recomendado' | 'Em Alta' | 'Curtidas' | 'Histórico';

export interface CatalogFeedProps {
  section: SectionTab;
  searchQuery: string;
  trendingTracks: CatalogTrack[];
  recommendationShelves: RecommendationShelf[];
  recommendedAlbums: RecommendedAlbum[];
  searchOverview: CatalogSearchOverview;
  searchTracksLoading?: boolean;
  searchAlbumsLoading?: boolean;
  searchArtistsLoading?: boolean;
  likedTracks: CatalogTrack[];
  historyTracks: CatalogTrack[];
  queueTracks: CatalogTrack[];
  playlists: PlaylistSummary[];
  currentTrackKey: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  likedIds: Set<string>;
  onSelectSection: (section: SectionTab) => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onOpenAlbum: (album: RecommendedAlbum) => void;
  onPlayAlbum: (album: RecommendedAlbum) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onQueueShelf: (tracks: readonly CatalogTrack[]) => void;
  onSelectArtist: (artistName: string) => void;
  onToggleLike: (track: CatalogTrack) => void;
  onClearHistory: () => void;
  onAddTrackToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onQuickCreatePlaylistAndAdd: (name: string, track: CatalogTrack) => void;
}

const SECTION_TABS: SectionTab[] = [
  'Tudo',
  'Recomendado',
  'Em Alta',
  'Curtidas',
  'Histórico',
];

function buildFallbackDiscoveryAlbums(
  trendingTracks: readonly CatalogTrack[],
  recommendedAlbums: readonly RecommendedAlbum[],
  discoveryTracks: readonly CatalogTrack[],
): RecommendedAlbum[] {
  const existingAlbumKeys = new Set(
    recommendedAlbums.map((a) => `${a.title.toLowerCase()}::${a.artist.toLowerCase()}`),
  );

  const sourceTracks = [
    ...discoveryTracks,
    ...trendingTracks.slice().reverse(),
  ];

  const grouped = new Map<string, { title: string; artist: string; artworkUrl: string; tracks: CatalogTrack[] }>();

  for (const track of sourceTracks) {
    const cleanArtist = (track.artist || 'Artista').trim();
    const hasRealAlbum =
      Boolean(track.album) &&
      track.album.trim().toLowerCase() !== 'youtube' &&
      track.album.trim().toLowerCase() !== track.title.trim().toLowerCase();

    const albumTitle = hasRealAlbum ? track.album.trim() : `${track.title.trim()} — Descoberta`;
    const key = `${albumTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;

    if (existingAlbumKeys.has(key)) continue;

    const current = grouped.get(key);
    if (current) {
      if (!current.tracks.some((t) => getTrackKey(t) === getTrackKey(track))) {
        current.tracks.push(track);
      }
    } else {
      grouped.set(key, {
        title: albumTitle,
        artist: cleanArtist,
        artworkUrl: track.artworkUrl || '',
        tracks: [track],
      });
    }

    if (grouped.size >= 8) break;
  }

  return Array.from(grouped.entries()).map(([key, item], idx) => ({
    id: `discovery-album-${idx}-${key.replace(/[^a-z0-9]+/g, '-')}`,
    title: item.title,
    artist: item.artist,
    artworkUrl: item.artworkUrl,
    trackCount: item.tracks.length,
    tracks: item.tracks,
  }));
}

function AlbumGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-3">
          <div className="aspect-square w-full animate-pulse rounded-lg border border-line bg-surface/70" />
          <div className="space-y-1.5">
            <div className="h-4 w-3/4 animate-pulse rounded bg-surface/80" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-surface/60" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TrackListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-1.5">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 rounded-lg p-2"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="h-3 w-5 animate-pulse rounded bg-surface/60" />
            <div className="size-11 shrink-0 animate-pulse rounded-md bg-surface/80" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface/80" />
              <div className="h-3 w-1/4 animate-pulse rounded bg-surface/60" />
            </div>
          </div>
          <div className="h-3 w-10 animate-pulse rounded bg-surface/60" />
        </div>
      ))}
    </div>
  );
}

export const CatalogFeed = memo(function CatalogFeed({
  section,
  searchQuery,
  trendingTracks,
  recommendationShelves,
  recommendedAlbums,
  searchOverview,
  searchTracksLoading = false,
  searchAlbumsLoading = false,
  searchArtistsLoading = false,
  likedTracks,
  historyTracks,
  queueTracks,
  playlists,
  currentTrackKey,
  isPlaying,
  isLoading,
  error,
  likedIds,
  onSelectSection,
  onPlayTrack,
  onOpenAlbum,
  onPlayAlbum,
  onQueueTrack,
  onQueueShelf,
  onSelectArtist,
  onToggleLike,
  onClearHistory,
  onAddTrackToPlaylist,
  onQuickCreatePlaylistAndAdd,
}: CatalogFeedProps) {
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length >= 2;
  const isShortQuery = trimmedQuery.length === 1;

  const safeShelves = useMemo(
    () => (Array.isArray(recommendationShelves) ? recommendationShelves : []),
    [recommendationShelves],
  );

  const safeAlbums = useMemo(
    () => (Array.isArray(recommendedAlbums) ? recommendedAlbums : []),
    [recommendedAlbums],
  );

  const searchArtists = Array.isArray(searchOverview?.artists) ? searchOverview.artists : [];
  const searchAlbums = Array.isArray(searchOverview?.albums) ? searchOverview.albums : [];
  const searchTracks = Array.isArray(searchOverview?.tracks) ? searchOverview.tracks : [];

  const dailyMixShelf =
    safeShelves.find((s) => s.id === 'daily-mix') ??
    safeShelves[0] ??
    null;

  const discoveryShelf =
    safeShelves.find((s) => s.id === 'discovery-weekly') ??
    (safeShelves.length > 1 ? safeShelves[1] : null);

  const discoveryAlbums = useMemo(() => {
    const shelfAlbumCandidate = safeShelves.find(
      (s) => s.id === 'discovery-albums' || s.id === 'radar-descobertas',
    );
    if (shelfAlbumCandidate && Array.isArray(shelfAlbumCandidate.tracks) && shelfAlbumCandidate.tracks.length > 0) {
      return buildFallbackDiscoveryAlbums(trendingTracks, safeAlbums, shelfAlbumCandidate.tracks);
    }

    return buildFallbackDiscoveryAlbums(
      trendingTracks,
      safeAlbums,
      discoveryShelf?.tracks ?? [],
    );
  }, [safeShelves, safeAlbums, trendingTracks, discoveryShelf]);

  const renderAlbumGrid = (
    title: string,
    albums: readonly RecommendedAlbum[],
    subtitle?: string,
    maxItems = 8,
  ) => {
    if (albums.length === 0) return null;

    return (
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-pale-slate">{subtitle}</p>}
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {albums.slice(0, maxItems).map((album) => (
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
                  className="block w-full truncate text-left text-base font-semibold leading-snug text-white hover:underline"
                >
                  {album.title}
                </button>
                <p className="truncate text-xs text-pale-slate">
                  Álbum ·{' '}
                  <span
                    onClick={() => onSelectArtist(album.artist)}
                    className="cursor-pointer hover:text-white hover:underline"
                  >
                    {album.artist}
                  </span>
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };

  const renderTrackRow = (
    track: CatalogTrack,
    index: number,
    contextList: readonly CatalogTrack[],
  ) => {
    const key = getTrackKey(track);
    const isCurrent = currentTrackKey === key;
    const isLiked = likedIds.has(track.externalId);
    const menuOpen = openMenuKey === key;
    const albumLabel =
      track.album && track.album !== 'YouTube' && track.album !== track.title
        ? ` · ${track.album}`
        : '';

    return (
      <div
        key={key}
        className={`group relative flex items-center justify-between gap-3 rounded-lg p-2 transition-colors ${
          isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
        }`}
      >
        <button
          type="button"
          onClick={() => onPlayTrack(track, contextList)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="w-6 text-center text-xs tabular-nums text-pale-slate">
            {isCurrent && isPlaying ? '▶' : index + 1}
          </span>
          <AlbumArt
            artworkUrl={track.artworkUrl}
            alt={track.title}
            className="size-11 rounded-md"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">
              {track.title}
            </span>
            <span className="block truncate text-xs text-pale-slate">
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectArtist(track.artist);
                }}
                className="hover:text-white hover:underline"
              >
                {track.artist}
              </span>
              {albumLabel}
            </span>
          </span>
        </button>

        <span className="hidden text-xs tabular-nums text-pale-slate sm:inline">
          {formatTime(track.durationSeconds)}
        </span>

        <button
          type="button"
          title="Tocar a seguir"
          onClick={() => onQueueTrack(track, true)}
          className="rounded-md px-2 py-1 text-[11px] text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
        >
          A seguir
        </button>

        <button
          type="button"
          title="Adicionar à fila"
          onClick={() => onQueueTrack(track, false)}
          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
        >
          <ListPlus className="size-4" />
        </button>

        {!track.isLocal && (
          <button
            type="button"
            title={isLiked ? 'Descurtir' : 'Curtir'}
            onClick={() => onToggleLike(track)}
            className={`rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal ${
              isLiked ? 'text-white' : 'text-pale-slate hover:text-white'
            }`}
          >
            <Heart className={`size-4 ${isLiked ? 'fill-white' : ''}`} />
          </button>
        )}

        {!track.isLocal && (
          <div className="relative">
            <button
              type="button"
              title="Adicionar à playlist"
              onClick={() => {
                setOpenMenuKey((prev) => (prev === key ? null : key));
                setNewPlaylistName('');
              }}
              className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
            >
              <Plus className="size-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-9 z-30 w-56 rounded-xl border border-line bg-surface p-2 shadow-xl">
                <p className="px-2 py-1 text-[11px] font-medium text-pale-slate">
                  Adicionar à playlist
                </p>
                <div className="max-h-36 space-y-0.5 overflow-y-auto">
                  {playlists.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-pale-slate">
                      Nenhuma playlist ainda.
                    </p>
                  ) : (
                    playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddTrackToPlaylist(pl.id, track);
                          setOpenMenuKey(null);
                        }}
                        className="block w-full truncate rounded-lg px-2 py-1.5 text-left text-xs text-white hover:bg-gunmetal"
                      >
                        {pl.name}
                      </button>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = newPlaylistName.trim();
                    if (!clean) return;
                    onQuickCreatePlaylistAndAdd(clean, track);
                    setOpenMenuKey(null);
                    setNewPlaylistName('');
                  }}
                  className="mt-1.5 flex gap-1 border-t border-line pt-1.5"
                >
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="Nova playlist..."
                    className="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1 text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-black"
                  >
                    Criar
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderMixShelf = (shelf: RecommendationShelf, customTitle?: string) => (
    <section key={shelf.id} className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            {customTitle ?? shelf.title}
          </h2>
          <p className="text-xs text-pale-slate">{shelf.subtitle}</p>
        </div>

        {(shelf.tracks?.length ?? 0) > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQueueShelf(shelf.tracks)}
              className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-pale-slate transition-colors hover:text-white"
            >
              <ListPlus className="size-3.5" />
              Na fila
            </button>
            <button
              type="button"
              onClick={() => onPlayTrack(shelf.tracks[0], shelf.tracks)}
              className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
            >
              <Play className="size-3 fill-black" />
              Tocar
            </button>
          </div>
        )}
      </div>

      {(shelf.tracks?.length ?? 0) === 0 ? (
        <p className="py-4 text-xs text-pale-slate">
          Ouça, curta ou adicione faixas a playlists para gerar este mix.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-x-5 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
          {shelf.tracks.slice(0, 12).map((track) => {
            const key = getTrackKey(track);
            const isCurrent = currentTrackKey === key;
            const subtitle =
              track.album && track.album !== 'YouTube' && track.album !== track.title
                ? `${track.artist} · ${track.album}`
                : track.artist;

            return (
              <div
                key={key}
                className={`group flex items-center justify-between gap-3 rounded-lg p-1.5 transition-colors ${
                  isCurrent ? 'bg-surface' : 'hover:bg-surface/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, shelf.tracks)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <AlbumArt
                    artworkUrl={track.artworkUrl}
                    alt={track.title}
                    className="size-12 rounded-md"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">
                      {track.title}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(track.artist);
                      }}
                      className="block truncate text-xs text-pale-slate hover:text-white hover:underline"
                    >
                      {subtitle}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  title="Adicionar à fila"
                  onClick={() => onQueueTrack(track, false)}
                  className="rounded-md p-1.5 text-pale-slate opacity-80 transition-opacity hover:bg-gunmetal hover:text-white group-hover:opacity-100"
                >
                  <ListPlus className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <main className="catalog-panel-gradient relative z-10 min-w-0 flex-1 overflow-y-auto">
      <div className="relative z-10 p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {SECTION_TABS.map((tab) => {
              const active = !isSearching && !isShortQuery && section === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSelectSection(tab)}
                  className={`h-8 rounded-full px-3.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'border border-line bg-surface text-pale-slate hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {section === 'Histórico' && !isSearching && !isShortQuery && historyTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs text-pale-slate transition-colors hover:text-white"
            >
              <Trash2 className="size-3.5" />
              Limpar histórico
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/30 px-3.5 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {!isSearching && isLoading && (
          <TrackListSkeleton count={6} />
        )}

        {isShortQuery ? (
          <p className="py-8 text-center text-xs text-pale-slate">
            Digite pelo menos 2 caracteres para pesquisar.
          </p>
        ) : isSearching ? (
          <div className="space-y-8">
            {searchArtists.length > 0 ? (
              <section className="space-y-4">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Artistas
                </h2>
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                  {searchArtists.map((artist) => (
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
            ) : searchArtistsLoading ? (
              <section className="space-y-4">
                <h2 className="text-xl font-bold tracking-tight text-white">Artistas</h2>
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="flex flex-col items-center space-y-2.5">
                      <div className="aspect-square w-full animate-pulse rounded-full border border-line bg-surface/70" />
                      <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface/70" />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {searchAlbums.length > 0 ? (
              renderAlbumGrid('Álbuns', searchAlbums)
            ) : searchAlbumsLoading ? (
              <section className="space-y-4">
                <h2 className="text-2xl font-bold tracking-tight text-white">Álbuns</h2>
                <AlbumGridSkeleton count={4} />
              </section>
            ) : null}

            <section className="space-y-1">
              <h2 className="mb-3 text-xl font-bold tracking-tight text-white">
                Músicas
              </h2>
              {searchTracks.length === 0 && searchTracksLoading ? (
                <TrackListSkeleton count={6} />
              ) : searchTracks.length === 0 ? (
                <p className="py-8 text-center text-xs text-pale-slate">
                  Nenhuma faixa encontrada.
                </p>
              ) : (
                searchTracks.map((track, idx) =>
                  renderTrackRow(track, idx, searchTracks),
                )
              )}
            </section>
          </div>
        ) : section === 'Recomendado' ? (
          <div className="space-y-10">
            {dailyMixShelf && renderMixShelf(dailyMixShelf, 'Feito para você')}
            {renderAlbumGrid('Álbuns recomendados', safeAlbums)}
            {renderAlbumGrid(
              'Radar de descobertas',
              discoveryAlbums,
              'Álbuns e lançamentos para explorar fora do óbvio',
            )}
          </div>
        ) : section === 'Em Alta' ? (
          <section className="space-y-1">
            <h2 className="mb-3 text-base font-semibold text-white">Em Alta</h2>
            {trendingTracks.map((track, idx) =>
              renderTrackRow(track, idx, trendingTracks),
            )}
          </section>
        ) : section === 'Curtidas' ? (
          <section className="space-y-1">
            <h2 className="mb-3 text-base font-semibold text-white">Músicas Curtidas</h2>
            {likedTracks.length === 0 ? (
              <p className="py-8 text-center text-xs text-pale-slate">
                Você ainda não curtiu nenhuma faixa.
              </p>
            ) : (
              likedTracks.map((track, idx) =>
                renderTrackRow(track, idx, likedTracks),
              )
            )}
          </section>
        ) : section === 'Histórico' ? (
          <section className="space-y-1">
            <div className="mb-3 flex items-center gap-2">
              <Clock className="size-4 text-pale-slate" />
              <h2 className="text-base font-semibold text-white">Histórico Recente</h2>
            </div>
            {historyTracks.length === 0 ? (
              <p className="py-8 text-center text-xs text-pale-slate">
                Nenhuma reprodução registrada ainda.
              </p>
            ) : (
              historyTracks.map((track, idx) =>
                renderTrackRow(track, idx, historyTracks),
              )
            )}
          </section>
        ) : (
          <div className="space-y-10">
            {dailyMixShelf && renderMixShelf(dailyMixShelf, 'Feito para você')}
            {renderAlbumGrid('Álbuns recomendados', safeAlbums)}
            {renderAlbumGrid(
              'Radar de descobertas',
              discoveryAlbums,
              'Álbuns e lançamentos para explorar fora do óbvio',
            )}

            <section className="space-y-1">
              <h2 className="mb-3 text-xl font-bold tracking-tight text-white">Em Alta</h2>
              {trendingTracks.map((track, idx) =>
                renderTrackRow(track, idx, trendingTracks.length > 0 ? trendingTracks : queueTracks),
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
});