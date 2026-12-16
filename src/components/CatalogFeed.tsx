import { memo, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import { buildAlbumsFromCandidates } from '../services/albumCatalog.ts';
import { getAvatarImageFallbackUrl, getAvatarImageUrl } from '../utils/avatarUrl.ts';
import {
  getVisibleSearchCategories,
  SEARCH_RESULT_TABS,
  type SearchResultTab,
} from '../utils/searchResultTabs.ts';
import {
  formatTime,
  getTrackKey,
  prefetchArtistProfile,
  type CatalogSearchOverview,
  type CatalogTrack,
  type PublicListenUser,
  type PlaylistSummary,
  type RecommendationShelf,
  type RecommendedAlbum,
} from '../services/listenApi.ts';
import type { TrackDownloadEntry } from '../services/offlineDownloads.ts';
import type { DownloadedTrackRecord } from '../services/mediaStorage.ts';
import { FlowButton } from './ui/flow-button.tsx';
import { IconButton } from './ui/icon-button.tsx';
import { MorphingPageDots } from './ui/MorphingPageDots.tsx';

export type SectionTab = 'Tudo' | 'Recomendado' | 'Em Alta' | 'Curtidas' | 'Histórico';
export interface CatalogFeedProps {
  section: SectionTab;
  searchQuery: string;
  trendingTracks: CatalogTrack[];
  recommendationShelves: RecommendationShelf[];
  recommendedAlbums: RecommendedAlbum[];
  homeAlbumsStatus?: 'loading' | 'success' | 'empty' | 'error' | 'unavailable';
  onRetryHomeAlbums?: () => void;
  searchOverview: CatalogSearchOverview;
  searchUsers?: readonly PublicListenUser[];
  searchUsersLoading?: boolean;
  searchUsersError?: string | null;
  searchTracksLoading?: boolean;
  searchAlbumsLoading?: boolean;
  searchArtistsLoading?: boolean;
  likedTracks: CatalogTrack[];
  historyTracks: CatalogTrack[];
  queueTracks: CatalogTrack[];
  playlists: PlaylistSummary[];
  downloadEntries?: Readonly<Record<string, TrackDownloadEntry>>;
  downloadedRecords?: Readonly<Record<string, DownloadedTrackRecord>>;
  currentTrackKey: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  likedIds: Set<string>;
  onSelectSection: (section: SectionTab) => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onDownloadTrack: (track: CatalogTrack) => void;
  onDownloadAlbum?: (album: RecommendedAlbum) => void;
  onOpenAlbum: (album: RecommendedAlbum) => void;
  onPlayAlbum: (album: RecommendedAlbum) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onQueueShelf: (tracks: readonly CatalogTrack[]) => void;
  onSelectArtist: (artistName: string) => void;
  onOpenUser?: (username: string) => void;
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

const HOME_ALBUMS_PER_PAGE = 4;

function ListenUserSearchAvatar({ user }: { user: PublicListenUser }) {
  const requestedUrl = getAvatarImageUrl(user.avatarUrl);
  const fallbackUrl = getAvatarImageFallbackUrl(user.avatarUrl, requestedUrl);
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const imageUrl = failedImageUrl === requestedUrl ? fallbackUrl : requestedUrl;

  return (
    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-[#202024] text-xs font-semibold text-zinc-300">
      {imageUrl && failedImageUrl !== imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedImageUrl(imageUrl)}
        />
      ) : (
        (user.displayName || user.username).trim().slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

function AlbumGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-3">
          <div className="aspect-square w-full animate-pulse rounded-lg border border-white/10 bg-surface" />
          <div className="space-y-1.5">
            <div className="h-4 w-3/4 animate-pulse rounded bg-surface" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TrackListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3.5 rounded-xl border border-white/6 bg-surface/70 p-2.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div className="h-3.5 w-6 animate-pulse rounded bg-white/10" />
            <div className="size-12 shrink-0 animate-pulse rounded-md bg-white/10" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-2/5 animate-pulse rounded bg-white/10" />
              <div className="h-3 w-1/4 animate-pulse rounded bg-white/6" />
            </div>
          </div>
          <div className="h-3.5 w-11 animate-pulse rounded bg-white/10" />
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
  homeAlbumsStatus = 'success',
  onRetryHomeAlbums,
  searchOverview,
  searchUsers = [],
  searchUsersLoading = false,
  searchUsersError = null,
  searchTracksLoading = false,
  searchAlbumsLoading = false,
  searchArtistsLoading = false,
  likedTracks,
  historyTracks,
  queueTracks,
  playlists,
  downloadEntries = {},
  downloadedRecords = {},
  currentTrackKey,
  isPlaying,
  isLoading,
  error,
  likedIds,
  onSelectSection,
  onPlayTrack,
  onDownloadTrack,
  onDownloadAlbum,
  onOpenAlbum,
  onPlayAlbum,
  onQueueTrack,
  onQueueShelf,
  onSelectArtist,
  onOpenUser,
  onToggleLike,
  onClearHistory,
  onAddTrackToPlaylist,
  onQuickCreatePlaylistAndAdd,
}: CatalogFeedProps) {
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [recommendedPage, setRecommendedPage] = useState(0);
  const [discoveryPage, setDiscoveryPage] = useState(0);
  const [searchResultTab, setSearchResultTab] = useState<SearchResultTab>('Tudo');

  const trimmedQuery = searchQuery.trim();
  const isSearchMode = trimmedQuery.length > 0;
  const isSearching = trimmedQuery.length >= 2;
  const isShortQuery = trimmedQuery.length === 1;
  const visibleSearchCategories = getVisibleSearchCategories(searchResultTab);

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
    if (
      shelfAlbumCandidate &&
      Array.isArray(shelfAlbumCandidate.tracks) &&
      shelfAlbumCandidate.tracks.length > 0
    ) {
      return buildAlbumsFromCandidates(
        trendingTracks,
        safeAlbums,
        shelfAlbumCandidate.tracks,
      );
    }

    return buildAlbumsFromCandidates(
      trendingTracks,
      safeAlbums,
      discoveryShelf?.tracks ?? [],
    );
  }, [safeShelves, safeAlbums, trendingTracks, discoveryShelf]);

  const recommendedTotalPages = Math.max(
    1,
    Math.ceil(safeAlbums.length / HOME_ALBUMS_PER_PAGE),
  );
  const discoveryTotalPages = Math.max(
    1,
    Math.ceil(discoveryAlbums.length / HOME_ALBUMS_PER_PAGE),
  );

  const activeRecommendedPage = Math.min(recommendedPage, recommendedTotalPages - 1);
  const activeDiscoveryPage = Math.min(discoveryPage, discoveryTotalPages - 1);

  const paginatedRecommendedAlbums = useMemo(() => {
    const start = activeRecommendedPage * HOME_ALBUMS_PER_PAGE;
    return safeAlbums.slice(start, start + HOME_ALBUMS_PER_PAGE);
  }, [safeAlbums, activeRecommendedPage]);

  const paginatedDiscoveryAlbums = useMemo(() => {
    const start = activeDiscoveryPage * HOME_ALBUMS_PER_PAGE;
    return discoveryAlbums.slice(start, start + HOME_ALBUMS_PER_PAGE);
  }, [discoveryAlbums, activeDiscoveryPage]);

  const showClearHistory =
    section === 'Histórico' &&
    !isSearchMode &&
    historyTracks.length > 0;

  const renderAlbumCards = (albums: readonly RecommendedAlbum[]) => (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {albums.map((album) => (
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

            <div className="absolute right-4 bottom-4 flex items-center gap-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
              {onDownloadAlbum && album.tracks.length > 0 && (
                <IconButton
                  label={`Baixar álbum ${album.title}`}
                  size="md"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDownloadAlbum(album);
                  }}
                >
                  <Download className="size-4" />
                </IconButton>
              )}
              <IconButton
                label={`Tocar ${album.title}`}
                variant="solid"
                size="lg"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlayAlbum(album);
                }}
                className="size-12 shadow-lg"
              >
                <Play className="ml-0.5 size-4.5 fill-black text-black" />
              </IconButton>
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            <button
              type="button"
              onClick={() => onOpenAlbum(album)}
              className="block w-full truncate text-left text-base font-semibold leading-snug text-white hover:underline"
            >
              {album.title}
            </button>
            <p className="truncate text-xs text-zinc-400">
              Álbum ·{' '}
              <span
                onMouseEnter={() => prefetchArtistProfile(album.artist)}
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
  );

  const renderPaginatedAlbumSection = (
    title: string,
    allAlbums: readonly RecommendedAlbum[],
    visibleAlbums: readonly RecommendedAlbum[],
    activePage: number,
    totalPages: number,
    onPageChange: (page: number) => void,
    subtitle?: string,
  ) => {
    if (allAlbums.length === 0) return null;

    return (
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{title}</h2>
          {subtitle && <p className="mt-1 text-xs text-zinc-400">{subtitle}</p>}
        </div>

        {renderAlbumCards(visibleAlbums)}

        {totalPages > 1 && (
          <MorphingPageDots
            total={totalPages}
            activeIndex={activePage}
            onChange={onPageChange}
          />
        )}
      </section>
    );
  };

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
          {subtitle && <p className="mt-1 text-xs text-zinc-400">{subtitle}</p>}
        </div>
        {renderAlbumCards(albums.slice(0, maxItems))}
      </section>
    );
  };

  const renderDownloadButton = (track: CatalogTrack) => {
    if (track.isLocal) return null;
    const key = getTrackKey(track);
    const entry = downloadEntries[key];
    const isCompleted =
      Boolean(downloadedRecords[key] && downloadedRecords[key].sizeBytes >= 1024) ||
      entry?.status === 'completed';

    if (isCompleted) {
      return (
        <span
          title="Baixada (disponível offline)"
          className="inline-flex size-8 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
        >
          <Check className="size-4" />
        </span>
      );
    }

    if (entry?.status === 'downloading' || entry?.status === 'queued') {
      return (
        <span
          title={
            typeof entry.percent === 'number'
              ? `Baixando... ${Math.round(entry.percent)}%`
              : 'Baixando...'
          }
          className="inline-flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/8 text-zinc-200"
        >
          <Loader2 className="size-4 animate-spin" />
        </span>
      );
    }

    if (entry?.status === 'error' || entry?.status === 'cancelled') {
      if (entry.status === 'error' && entry.errorKind === 'unsupported') {
        return (
          <span
            title={entry.errorMessage || 'Esta fonte não permite reprodução offline.'}
            className="inline-flex size-8 items-center justify-center rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-200"
          >
            <X className="size-4" />
          </span>
        );
      }

      return (
        <IconButton
          label={entry.status === 'error' ? 'Falhou · Tentar novamente' : 'Cancelado · Baixar novamente'}
          size="sm"
          onClick={() => onDownloadTrack(track)}
        >
          <RotateCcw className="size-4 text-amber-300" />
        </IconButton>
      );
    }

    return (
      <IconButton
        label="Baixar faixa"
        size="sm"
        onClick={() => onDownloadTrack(track)}
      >
        <Download className="size-4" />
      </IconButton>
    );
  };

  const renderTrackRow = (
    track: CatalogTrack,
    index: number,
    contextList: readonly CatalogTrack[],
    setContextQueue = true,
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
        className={`group relative flex items-center justify-between gap-2.5 rounded-xl border p-2.5 transition-colors sm:gap-3.5 ${
          isCurrent
            ? 'border-white/25 bg-[#1b1b20]'
            : 'border-white/6 bg-surface/75 hover:border-white/15 hover:bg-[#19191e]'
        }`}
      >
        <button
          type="button"
          onClick={() => setContextQueue ? onPlayTrack(track, contextList) : onPlayTrack(track)}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
        >
          <span className="w-6 text-center text-xs tabular-nums text-zinc-400">
            {isCurrent && isPlaying ? '▶' : index + 1}
          </span>
          <AlbumArt
            artworkUrl={track.artworkUrl}
            alt={track.title}
            className="size-12 shrink-0 rounded-md"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">
              {track.title}
            </span>
            <span className="block truncate text-xs text-zinc-400">
              <span
                onMouseEnter={() => prefetchArtistProfile(track.artist)}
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

        <span className="hidden text-xs tabular-nums text-zinc-400 sm:inline">
          {formatTime(track.durationSeconds)}
        </span>

        <button
          type="button"
          title="Tocar a seguir"
          onClick={() => onQueueTrack(track, true)}
          className="hidden rounded-md px-2.5 py-1 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/8 hover:text-white md:inline-block"
        >
          A seguir
        </button>

        <IconButton
          label="Adicionar à fila"
          size="sm"
          onClick={() => onQueueTrack(track, false)}
        >
          <ListPlus className="size-4" />
        </IconButton>

        {renderDownloadButton(track)}

        {!track.isLocal && (
          <IconButton
            label={isLiked ? 'Descurtir' : 'Curtir'}
            size="sm"
            active={isLiked}
            onClick={() => onToggleLike(track)}
          >
            <Heart className={`size-4 ${isLiked ? 'fill-white text-white' : ''}`} />
          </IconButton>
        )}

        {!track.isLocal && (
          <div className="relative">
            <IconButton
              label="Adicionar à playlist"
              size="sm"
              active={menuOpen}
              onClick={() => {
                setOpenMenuKey((prev) => (prev === key ? null : key));
                setNewPlaylistName('');
              }}
            >
              <Plus className="size-4" />
            </IconButton>

            {menuOpen && (
              <div className="absolute top-10 right-0 z-30 w-60 rounded-xl border border-white/15 bg-surface p-2.5 shadow-xl">
                <p className="px-2 py-1 text-xs font-medium text-zinc-400">
                  Adicionar à playlist
                </p>
                <div className="max-h-40 space-y-0.5 overflow-y-auto">
                  {playlists.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-zinc-500">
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
                        className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-xs text-white hover:bg-white/8"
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
                  className="mt-2 flex gap-1.5 border-t border-white/10 pt-2"
                >
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="Nova playlist..."
                    className="min-w-0 flex-1 rounded-md border border-white/10 bg-panel px-2.5 py-1 text-xs text-white outline-none focus:border-white/30"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-zinc-200"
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
    <section key={shelf.id} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            {customTitle ?? shelf.title}
          </h2>
          <p className="text-xs text-zinc-400">{shelf.subtitle}</p>
        </div>

        {(shelf.tracks?.length ?? 0) > 0 && (
          <div className="flex items-center gap-2">
            <FlowButton
              type="button"
              variant="secondary"
              size="sm"
              withArrow={false}
              onClick={() => onQueueShelf(shelf.tracks)}
            >
              <ListPlus className="size-4" />
              <span>Na fila</span>
            </FlowButton>
            <FlowButton
              type="button"
              variant="primary"
              size="sm"
              withArrow={false}
              onClick={() => onPlayTrack(shelf.tracks[0], shelf.tracks)}
            >
              <Play className="size-3.5 fill-black" />
              <span>Tocar</span>
            </FlowButton>
          </div>
        )}
      </div>

      {(shelf.tracks?.length ?? 0) === 0 ? (
        <p className="py-4 text-xs text-zinc-400">
          Ouça, curta ou adicione faixas a playlists para gerar este mix.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-x-5 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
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
                className={`group flex items-center justify-between gap-3 rounded-xl border p-2 transition-colors ${
                  isCurrent
                    ? 'border-white/25 bg-[#1b1b20]'
                    : 'border-white/6 bg-surface/75 hover:border-white/15 hover:bg-[#19191e]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, shelf.tracks)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <AlbumArt
                    artworkUrl={track.artworkUrl}
                    alt={track.title}
                    className="size-13 shrink-0 rounded-md"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">
                      {track.title}
                    </span>
                    <span
                      onMouseEnter={() => prefetchArtistProfile(track.artist)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(track.artist);
                      }}
                      className="block truncate text-xs text-zinc-400 hover:text-white hover:underline"
                    >
                      {subtitle}
                    </span>
                  </span>
                </button>

                <IconButton
                  label="Adicionar à fila"
                  size="sm"
                  onClick={() => onQueueTrack(track, false)}
                >
                  <ListPlus className="size-4" />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <main className="catalog-panel-gradient relative z-10 min-w-0 flex-1 overflow-y-auto">
      <div className="relative z-10 p-5 sm:p-7">
        <div className="mb-6 flex h-9 items-center justify-between gap-3">
          <div className="no-scrollbar flex h-9 min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {(isSearchMode ? SEARCH_RESULT_TABS : SECTION_TABS).map((tab) => {
              const active = isSearchMode
                ? searchResultTab === tab
                : section === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    if (isSearchMode) setSearchResultTab(tab as SearchResultTab);
                    else onSelectSection(tab as SectionTab);
                  }}
                  className={`h-9 shrink-0 rounded-full px-4 text-xs transition-colors ${
                    active
                      ? 'bg-white font-semibold text-black'
                      : 'border border-white/10 bg-surface font-medium text-zinc-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div className="flex h-9 w-40 shrink-0 items-center justify-end">
            {showClearHistory && (
              <FlowButton
                type="button"
                variant="secondary"
                size="sm"
                withArrow={false}
                onClick={onClearHistory}
              >
                <Trash2 className="size-4" />
                <span>Limpar histórico</span>
              </FlowButton>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {!isSearching && isLoading && <TrackListSkeleton count={6} />}

        {isShortQuery ? (
          <p className="py-8 text-center text-xs text-zinc-400">
            Digite pelo menos 2 caracteres para pesquisar.
          </p>
        ) : isSearching ? (
          <div className="space-y-8">
            {visibleSearchCategories.Contas && <section className="space-y-4" aria-label="Usuários da Listen">
              <h2 className="text-xl font-bold tracking-tight text-white">Usuários da Listen</h2>
              {searchUsersLoading && searchUsers.length === 0 ? (
                <div className="space-y-2.5" aria-label="Carregando usuários">
                  {[0, 1].map((item) => (
                    <div key={item} className="h-16 animate-pulse rounded-xl border border-white/10 bg-surface" />
                  ))}
                </div>
              ) : searchUsersError ? (
                <p role="status" className="text-xs text-zinc-400">Não foi possível carregar usuários da Listen.</p>
              ) : searchUsers.length === 0 ? (
                <p className="text-xs text-zinc-400">Nenhum usuário da Listen encontrado.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {searchUsers.map((user) => (
                    <button
                      key={user.username}
                      type="button"
                      onClick={() => onOpenUser?.(user.username)}
                      className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-surface/70 p-3 text-left transition-colors hover:border-white/20 hover:bg-surface"
                    >
                      <ListenUserSearchAvatar user={user} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-white">{user.displayName}</span>
                        <span className="block truncate text-xs text-zinc-400">@{user.username}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>}

            {visibleSearchCategories.Artistas && (searchArtists.length > 0 ? (
              <section className="space-y-4">
                <h2 className="text-xl font-bold tracking-tight text-white">Artistas</h2>
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                  {searchArtists.map((artist) => (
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
            ) : searchArtistsLoading ? (
              <section className="space-y-4">
                <h2 className="text-xl font-bold tracking-tight text-white">Artistas</h2>
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="flex flex-col items-center space-y-2.5">
                      <div className="aspect-square w-full animate-pulse rounded-full border border-white/10 bg-surface" />
                      <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface" />
                    </div>
                  ))}
                </div>
              </section>
            ) : searchResultTab === 'Artistas' ? (
              <section className="space-y-4">
                <h2 className="text-xl font-bold tracking-tight text-white">Artistas</h2>
                <p className="text-xs text-zinc-400">Nenhum artista encontrado.</p>
              </section>
            ) : null)}

            {visibleSearchCategories['Álbuns'] && (searchAlbums.length > 0 ? (
              renderAlbumGrid('Álbuns', searchAlbums)
            ) : searchAlbumsLoading ? (
              <section className="space-y-4">
                <h2 className="text-2xl font-bold tracking-tight text-white">Álbuns</h2>
                <AlbumGridSkeleton count={4} />
              </section>
            ) : searchResultTab === 'Álbuns' ? (
              <section className="space-y-4">
                <h2 className="text-2xl font-bold tracking-tight text-white">Álbuns</h2>
                <p className="text-xs text-zinc-400">Nenhum álbum encontrado.</p>
              </section>
            ) : null)}

            {visibleSearchCategories['Músicas'] && <section className="space-y-2.5">
              <h2 className="mb-3 text-xl font-bold tracking-tight text-white">Músicas</h2>
              {searchTracks.length === 0 && searchTracksLoading ? (
                <TrackListSkeleton count={6} />
              ) : searchTracks.length === 0 ? (
                <p className="py-8 text-center text-xs text-zinc-400">
                  Nenhuma faixa encontrada.
                </p>
              ) : (
                searchTracks.map((track, idx) =>
                  renderTrackRow(track, idx, searchTracks, false),
                )
              )}
            </section>}
          </div>
        ) : section === 'Recomendado' ? (
          <div className="space-y-10">
            {dailyMixShelf && renderMixShelf(dailyMixShelf, 'Feito para você')}
            {renderPaginatedAlbumSection(
              'Álbuns recomendados',
              safeAlbums,
              paginatedRecommendedAlbums,
              activeRecommendedPage,
              recommendedTotalPages,
              setRecommendedPage,
            )}
              {safeAlbums.length === 0 && homeAlbumsStatus !== 'success' && (
              <section className="rounded-xl border border-white/10 p-5">
                <h2 className="text-xl font-bold text-white">Álbuns recomendados</h2>
                <p className="mt-2 text-sm text-zinc-400">
                  {homeAlbumsStatus === 'loading' ? 'Carregando álbuns…' : homeAlbumsStatus === 'empty' ? 'Nenhum álbum recomendado disponível agora.' : homeAlbumsStatus === 'unavailable' ? 'Entre na sua conta para carregar recomendações personalizadas.' : 'Não foi possível carregar os álbuns recomendados.'}
                </p>
                {homeAlbumsStatus === 'error' && <FlowButton type="button" className="mt-3" onClick={onRetryHomeAlbums}>Tentar novamente</FlowButton>}
              </section>
            )}
            {renderPaginatedAlbumSection(
              'Radar de descobertas',
              discoveryAlbums,
              paginatedDiscoveryAlbums,
              activeDiscoveryPage,
              discoveryTotalPages,
              setDiscoveryPage,
              'Álbuns e lançamentos para explorar fora do óbvio',
            )}
          </div>
        ) : section === 'Em Alta' ? (
          <section className="space-y-2.5">
            <h2 className="mb-3 text-lg font-semibold text-white">Em Alta</h2>
            {trendingTracks.map((track, idx) =>
              renderTrackRow(track, idx, trendingTracks),
            )}
          </section>
        ) : section === 'Curtidas' ? (
          <section className="space-y-2.5">
            <h2 className="mb-3 text-lg font-semibold text-white">Músicas Curtidas</h2>
            {likedTracks.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                Você ainda não curtiu nenhuma faixa.
              </p>
            ) : (
              likedTracks.map((track, idx) =>
                renderTrackRow(track, idx, likedTracks),
              )
            )}
          </section>
        ) : section === 'Histórico' ? (
          <section className="space-y-2.5">
            <div className="mb-3 flex items-center gap-2">
              <Clock className="size-4.5 text-zinc-400" />
              <h2 className="text-lg font-semibold text-white">Histórico Recente</h2>
            </div>
            {historyTracks.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-400">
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
            {renderPaginatedAlbumSection(
              'Álbuns recomendados',
              safeAlbums,
              paginatedRecommendedAlbums,
              activeRecommendedPage,
              recommendedTotalPages,
              setRecommendedPage,
            )}
            {safeAlbums.length === 0 && homeAlbumsStatus !== 'success' && (
              <section className="rounded-xl border border-white/10 p-5">
                <h2 className="text-xl font-bold text-white">Álbuns recomendados</h2>
                <p className="mt-2 text-sm text-zinc-400">
                  {homeAlbumsStatus === 'loading' ? 'Carregando álbuns…' : homeAlbumsStatus === 'empty' ? 'Nenhum álbum recomendado disponível agora.' : homeAlbumsStatus === 'unavailable' ? 'Entre na sua conta para carregar recomendações personalizadas.' : 'Não foi possível carregar os álbuns recomendados.'}
                </p>
                {homeAlbumsStatus === 'error' && <FlowButton type="button" className="mt-3" onClick={onRetryHomeAlbums}>Tentar novamente</FlowButton>}
              </section>
            )}
            {renderPaginatedAlbumSection(
              'Radar de descobertas',
              discoveryAlbums,
              paginatedDiscoveryAlbums,
              activeDiscoveryPage,
              discoveryTotalPages,
              setDiscoveryPage,
              'Álbuns e lançamentos para explorar fora do óbvio',
            )}

            <section className="space-y-2.5">
              <h2 className="mb-3 text-xl font-bold tracking-tight text-white">Em Alta</h2>
              {trendingTracks.map((track, idx) =>
                renderTrackRow(
                  track,
                  idx,
                  trendingTracks.length > 0 ? trendingTracks : queueTracks,
                ),
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
});
