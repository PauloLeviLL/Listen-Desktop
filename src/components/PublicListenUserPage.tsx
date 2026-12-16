import { Fragment, useEffect, useRef, useState, type UIEvent } from 'react';
import { ArrowLeft, Heart, ListPlus, MoreHorizontal, Pause, Play, Settings, UserMinus } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import { getAvatarImageFallbackUrl, getAvatarImageUrl } from '../utils/avatarUrl.ts';
import { IconButton } from './IconButton.tsx';
import {
  canAppendPublicProfileLikesPage,
  followListenUser,
  FollowedTrackLikersRequestGuard,
  formatTime,
  getFollowStatus,
  getPublicProfileFollowers,
  getPublicProfileLikes,
  getPublicProfilePlaylists,
  getPublicProfileTopTracks,
  getTrackKey,
  unfollowListenUser,
  type CatalogTrack,
  type PublicListenUser,
  type PublicProfilePlaylist,
  type PublicProfileTrack,
} from '../services/listenApi.ts';

interface PublicListenUserPageProps {
  username: string;
  profile: PublicListenUser | null;
  isLoading: boolean;
  error: string | null;
  currentTrackKey: string | null;
  isPlaying: boolean;
  likedIds: ReadonlySet<string>;
  onBack: () => void;
  onRetry: () => void;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
  isAuthenticated?: boolean;
  isOwnProfile?: boolean;
  onOpenAccountSettings?: () => void;
}

export type PublicProfileSectionState<T> = {
  status: 'loading' | 'loaded' | 'error';
  items: T[];
};

type SectionState<T> = PublicProfileSectionState<T> & { username: string; version: number };

const loadTopTracks = (username: string) => getPublicProfileTopTracks(username).then((page) => page.items);
const loadPlaylists = (username: string) => getPublicProfilePlaylists(username).then((page) => page.items);
const loadFollowers = (username: string) => getPublicProfileFollowers(username).then((page) => page.items);

function useProfileSection<T>(username: string, load: (username: string) => Promise<T[]>) {
  const [retryCount, setRetryCount] = useState(0);
  const [state, setState] = useState<SectionState<T>>({ username: '', version: 0, status: 'loading', items: [] });

  useEffect(() => {
    let active = true;
    void load(username).then(
      (items) => {
        if (active) setState({ username, version: retryCount, status: 'loaded', items });
      },
      () => {
        if (active) setState({ username, version: retryCount, status: 'error', items: [] });
      },
    );
    return () => {
      active = false;
    };
  }, [username, retryCount, load]);

  const visibleState = state.username === username && state.version === retryCount
    ? state
    : { username, version: retryCount, status: 'loading' as const, items: [] };
  const retry = () => {
    const nextVersion = retryCount + 1;
    setState({ username, version: nextVersion, status: 'loading', items: [] });
    setRetryCount(nextVersion);
  };
  return [visibleState, retry] as const;
}

function toCatalogTrack(track: PublicProfileTrack): CatalogTrack {
  return { ...track, streamUrl: '' };
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function PublicUserAvatar({
  avatarUrl,
  displayName,
  className = 'size-40 md:size-48',
}: {
  avatarUrl: string | null;
  displayName: string;
  className?: string;
}) {
  const requestedUrl = getAvatarImageUrl(avatarUrl);
  const fallbackUrl = getAvatarImageFallbackUrl(avatarUrl, requestedUrl);
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const imageUrl = failedImageUrl === requestedUrl ? fallbackUrl : requestedUrl;
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#2A2A32] bg-[#18181D] text-4xl font-bold text-zinc-400 shadow-2xl ${className}`}
    >
      {imageUrl && failedImageUrl !== imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedImageUrl(imageUrl)}
        />
      ) : (
        getInitials(displayName)
      )}
    </span>
  );
}

export function PublicProfileSectionFrame<T>({
  title,
  state,
  emptyMessage,
  onRetry,
  children,
  action,
}: {
  title: string;
  state: PublicProfileSectionState<T>;
  emptyMessage: string;
  onRetry: () => void;
  children: (items: T[]) => React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-bold tracking-tight text-white">{title}</h2>
        {action}
      </div>
      {state.status === 'loading' ? (
        <div className="space-y-1" aria-label={`Carregando ${title.toLowerCase()}`}>
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-14 animate-pulse rounded-lg border border-[#1E1E24] bg-[#121215]" />
          ))}
        </div>
      ) : state.status === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222226] bg-[#121215] p-4">
          <p role="status" className="text-sm text-zinc-400">Não foi possível carregar esta seção.</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center rounded-full border border-[#26262E] bg-[#141418] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#222228]"
          >
            Tentar novamente
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <p className="rounded-xl border border-[#222226] bg-[#121215] p-4 text-sm text-zinc-400">{emptyMessage}</p>
      ) : children(state.items)}
    </section>
  );
}

function ProfileTrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isLiked,
  list,
  onPlayTrack,
  onQueueTrack,
  onToggleLike,
}: {
  track: CatalogTrack;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  list: readonly CatalogTrack[];
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
}) {
  return (
    <div
      className={`group grid grid-cols-[28px_minmax(0,1fr)_auto_auto] items-center gap-4 rounded-lg px-3 py-2 transition-colors lg:grid-cols-[28px_minmax(220px,1.4fr)_minmax(160px,1fr)_64px_auto] ${
        isCurrent ? 'bg-[#16161B]' : 'hover:bg-[#141418]'
      }`}
    >
      <div className="flex items-center justify-center text-sm font-mono">
        <span className={`group-hover:hidden ${isCurrent ? 'font-bold text-white' : 'text-zinc-400'}`}>
          {index + 1}
        </span>
        {isCurrent && isPlaying ? (
          <Pause className="hidden size-3.5 fill-white text-white group-hover:block" aria-hidden="true" />
        ) : (
          <Play className="hidden size-3.5 fill-white text-white group-hover:block" aria-hidden="true" />
        )}
      </div>

      <button
        type="button"
        onClick={() => onPlayTrack(track, list)}
        className="flex min-w-0 items-center gap-3 text-left"
        aria-label={`Tocar ${track.title} por ${track.artist}`}
      >
        <AlbumArt artworkUrl={track.artworkUrl} alt={track.title} className="size-10 shrink-0 rounded border border-[#2A2A32]" />
        <span className="min-w-0">
          <span
            className={`block truncate text-sm font-medium text-white ${
              isCurrent ? 'underline decoration-zinc-500 underline-offset-4' : ''
            }`}
          >
            {track.title}
          </span>
          <span className="block truncate text-xs text-zinc-400 group-hover:text-zinc-300">{track.artist}</span>
        </span>
      </button>

      <span className="hidden truncate text-xs text-zinc-400 group-hover:text-zinc-300 lg:block">{track.album}</span>
      <span className="hidden text-right text-xs font-mono text-zinc-400 group-hover:text-zinc-300 lg:block">
        {formatTime(track.durationSeconds)}
      </span>
      <span className="text-right text-xs font-mono text-zinc-400 group-hover:text-zinc-300 lg:hidden">
        {formatTime(track.durationSeconds)}
      </span>

      <div className="flex items-center gap-1">
        <IconButton label="Adicionar à fila" size="md" onClick={() => onQueueTrack(track, false)}>
          <ListPlus className="size-4" />
        </IconButton>
        <IconButton
          label={isLiked ? 'Descurtir' : 'Curtir'}
          size="md"
          active={isLiked}
          onClick={() => onToggleLike(track)}
        >
          <Heart className={`size-4 ${isLiked ? 'fill-white text-white' : ''}`} />
        </IconButton>
      </div>
    </div>
  );
}

function ProfileTrackSection({
  title,
  state,
  emptyMessage,
  onRetry,
  currentTrackKey,
  isPlaying,
  likedIds,
  onPlayTrack,
  onQueueTrack,
  onToggleLike,
}: {
  title: string;
  state: SectionState<PublicProfileTrack>;
  emptyMessage: string;
  onRetry: () => void;
  currentTrackKey: string | null;
  isPlaying: boolean;
  likedIds: ReadonlySet<string>;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
}) {
  const tracks = state.items.map(toCatalogTrack);

  return (
    <PublicProfileSectionFrame title={title} state={state} emptyMessage={emptyMessage} onRetry={onRetry}>
      {() => (
        <div className="flex flex-col">
          {tracks.map((track, index) => (
            <ProfileTrackRow
              key={getTrackKey(track)}
              track={track}
              index={index}
              isCurrent={currentTrackKey === getTrackKey(track)}
              isPlaying={isPlaying}
              isLiked={likedIds.has(track.externalId)}
              list={tracks}
              onPlayTrack={onPlayTrack}
              onQueueTrack={onQueueTrack}
              onToggleLike={onToggleLike}
            />
          ))}
        </div>
      )}
    </PublicProfileSectionFrame>
  );
}

const LIKES_PAGE_SIZE = 50;

type LikesLoadMoreState = {
  username: string;
  version: number;
  offset: number;
  status: 'idle' | 'loading' | 'failed';
};

export function ProfileLikesView({
  username,
  currentTrackKey,
  isPlaying,
  likedIds,
  onPlayTrack,
  onQueueTrack,
  onToggleLike,
}: {
  username: string;
  currentTrackKey: string | null;
  isPlaying: boolean;
  likedIds: ReadonlySet<string>;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onToggleLike: (track: CatalogTrack) => void;
}) {
  const [retryCount, setRetryCount] = useState(0);
  const [pageState, setPageState] = useState<{
    username: string;
    version: number;
    status: 'loading' | 'loaded' | 'error';
    items: PublicProfileTrack[];
    totalCount: number;
  }>({ username: '', version: 0, status: 'loading', items: [], totalCount: 0 });
  const [loadMoreState, setLoadMoreState] = useState<LikesLoadMoreState>({
    username: '',
    version: -1,
    offset: 0,
    status: 'idle',
  });
  const requestGuardRef = useRef<FollowedTrackLikersRequestGuard>(new FollowedTrackLikersRequestGuard());
  const loadMoreInFlightRef = useRef<number | null>(null);

  useEffect(() => {
    const guard = requestGuardRef.current;
    const requestVersion = guard.start();
    void getPublicProfileLikes(username, 0, LIKES_PAGE_SIZE).then(
      (page) => {
        if (guard.isCurrent(requestVersion)) {
          setPageState({ username, version: retryCount, status: 'loaded', items: page.items, totalCount: page.totalCount });
        }
      },
      () => {
        if (guard.isCurrent(requestVersion)) {
          setPageState({ username, version: retryCount, status: 'error', items: [], totalCount: 0 });
        }
      },
    );
    return () => {
      guard.cancel(requestVersion);
    };
  }, [username, retryCount]);

  useEffect(
    () => () => {
      requestGuardRef.current.start();
      loadMoreInFlightRef.current = null;
    },
    [],
  );

  const visibleState = pageState.username === username && pageState.version === retryCount
    ? pageState
    : { status: 'loading' as const, items: [] as PublicProfileTrack[], totalCount: 0 };
  const visibleLoadMore: LikesLoadMoreState = loadMoreState.username === username && loadMoreState.version === retryCount
    ? loadMoreState
    : { username, version: retryCount, offset: visibleState.items.length, status: 'idle' };
  const tracks = visibleState.items.map(toCatalogTrack);
  const hasMore = visibleState.status === 'loaded' && visibleState.items.length < visibleState.totalCount;

  const loadMore = () => {
    if (
      loadMoreInFlightRef.current !== null
      || visibleLoadMore.status === 'loading'
      || visibleState.items.length >= visibleState.totalCount
    ) {
      return;
    }
    const offset = visibleState.items.length;
    const requestVersion = requestGuardRef.current.start();
    loadMoreInFlightRef.current = offset;
    setLoadMoreState({ username, version: retryCount, offset, status: 'loading' });
    void getPublicProfileLikes(username, offset, LIKES_PAGE_SIZE).then(
      (page) => {
        if (loadMoreInFlightRef.current === offset) loadMoreInFlightRef.current = null;
        if (!requestGuardRef.current.isCurrent(requestVersion)) return;
        setPageState((prev) =>
          canAppendPublicProfileLikesPage(prev, username, retryCount, offset)
            ? { ...prev, items: [...prev.items, ...page.items], totalCount: page.totalCount }
            : prev,
        );
        setLoadMoreState({ username, version: retryCount, offset, status: 'idle' });
      },
      () => {
        if (loadMoreInFlightRef.current === offset) loadMoreInFlightRef.current = null;
        if (!requestGuardRef.current.isCurrent(requestVersion)) return;
        setLoadMoreState({ username, version: retryCount, offset, status: 'failed' });
      },
    );
  };

  return (
    <section aria-label="Músicas curtidas">
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-bold tracking-tight text-white">Músicas curtidas</h2>
        {visibleState.status === 'loaded' && visibleState.totalCount > 0 && (
          <span className="shrink-0 text-xs text-zinc-400">
            {visibleState.totalCount} {visibleState.totalCount === 1 ? 'faixa' : 'faixas'}
          </span>
        )}
      </div>

      {visibleState.status === 'loading' ? (
        <div className="space-y-1" aria-label="Carregando músicas curtidas">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-14 animate-pulse rounded-lg border border-[#1E1E24] bg-[#121215]" />
          ))}
        </div>
      ) : visibleState.status === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222226] bg-[#121215] p-4">
          <p role="status" className="text-sm text-zinc-400">Não foi possível carregar esta seção.</p>
          <button
            type="button"
            onClick={() => setRetryCount((value) => value + 1)}
            className="inline-flex min-h-11 items-center rounded-full border border-[#26262E] bg-[#141418] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#222228]"
          >
            Tentar novamente
          </button>
        </div>
      ) : visibleState.items.length === 0 ? (
        <p className="rounded-xl border border-[#222226] bg-[#121215] p-4 text-sm text-zinc-400">
          Este usuário ainda não tem músicas curtidas.
        </p>
      ) : (
        <>
          <div className="flex flex-col">
            {tracks.map((track, index) => (
              <ProfileTrackRow
                key={getTrackKey(track)}
                track={track}
                index={index}
                isCurrent={currentTrackKey === getTrackKey(track)}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.externalId)}
                list={tracks}
                onPlayTrack={onPlayTrack}
                onQueueTrack={onQueueTrack}
                onToggleLike={onToggleLike}
              />
            ))}
          </div>
          {hasMore && (
            <div className="mt-6 flex items-center justify-center gap-3">
              {visibleLoadMore.status === 'failed' && <span className="text-xs text-zinc-400">Não foi possível carregar mais músicas.</span>}
              <button
                type="button"
                onClick={loadMore}
                disabled={visibleLoadMore.status === 'loading'}
                className="inline-flex min-h-11 items-center rounded-full border border-[#26262E] bg-[#141418] px-5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#222228] disabled:opacity-60"
              >
                {visibleLoadMore.status === 'loading' ? 'Carregando…' : visibleLoadMore.status === 'failed' ? 'Tentar novamente' : 'Carregar mais músicas'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function PublicPlaylistsSection({
  state,
  onRetry,
  onOpenLikes,
  likesCount,
}: {
  state: SectionState<PublicProfilePlaylist>;
  onRetry: () => void;
  onOpenLikes: () => void;
  likesCount: number | null;
}) {
  const heartCard = (
    <button
      type="button"
      onClick={onOpenLikes}
      className="group min-w-0 rounded-xl border border-[#1E1E24] bg-[#121215] p-3.5 text-left transition-colors hover:bg-[#17171C]"
    >
      <span className="relative mb-3 flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-[#26262E] bg-gradient-to-br from-indigo-600 to-zinc-900 shadow-md">
        <Heart className="size-12 fill-white text-white" aria-hidden="true" />
      </span>
      <span className="block truncate text-sm font-semibold text-white">Músicas curtidas</span>
      <span className="mt-1 block truncate text-xs text-zinc-400">
        {likesCount !== null ? `${likesCount} ${likesCount === 1 ? 'faixa' : 'faixas'}` : 'Coleção'}
      </span>
    </button>
  );

  return (
    <section aria-label="Playlists públicas">
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-bold tracking-tight text-white">Playlists públicas</h2>
      </div>
      {state.status === 'loading' ? (
        <div className="space-y-1" aria-label="Carregando playlists públicas">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-14 animate-pulse rounded-lg border border-[#1E1E24] bg-[#121215]" />
          ))}
        </div>
      ) : state.status === 'error' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222226] bg-[#121215] p-4">
          <p role="status" className="text-sm text-zinc-400">Não foi possível carregar esta seção.</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center rounded-full border border-[#26262E] bg-[#141418] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#222228]"
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {heartCard}
          {state.items.map((playlist) => (
            <article
              key={playlist.id}
              className="group min-w-0 rounded-xl border border-[#1E1E24] bg-[#121215] p-3.5 transition-colors hover:bg-[#17171C]"
            >
              <div className="relative mb-3 aspect-square w-full overflow-hidden rounded-lg border border-[#26262E] shadow-md">
                <AlbumArt artworkUrl={playlist.coverUrl} alt={playlist.name} className="size-full" />
              </div>
              <h3 className="truncate text-sm font-semibold text-white">{playlist.name}</h3>
              <p className="mt-1 truncate text-xs text-zinc-400">
                {playlist.description?.trim()
                  ? playlist.description
                  : `${playlist.trackCount} ${playlist.trackCount === 1 ? 'faixa' : 'faixas'}`}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function PublicFollowersSection({
  state,
  onRetry,
  sectionRef,
}: {
  state: SectionState<PublicListenUser>;
  onRetry: () => void;
  sectionRef?: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={sectionRef} className="scroll-mt-40">
      <PublicProfileSectionFrame
        title="Seguidores"
        state={state}
        emptyMessage="Este usuário ainda não tem seguidores."
        onRetry={onRetry}
      >
        {(followers) => (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {followers.map((follower) => (
              <article
                key={follower.username}
                className="group flex min-w-0 flex-col items-start rounded-xl border border-[#1E1E24] bg-[#121215] p-4 transition-colors hover:bg-[#17171C]"
              >
                <PublicUserAvatar
                  avatarUrl={follower.avatarUrl}
                  displayName={follower.displayName}
                  className="mb-3.5 aspect-square w-full shadow-md"
                />
                <h3 className="w-full truncate text-sm font-semibold text-white">{follower.displayName}</h3>
                <p className="mt-1 text-xs text-zinc-400">Perfil</p>
              </article>
            ))}
          </div>
        )}
      </PublicProfileSectionFrame>
    </div>
  );
}

const ghostActionClassName =
  'rounded-full border border-transparent p-2.5 text-zinc-400 transition-colors hover:border-[#222226] hover:bg-[#16161B] hover:text-white';

export function PublicListenUserPage({
  username,
  profile,
  isLoading,
  error,
  currentTrackKey,
  isPlaying,
  likedIds,
  onBack,
  onRetry,
  onPlayTrack,
  onQueueTrack,
  onToggleLike,
  isAuthenticated = false,
  isOwnProfile = false,
  onOpenAccountSettings,
}: PublicListenUserPageProps) {
  const [topTracks, retryTopTracks] = useProfileSection(username, loadTopTracks);
  const [playlists, retryPlaylists] = useProfileSection(username, loadPlaylists);
  const [followers, retryFollowers] = useProfileSection(username, loadFollowers);
  const [isStickyHeaderVisible, setIsStickyHeaderVisible] = useState(false);
  const [likesViewUsername, setLikesViewUsername] = useState<string | null>(null);
  const [likesCountState, setLikesCountState] = useState<{ username: string; count: number } | null>(null);
  const [followStatusState, setFollowStatusState] = useState<{
    username: string;
    status: 'loading' | 'loaded' | 'error';
    initialIsFollowing: boolean;
    isFollowing: boolean;
  }>({ username: '', status: 'loading', initialIsFollowing: false, isFollowing: false });
  const [followRetryCount, setFollowRetryCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const followRequestGuardRef = useRef<FollowedTrackLikersRequestGuard>(new FollowedTrackLikersRequestGuard());
  const [menuState, setMenuState] = useState<{ username: string; open: boolean }>({ username: '', open: false });
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const followersRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const displayName = profile?.displayName || username;
  const publicPlaylistsCount = playlists.status === 'loaded' ? playlists.items.length : null;
  const canFollow = Boolean(isAuthenticated && !isOwnProfile);
  const showingLikes = likesViewUsername === username;
  const likesCount = likesCountState?.username === username ? likesCountState.count : null;
  const visibleFollowState = followStatusState.username === username
    ? followStatusState
    : { username, status: 'loading' as const, initialIsFollowing: false, isFollowing: false };
  const knownFollow = visibleFollowState.status === 'loaded' ? visibleFollowState : null;
  const menuOpen = menuState.username === username && menuState.open;
  const displayedFollowersCount = profile
    ? profile.followersCount
      - (knownFollow?.initialIsFollowing ? 1 : 0)
      + (knownFollow?.isFollowing ? 1 : 0)
    : 0;

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [username]);

  useEffect(() => {
    let active = true;
    void getPublicProfileLikes(username, 0, 1)
      .then((page) => {
        if (active) setLikesCountState({ username, count: page.totalCount });
      })
      .catch(() => {
        // A contagem é opcional para o card de curtidas.
      });
    return () => {
      active = false;
    };
  }, [username]);

  useEffect(() => {
    if (!canFollow) return;
    const guard = followRequestGuardRef.current;
    const requestVersion = guard.start();
    void getFollowStatus(username).then(
      (isFollowing) => {
        if (guard.isCurrent(requestVersion)) {
          setFollowStatusState({ username, status: 'loaded', initialIsFollowing: isFollowing, isFollowing });
        }
      },
      () => {
        if (guard.isCurrent(requestVersion)) {
          setFollowStatusState({ username, status: 'error', initialIsFollowing: false, isFollowing: false });
        }
      },
    );
    return () => {
      guard.cancel(requestVersion);
    };
  }, [username, canFollow, followRetryCount]);

  useEffect(
    () => () => {
      followRequestGuardRef.current.start();
    },
    [],
  );

  useEffect(() => {
    if (!menuOpen) return;
    const closeMenu = () => setMenuState({ username, open: false });
    const onDocClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, username]);

  const handleToggleFollow = () => {
    if (followBusy || !knownFollow) return;
    const nextIsFollowing = !knownFollow.isFollowing;
    setFollowBusy(true);
    void (nextIsFollowing ? followListenUser(username) : unfollowListenUser(username))
      .then(() => {
        setFollowStatusState((prev) =>
          prev.username === username && prev.status === 'loaded'
            ? { ...prev, isFollowing: nextIsFollowing }
            : prev,
        );
        setMenuState({ username, open: false });
      })
      .catch(() => {
        // Mantém o estado visual anterior quando a API falha.
      })
      .finally(() => setFollowBusy(false));
  };

  const retryFollowStatus = () => {
    if (followBusy) return;
    setFollowStatusState((prev) =>
      prev.username === username ? { ...prev, status: 'loading' } : prev,
    );
    setFollowRetryCount((value) => value + 1);
  };

  const openLikes = () => {
    setLikesViewUsername(username);
    scrollContainerRef.current?.scrollTo({ top: 0 });
  };

  const handleScroll = (event: UIEvent<HTMLElement>) => {
    setIsStickyHeaderVisible(event.currentTarget.scrollTop > 190);
  };

  const scrollToFollowers = () => {
    followersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const stats = [
    <span key="username" className="text-zinc-400">@{username}</span>,
    ...(publicPlaylistsCount !== null
      ? [<span key="playlists">{publicPlaylistsCount} playlists públicas</span>]
      : []),
    ...(profile
      ? [
          <button
            key="followers"
            type="button"
            onClick={scrollToFollowers}
            className="transition-colors hover:underline"
          >
            {displayedFollowersCount} seguidores
          </button>,
          <span key="following">{profile.followingCount} seguindo</span>,
        ]
      : []),
  ];

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <main
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative z-10 min-h-0 min-w-0 flex-1 scroll-smooth overflow-y-auto bg-[#0B0B0D]"
      >
      {isLoading ? (
        <section className="border-b border-[#222226] bg-[#121215] px-6 pt-24 pb-6">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-end">
            <div className="size-40 shrink-0 animate-pulse rounded-full bg-[#18181D] md:size-48" />
            <div className="w-full min-w-0 flex-1 space-y-3">
              <div className="h-3 w-24 animate-pulse rounded bg-[#18181D]" />
              <div className="h-10 w-64 max-w-full animate-pulse rounded bg-[#18181D] sm:h-14" />
              <div className="h-4 w-72 max-w-full animate-pulse rounded bg-[#18181D]" />
            </div>
          </div>
        </section>
      ) : error || !profile ? (
        <section className="px-6 pt-24 pb-6">
          <div className="rounded-xl border border-[#222226] bg-[#121215] p-5">
            <h1 className="text-lg font-semibold text-white">Perfil indisponível</h1>
            <p className="mt-2 text-sm text-zinc-400">{error || 'Não foi possível carregar este perfil.'}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#26262E] bg-[#141418] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-[#222228]"
            >
              Tentar novamente
            </button>
          </div>
        </section>
      ) : (
        <div className="border-b border-[#222226] bg-[#121215] px-6 pt-24 pb-6">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-end">
            <PublicUserAvatar
              key={`${profile.username}:${profile.avatarUrl ?? 'no-avatar'}`}
              avatarUrl={profile.avatarUrl}
              displayName={displayName}
            />
            <div className="flex w-full min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
              <span className="mb-1.5 text-xs font-medium tracking-wider text-zinc-400 uppercase">
                Perfil público
              </span>
              <h1
                className="mb-4 max-w-full truncate text-4xl leading-none font-black tracking-tight text-white sm:text-6xl lg:text-7xl"
                title={displayName}
              >
                {displayName}
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-sm font-medium text-zinc-300 sm:justify-start">
                {stats.map((segment, index) => (
                  <Fragment key={index}>
                    {index > 0 && (
                      <span className="text-zinc-500" aria-hidden="true">•</span>
                    )}
                    {segment}
                  </Fragment>
                ))}
              </div>
              {(canFollow || (isOwnProfile && isAuthenticated && onOpenAccountSettings)) && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  {canFollow && (
                    visibleFollowState.status === 'error' ? (
                      <button
                        type="button"
                        onClick={retryFollowStatus}
                        disabled={followBusy}
                        className="inline-flex min-h-10 items-center rounded-full border border-[#26262E] bg-[#141418] px-5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-[#222228] disabled:opacity-60"
                      >
                        Tentar novamente
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleToggleFollow}
                        disabled={followBusy || visibleFollowState.status !== 'loaded'}
                        className={
                          knownFollow?.isFollowing
                            ? 'inline-flex min-h-10 items-center rounded-full border border-[#26262E] bg-[#141418] px-5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-[#222228] disabled:opacity-60'
                            : 'inline-flex min-h-10 items-center rounded-full bg-white px-5 text-sm font-semibold text-black transition-colors hover:bg-zinc-200 disabled:opacity-60'
                        }
                      >
                        {visibleFollowState.status === 'loading'
                          ? 'Carregando…'
                          : knownFollow?.isFollowing
                            ? 'Seguindo'
                            : 'Seguir'}
                      </button>
                    )
                  )}
                  {canFollow && (
                    <div ref={menuRef} className="relative">
                      <button
                        type="button"
                        title="Mais opções"
                        aria-label="Mais opções"
                        aria-expanded={menuOpen}
                        onClick={() => setMenuState({ username, open: !menuOpen })}
                        className="inline-flex size-10 items-center justify-center rounded-full border border-[#26262E] bg-[#141418] text-zinc-200 transition-colors hover:bg-[#222228]"
                      >
                        <MoreHorizontal className="size-5" />
                      </button>
                      {menuOpen && knownFollow?.isFollowing && (
                        <div className="absolute top-full right-0 left-auto z-20 mt-2 w-52 rounded-xl border border-[#26262E] bg-[#141418] py-1.5 shadow-2xl sm:right-auto sm:left-0">
                          <button
                            type="button"
                            onClick={handleToggleFollow}
                            disabled={followBusy}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-zinc-200 transition-colors hover:bg-[#222228] disabled:opacity-60"
                          >
                            <UserMinus className="size-4 text-zinc-400" aria-hidden="true" />
                            Deixar de seguir
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {isOwnProfile && isAuthenticated && onOpenAccountSettings && (
                    <button
                      type="button"
                      onClick={onOpenAccountSettings}
                      title="Configurações da conta"
                      aria-label="Configurações da conta"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#26262E] bg-[#141418] px-5 text-sm font-semibold text-zinc-200 transition-colors hover:bg-[#222228]"
                    >
                      <Settings className="size-4" aria-hidden="true" />
                      Configurações
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-10 px-4 py-6 pb-28 sm:px-6">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={showingLikes ? () => setLikesViewUsername(null) : onBack}
            title={showingLikes ? 'Voltar ao perfil' : 'Voltar à busca'}
            aria-label={showingLikes ? 'Voltar ao perfil' : 'Voltar à busca'}
            className={ghostActionClassName}
          >
            <ArrowLeft className="size-5" />
          </button>
        </div>

        {showingLikes ? (
          <ProfileLikesView
            username={username}
            currentTrackKey={currentTrackKey}
            isPlaying={isPlaying}
            likedIds={likedIds}
            onPlayTrack={onPlayTrack}
            onQueueTrack={onQueueTrack}
            onToggleLike={onToggleLike}
          />
        ) : (
          <>
            <ProfileTrackSection
              title="Músicas mais ouvidas"
              state={topTracks}
              emptyMessage="Ainda não há músicas mais ouvidas para exibir."
              onRetry={retryTopTracks}
              currentTrackKey={currentTrackKey}
              isPlaying={isPlaying}
              likedIds={likedIds}
              onPlayTrack={onPlayTrack}
              onQueueTrack={onQueueTrack}
              onToggleLike={onToggleLike}
            />
            <PublicPlaylistsSection
              state={playlists}
              onRetry={retryPlaylists}
              onOpenLikes={openLikes}
              likesCount={likesCount}
            />
            <PublicFollowersSection state={followers} onRetry={retryFollowers} sectionRef={followersRef} />
          </>
        )}
      </div>
      </main>
      <div
        aria-hidden={!isStickyHeaderVisible}
        className={`absolute inset-x-0 top-0 z-30 border-b border-[#222226] bg-[#0B0B0D] transition-all duration-200 ${
          isStickyHeaderVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none h-0 -translate-y-2 overflow-hidden border-none opacity-0'
        }`}
      >
        <div className="flex w-full items-center justify-between px-6 pt-15.5 pb-3.5">
          <h2 className="min-w-0 truncate text-lg font-bold tracking-tight text-white">{displayName}</h2>
          {publicPlaylistsCount !== null && (
            <span className="ml-4 shrink-0 text-xs whitespace-nowrap text-zinc-400">
              {publicPlaylistsCount} playlists públicas
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
