import { Fragment, useEffect, useRef, useState, type UIEvent } from 'react';
import { ArrowLeft, Heart, ListPlus, MoreHorizontal, Pause, Play, Settings } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import { IconButton } from './IconButton.tsx';
import {
  formatTime,
  getPublicProfileFollowers,
  getPublicProfileLikes,
  getPublicProfilePlaylists,
  getPublicProfileTopTracks,
  getTrackKey,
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
}

export type PublicProfileSectionState<T> = {
  status: 'loading' | 'loaded' | 'error';
  items: T[];
};

type SectionState<T> = PublicProfileSectionState<T> & { username: string; version: number };

const loadTopTracks = (username: string) => getPublicProfileTopTracks(username).then((page) => page.items);
const loadLikes = (username: string) => getPublicProfileLikes(username).then((page) => page.items);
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
  const [failed, setFailed] = useState(!avatarUrl);
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#2A2A32] bg-[#18181D] text-4xl font-bold text-zinc-400 shadow-2xl ${className}`}
    >
      {avatarUrl && !failed ? (
        <img src={avatarUrl} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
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
  collapsible = false,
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
  collapsible?: boolean;
}) {
  const [showAllTracks, setShowAllTracks] = useState(false);
  const tracks = state.items.map(toCatalogTrack);
  const visibleTracks = collapsible && !showAllTracks ? tracks.slice(0, 4) : tracks;

  return (
    <PublicProfileSectionFrame
      title={title}
      state={state}
      emptyMessage={emptyMessage}
      onRetry={onRetry}
      action={
        collapsible && tracks.length > 4 ? (
          <button
            type="button"
            onClick={() => setShowAllTracks((prev) => !prev)}
            className="shrink-0 text-xs font-semibold text-zinc-400 transition-colors hover:text-white"
          >
            {showAllTracks ? 'Mostrar menos' : 'Mostrar tudo'}
          </button>
        ) : undefined
      }
    >
      {() => (
        <div className="flex flex-col">
          {visibleTracks.map((track, index) => {
            const key = getTrackKey(track);
            const isCurrent = currentTrackKey === key;
            const isLiked = likedIds.has(track.externalId);
            return (
              <div
                key={key}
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
                  onClick={() => onPlayTrack(track, tracks)}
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
          })}
        </div>
      )}
    </PublicProfileSectionFrame>
  );
}

function PublicPlaylistsSection({
  state,
  onRetry,
}: {
  state: SectionState<PublicProfilePlaylist>;
  onRetry: () => void;
}) {
  return (
    <PublicProfileSectionFrame
      title="Playlists públicas"
      state={state}
      emptyMessage="Este usuário ainda não publicou playlists."
      onRetry={onRetry}
    >
      {(playlists) => (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {playlists.map((playlist) => (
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
    </PublicProfileSectionFrame>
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
}: PublicListenUserPageProps) {
  const [topTracks, retryTopTracks] = useProfileSection(username, loadTopTracks);
  const [likes, retryLikes] = useProfileSection(username, loadLikes);
  const [playlists, retryPlaylists] = useProfileSection(username, loadPlaylists);
  const [followers, retryFollowers] = useProfileSection(username, loadFollowers);
  const [isStickyHeaderVisible, setIsStickyHeaderVisible] = useState(false);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const followersRef = useRef<HTMLDivElement | null>(null);
  const displayName = profile?.displayName || username;
  const publicPlaylistsCount = playlists.status === 'loaded' ? playlists.items.length : null;

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [username]);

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
            {profile.followersCount} seguidores
          </button>,
          <span key="following">{profile.followingCount} seguindo</span>,
        ]
      : []),
  ];

  return (
    <main
      ref={scrollContainerRef}
      onScroll={handleScroll}
      className="relative z-10 min-w-0 flex-1 scroll-smooth overflow-y-auto bg-[#0B0B0D]"
    >
      <div
        aria-hidden={!isStickyHeaderVisible}
        className={`sticky top-15.5 z-30 flex items-center justify-between border-b border-[#222226] bg-[#0B0B0D]/80 px-6 py-3.5 backdrop-blur-xl transition-all duration-200 ${
          isStickyHeaderVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none h-0 -translate-y-2 overflow-hidden border-none py-0 opacity-0'
        }`}
      >
        <h2 className="truncate text-lg font-bold tracking-tight text-white">{displayName}</h2>
        {publicPlaylistsCount !== null && (
          <span className="ml-4 shrink-0 text-xs whitespace-nowrap text-zinc-400">
            {publicPlaylistsCount} playlists públicas
          </span>
        )}
      </div>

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
            </div>
          </div>
        </div>
      )}

      <div className="space-y-10 px-4 py-6 pb-28 sm:px-6">
        <div className="relative flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            title="Voltar à busca"
            aria-label="Voltar à busca"
            className={ghostActionClassName}
          >
            <ArrowLeft className="size-5" />
          </button>
          <button type="button" title="Editar perfil" aria-label="Editar perfil" className={ghostActionClassName}>
            <Settings className="size-5" />
          </button>
          <button type="button" title="Mais opções" aria-label="Mais opções" className={ghostActionClassName}>
            <MoreHorizontal className="size-5" />
          </button>
        </div>

        <ProfileTrackSection
          title="Músicas mais tocadas este mês"
          state={topTracks}
          emptyMessage="Ainda não há músicas mais ouvidas para exibir."
          onRetry={retryTopTracks}
          currentTrackKey={currentTrackKey}
          isPlaying={isPlaying}
          likedIds={likedIds}
          onPlayTrack={onPlayTrack}
          onQueueTrack={onQueueTrack}
          onToggleLike={onToggleLike}
          collapsible
        />
        <ProfileTrackSection
          title="Músicas curtidas"
          state={likes}
          emptyMessage="Este usuário ainda não tem músicas curtidas."
          onRetry={retryLikes}
          currentTrackKey={currentTrackKey}
          isPlaying={isPlaying}
          likedIds={likedIds}
          onPlayTrack={onPlayTrack}
          onQueueTrack={onQueueTrack}
          onToggleLike={onToggleLike}
        />
        <PublicPlaylistsSection state={playlists} onRetry={retryPlaylists} />
        <PublicFollowersSection state={followers} onRetry={retryFollowers} sectionRef={followersRef} />
      </div>
    </main>
  );
}
