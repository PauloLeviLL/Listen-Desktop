import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Heart,
  Home,
  Library,
  ListFilter,
  ListMusic,
  Maximize2,
  MicVocal,
  Minimize2,
  PanelRight,
  Pause,
  Pin,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Users,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AlbumArt } from './covers.tsx';
import {
  DAILY_MIXES,
  FAVORITE_ALBUMS,
  FEED_FILTERS,
  INITIAL_LIKED,
  LIBRARY_FILTERS,
  LIBRARY_ITEMS,
  RECENT_ITEMS,
  TRACKS,
  getTrack,
  getTrackIndex,
} from './data.ts';
import type { CoverKey, FeedFilter, LibraryType, Track } from './data.ts';
import { INITIAL_PLAYER, formatTime, playerReducer } from './player.ts';

type PanelTab = 'nowPlaying' | 'queue';

const CARD_GRID = 'mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function fillStyle(percent: number): CSSProperties {
  return { '--fill': `${percent}%` } as CSSProperties;
}

/* ------------------------------------------------------------------ */
/* Peças pequenas                                                      */
/* ------------------------------------------------------------------ */

interface IconButtonProps {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

function IconButton({
  label,
  children,
  onClick,
  active,
  disabled,
  size = 'sm',
  className = '',
}: IconButtonProps) {
  const sizeClass = size === 'md' ? 'size-10' : size === 'xs' ? 'size-7' : 'size-8';
  const tone = active ? 'text-white' : 'text-white/65 hover:text-white';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${sizeClass} ${tone} ${className}`}
    >
      {children}
    </button>
  );
}

function SectionTitle({ title, eyebrow }: { title: string; eyebrow?: string }) {
  return (
    <div>
      {eyebrow && (
        <span className="block text-[11px] font-medium uppercase tracking-wider text-white/55">
          {eyebrow}
        </span>
      )}
      <h2 className="text-lg font-semibold tracking-tight text-white">{title}</h2>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="grid place-items-center rounded-lg border border-dashed border-white/20 bg-black/25 py-16 text-sm text-white/65">
      {message}
    </div>
  );
}

interface MediaCardProps {
  coverKey: CoverKey;
  title: string;
  subtitle: string;
  badge?: string;
  active: boolean;
  onPlay: () => void;
}

function MediaCard({ coverKey, title, subtitle, badge, active, onPlay }: MediaCardProps) {
  const overlay = active
    ? 'translate-y-0 opacity-100'
    : 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100';

  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex flex-col gap-2.5 rounded-lg bg-black/25 p-2.5 text-left transition-colors hover:bg-black/40"
    >
      <span className="relative block aspect-square w-full">
        <AlbumArt coverKey={coverKey} className="size-full rounded-md" />
        {badge && (
          <span className="absolute left-2 top-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {badge}
          </span>
        )}
        <span
          className={`absolute bottom-2 right-2 grid size-10 place-items-center rounded-full bg-white text-black shadow-lg transition duration-200 ${overlay}`}
        >
          {active ? (
            <Pause className="size-4 fill-current" />
          ) : (
            <Play className="ml-0.5 size-4 fill-current" />
          )}
        </span>
      </span>
      <span className="block min-w-0">
        <span className="block truncate text-[13px] font-semibold text-white">{title}</span>
        <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-white/65">
          {subtitle}
        </span>
      </span>
    </button>
  );
}

interface TrackRowProps {
  track: Track;
  index: number;
  current: boolean;
  playing: boolean;
  onPlay: () => void;
}

function TrackRow({ track, index, current, playing, onPlay }: TrackRowProps) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className="flex w-full items-center gap-4 px-4 py-2.5 text-left transition-colors hover:bg-white/10"
    >
      <span className="grid w-5 place-items-center text-xs tabular-nums text-white/60">
        {current && playing ? <Pause className="size-3.5 fill-current text-white" /> : index + 1}
      </span>
      <AlbumArt coverKey={track.coverKey} className="size-10 rounded" />
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-[13px] ${
            current ? 'font-semibold text-white' : 'font-medium text-white/90'
          }`}
        >
          {track.title}
        </span>
        <span className="block truncate text-xs text-white/65">{track.artist}</span>
      </span>
      <span className="hidden min-w-0 flex-1 truncate text-xs text-white/55 xl:block">
        {track.album}
      </span>
      <span className="text-xs tabular-nums text-white/60">{formatTime(track.duration)}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [player, dispatch] = useReducer(playerReducer, INITIAL_PLAYER);
  const [liked, setLiked] = useState<ReadonlySet<string>>(() => new Set(INITIAL_LIKED));

  const [feedFilter, setFeedFilter] = useState<FeedFilter>('Tudo');
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [libraryFilter, setLibraryFilter] = useState<LibraryType | null>(null);
  const [librarySearch, setLibrarySearch] = useState('');
  const [showLibrarySearch, setShowLibrarySearch] = useState(false);
  const [activeLibraryId, setActiveLibraryId] = useState('lib-1');
  const [panel, setPanel] = useState<PanelTab | null>('nowPlaying');

  const [volume, setVolume] = useState(76);
  const [muted, setMuted] = useState(false);

  const sidebarSearchRef = useRef<HTMLInputElement>(null);

  const track = getTrack(player.trackId);
  const isLiked = liked.has(track.id);
  const progress = (player.time / track.duration) * 100;
  const greeting = getGreeting();

  const quickShortcuts = useMemo(
    () => [
      ...RECENT_ITEMS,
      ...DAILY_MIXES.slice(0, 2).map((mix) => ({
        id: mix.id,
        title: mix.title,
        subtitle: mix.artists,
        coverKey: mix.coverKey,
        trackId: mix.trackId,
      })),
    ].slice(0, 6),
    [],
  );

  useEffect(() => {
    if (!player.playing) return;
    const id = window.setInterval(() => {
      dispatch({ type: 'tick', rand: Math.random() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [player.playing]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarExpanded(true);
        setShowLibrarySearch(true);
        window.requestAnimationFrame(() => sidebarSearchRef.current?.focus());
        return;
      }
      if (e.code !== 'Space') return;

      const target = e.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || target.isContentEditable) {
          return;
        }
      }
      e.preventDefault();
      dispatch({ type: 'toggle' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return LIBRARY_ITEMS.filter((item) => {
      const matchesType = libraryFilter === null || item.type === libraryFilter;
      const matchesQuery =
        !q || item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [libraryFilter, librarySearch]);

  const trackSearchResults = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return null;
    return TRACKS.filter((t) =>
      [t.title, t.artist, t.album].some((v) => v.toLowerCase().includes(q)),
    );
  }, [librarySearch]);

  const currentIndex = getTrackIndex(player.trackId);
  const upNext = [...TRACKS.slice(currentIndex + 1), ...TRACKS.slice(0, currentIndex)];
  const activeLine = track.lyrics.findLastIndex((line) => player.time >= line.time);

  const play = (trackId: string) => dispatch({ type: 'play', trackId });
  const isActive = (trackId: string) => player.trackId === trackId && player.playing;

  const openSidebarSearch = () => {
    setSidebarExpanded(true);
    setShowLibrarySearch(true);
    window.requestAnimationFrame(() => sidebarSearchRef.current?.focus());
  };

  const toggleLike = (trackId: string) => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const togglePanel = (tab: PanelTab) => setPanel((prev) => (prev === tab ? null : tab));

  const repeatLabel =
    player.repeat === 'off'
      ? 'Repetir: desligado'
      : player.repeat === 'all'
        ? 'Repetir: todas'
        : 'Repetir: faixa atual';

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  /* ---------------- Conteúdo do feed ---------------- */

  let feed: ReactNode;
  if (trackSearchResults && trackSearchResults.length > 0 && feedFilter === 'Músicas') {
    feed = (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-white">
            Músicas para “{librarySearch.trim()}”
          </h2>
          <span className="text-xs tabular-nums text-white/65">
            {trackSearchResults.length} encontradas
          </span>
        </div>
        <div className="divide-y divide-white/10 overflow-hidden rounded-lg border border-white/15 bg-black/30">
          {trackSearchResults.map((t) => (
            <TrackRow
              key={t.id}
              track={t}
              index={TRACKS.indexOf(t)}
              current={player.trackId === t.id}
              playing={player.playing}
              onPlay={() => play(t.id)}
            />
          ))}
        </div>
      </section>
    );
  } else if (feedFilter === 'Tudo') {
    feed = (
      <div className="space-y-6">
        <section className="space-y-3">
          <h1 className="text-[28px] font-bold tracking-tight text-white">{greeting}</h1>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quickShortcuts.map((item) => {
              const active = isActive(item.trackId);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => play(item.trackId)}
                  className="group flex h-16 items-center gap-3.5 overflow-hidden rounded-md bg-white/12 pr-3 text-left transition-colors hover:bg-white/20"
                >
                  <AlbumArt
                    coverKey={item.coverKey}
                    className="h-full w-16 rounded-none border-y-0 border-l-0"
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">
                    {item.title}
                  </span>
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-full bg-white text-black shadow transition-opacity ${
                      active
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                    }`}
                  >
                    {active ? (
                      <Pause className="size-3.5 fill-current" />
                    ) : (
                      <Play className="ml-0.5 size-3.5 fill-current" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <SectionTitle title="Seleções em destaque" />
          <div className={CARD_GRID}>
            {DAILY_MIXES.map((mix) => (
              <MediaCard
                key={mix.id}
                coverKey={mix.coverKey}
                title={mix.title}
                subtitle={mix.artists}
                badge={mix.number}
                active={isActive(mix.trackId)}
                onPlay={() => play(mix.trackId)}
              />
            ))}
          </div>
        </section>

        <section>
          <SectionTitle title="Álbuns" />
          <div className={CARD_GRID}>
            {FAVORITE_ALBUMS.map((album) => (
              <MediaCard
                key={album.id}
                coverKey={album.coverKey}
                title={album.title}
                subtitle={`${album.year} • ${album.artist}`}
                active={isActive(album.trackId)}
                onPlay={() => play(album.trackId)}
              />
            ))}
          </div>
        </section>
      </div>
    );
  } else if (feedFilter === 'Músicas') {
    const rows = trackSearchResults ?? TRACKS;
    feed = (
      <section className="space-y-3">
        <SectionTitle title="Todas as músicas" />
        {rows.length === 0 ? (
          <EmptyState message="Nenhuma faixa corresponde ao filtro atual." />
        ) : (
          <div className="divide-y divide-white/10 overflow-hidden rounded-lg border border-white/15 bg-black/30">
            {rows.map((t, i) => (
              <TrackRow
                key={t.id}
                track={t}
                index={i}
                current={player.trackId === t.id}
                playing={player.playing}
                onPlay={() => play(t.id)}
              />
            ))}
          </div>
        )}
      </section>
    );
  } else {
    feed = <EmptyState message={`Nada em “${feedFilter}” por enquanto.`} />;
  }

  /* ---------------- Render ---------------- */

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-white">
      {/* ============ Área principal ============ */}
      <div className="flex min-h-0 flex-1 gap-2 bg-canvas px-2 pt-2">
        {/* ---- Coluna esquerda: Navegação + Biblioteca ---- */}
        <div
          className={`flex shrink-0 flex-col gap-2 transition-all duration-200 ${
            sidebarExpanded ? 'w-72 xl:w-80' : 'w-18'
          }`}
        >
          <nav
            aria-label="Navegação principal"
            className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-line bg-panel p-3.5"
          >
            <button
              type="button"
              onClick={() => {
                setLibrarySearch('');
                setFeedFilter('Tudo');
              }}
              className={`flex items-center gap-3.5 text-left text-sm font-semibold transition-colors ${
                feedFilter === 'Tudo' ? 'text-white' : 'text-white/70 hover:text-white'
              } ${sidebarExpanded ? 'px-1' : 'justify-center'}`}
            >
              <Home className="size-5 shrink-0" />
              {sidebarExpanded && <span>Início</span>}
            </button>

            <button
              type="button"
              onClick={openSidebarSearch}
              className={`flex items-center gap-3.5 text-left text-sm font-semibold text-white/70 transition-colors hover:text-white ${
                sidebarExpanded ? 'px-1' : 'justify-center'
              }`}
            >
              <Search className="size-5 shrink-0" />
              {sidebarExpanded && <span>Buscar</span>}
            </button>
          </nav>

          <aside className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel">
            {sidebarExpanded ? (
              <>
                <div className="flex items-center justify-between px-4 pb-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setLibraryFilter(null)}
                    className="flex items-center gap-2.5 text-white/85 transition-colors hover:text-white"
                  >
                    <Library className="size-5" />
                    <span className="text-sm font-semibold tracking-tight">Sua Biblioteca</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <IconButton label="Criar item" className="hover:bg-white/10">
                      <Plus className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Recolher biblioteca"
                      onClick={() => {
                        setSidebarExpanded(false);
                        setShowLibrarySearch(false);
                      }}
                      className="hover:bg-white/10"
                    >
                      <Minimize2 className="size-3.5" />
                    </IconButton>
                  </div>
                </div>

                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-3">
                  {LIBRARY_FILTERS.map((filter) => {
                    const active = libraryFilter === filter;
                    return (
                      <button
                        key={filter}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setLibraryFilter((prev) => (prev === filter ? null : filter))}
                        className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-white text-black'
                            : 'bg-gunmetal/75 text-white/85 hover:bg-iron-grey/70'
                        }`}
                      >
                        {filter}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 px-4 pb-2">
                  {showLibrarySearch ? (
                    <div className="flex flex-1 items-center gap-2 rounded-md border border-iron-grey/60 bg-gunmetal/65 px-2.5 py-1">
                      <Search className="size-3.5 shrink-0 text-white/65" />
                      <input
                        ref={sidebarSearchRef}
                        type="text"
                        value={librarySearch}
                        onChange={(e) => setLibrarySearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setLibrarySearch('');
                            setShowLibrarySearch(false);
                            e.currentTarget.blur();
                          }
                        }}
                        aria-label="Buscar na biblioteca e músicas"
                        placeholder="Buscar"
                        className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-white/45"
                      />
                      <button
                        type="button"
                        aria-label="Fechar busca"
                        onClick={() => {
                          setLibrarySearch('');
                          setShowLibrarySearch(false);
                        }}
                        className="text-white/55 transition-colors hover:text-white"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <IconButton
                      label="Buscar na biblioteca"
                      size="xs"
                      onClick={openSidebarSearch}
                      className="hover:bg-white/10"
                    >
                      <Search className="size-3.5" />
                    </IconButton>
                  )}
                  <button
                    type="button"
                    className="flex shrink-0 items-center gap-1.5 text-xs text-white/65 transition-colors hover:text-white"
                  >
                    Recentes
                    <ListFilter className="size-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 pb-2 pt-3">
                <IconButton
                  label="Expandir biblioteca"
                  onClick={() => setSidebarExpanded(true)}
                  className="hover:bg-white/10"
                >
                  <Library className="size-5" />
                </IconButton>
                <IconButton
                  label="Expandir nomes"
                  size="xs"
                  onClick={() => setSidebarExpanded(true)}
                  className="hover:bg-white/10"
                >
                  <Maximize2 className="size-3.5" />
                </IconButton>
              </div>
            )}

            <div
              className={`min-h-0 flex-1 overflow-y-auto pb-3 ${
                sidebarExpanded
                  ? 'space-y-0.5 px-2'
                  : 'flex flex-col items-center space-y-1.5 px-2'
              }`}
            >
              {filteredLibrary.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-white/45">Nada encontrado.</p>
              )}
              {filteredLibrary.map((item) => {
                const selected = activeLibraryId === item.id;
                const playingNow = isActive(item.trackId);

                if (!sidebarExpanded) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.title}
                      title={item.title}
                      onClick={() => {
                        setActiveLibraryId(item.id);
                        setSidebarExpanded(true);
                        play(item.trackId);
                      }}
                      className={`group relative grid size-12 shrink-0 place-items-center rounded-lg transition-colors ${
                        selected ? 'ring-1 ring-pale-slate/60' : 'hover:bg-gunmetal/60'
                      }`}
                    >
                      {item.isLikedCollection ? (
                        <span className="grid size-12 place-items-center rounded-md border border-iron-grey/50 bg-gunmetal">
                          <Heart className="size-5 fill-white text-white" />
                        </span>
                      ) : (
                        <AlbumArt
                          coverKey={item.coverKey}
                          className={`size-12 ${item.isArtist ? 'rounded-full' : 'rounded-md'}`}
                        />
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveLibraryId(item.id);
                      play(item.trackId);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                      selected ? 'bg-gunmetal/80' : 'hover:bg-gunmetal/45'
                    }`}
                  >
                    {item.isLikedCollection ? (
                      <span className="grid size-12 shrink-0 place-items-center rounded-md border border-iron-grey/50 bg-gunmetal">
                        <Heart className="size-5 fill-white text-white" />
                      </span>
                    ) : (
                      <AlbumArt
                        coverKey={item.coverKey}
                        className={`size-12 ${item.isArtist ? 'rounded-full' : 'rounded-md'}`}
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[13px] ${
                          playingNow ? 'font-semibold text-white' : 'font-medium text-white/95'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-pale-slate">
                        {item.pinned && <Pin className="size-3 shrink-0 rotate-45 text-white/80" />}
                        <span className="truncate">{item.subtitle}</span>
                      </span>
                    </span>
                    {playingNow && (
                      <span className="flex h-3 shrink-0 items-end gap-0.5 pr-1" aria-label="Tocando">
                        <span className="h-2.5 w-0.5 animate-pulse bg-white" />
                        <span className="h-3 w-0.5 animate-pulse bg-white" />
                        <span className="h-2 w-0.5 animate-pulse bg-white" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* ---- Feed central (álbuns e músicas) ---- */}
        <main className="catalog-panel-gradient flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
          <div className="flex shrink-0 items-center justify-between gap-4 px-5 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <IconButton label="Voltar" className="bg-black/45 text-white hover:bg-black/65">
                <ChevronLeft className="size-4" />
              </IconButton>
              <IconButton label="Avançar" disabled className="bg-black/45 text-white">
                <ChevronRight className="size-4" />
              </IconButton>
            </div>

            <div className="flex items-center gap-2">
              <IconButton label="Notificações" className="bg-black/45 text-white hover:bg-black/65">
                <Bell className="size-4" />
              </IconButton>
              <IconButton
                label="Atividade de amigos"
                className="bg-black/45 text-white hover:bg-black/65"
              >
                <Users className="size-4" />
              </IconButton>
              <button
                type="button"
                aria-label="Perfil"
                title="Perfil"
                className="grid size-8 place-items-center rounded-full bg-black/55 text-[11px] font-semibold tracking-wider text-white transition-colors hover:bg-black/75"
              >
                PL
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 px-5 pb-3">
            {FEED_FILTERS.map((pill) => {
              const active = feedFilter === pill;
              return (
                <button
                  key={pill}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFeedFilter(pill)}
                  className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-black/35 text-white/85 hover:bg-black/55'
                  }`}
                >
                  {pill}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{feed}</div>
        </main>

        {/* ---- Reproduzindo agora / Fila ---- */}
        {panel !== null && (
          <aside className="hidden w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:flex xl:w-85">
            <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
              <span className="truncate text-sm font-semibold">
                {panel === 'queue' ? 'Fila de reprodução' : track.contextTitle}
              </span>
              <div className="flex items-center gap-1">
                <IconButton label="Mais opções" size="xs" className="hover:bg-white/10">
                  <Ellipsis className="size-4" />
                </IconButton>
                <IconButton
                  label="Fechar painel"
                  size="xs"
                  onClick={() => setPanel(null)}
                  className="hover:bg-white/10"
                >
                  <X className="size-4" />
                </IconButton>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5">
              {panel === 'queue' ? (
                <>
                  <div className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                      Tocando agora
                    </h3>
                    <div className="flex items-center gap-3 rounded-lg border border-line bg-gunmetal/65 p-2.5">
                      <AlbumArt coverKey={track.coverKey} className="size-11 rounded-md" />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold">{track.title}</div>
                        <div className="truncate text-xs text-pale-slate">{track.artist}</div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                      Próximas na fila
                    </h3>
                    {upNext.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => play(t.id)}
                        className="flex w-full items-center justify-between gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-gunmetal/60"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <AlbumArt coverKey={t.coverKey} className="size-10 rounded" />
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-white/95">
                              {t.title}
                            </span>
                            <span className="block truncate text-xs text-pale-slate">{t.artist}</span>
                          </span>
                        </span>
                        <span className="text-[11px] tabular-nums text-pale-slate">
                          {formatTime(t.duration)}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <AlbumArt coverKey={track.coverKey} className="aspect-square w-full rounded-lg" />

                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-semibold tracking-tight">{track.title}</h2>
                      <p className="truncate text-sm text-pale-slate">{track.artist}</p>
                    </div>
                    <IconButton
                      label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
                      active={isLiked}
                      size="md"
                      onClick={() => toggleLike(track.id)}
                      className="hover:bg-white/10"
                    >
                      <Heart className={`size-5 ${isLiked ? 'fill-white' : ''}`} />
                    </IconButton>
                  </div>

                  <section className="space-y-2.5 rounded-lg border border-line bg-gunmetal/55 p-3.5">
                    <h3 className="text-[12px] font-semibold text-white/90">Letra</h3>
                    {track.lyrics.length === 0 ? (
                      <p className="text-[12.5px] text-pale-slate">Letra indisponível para esta faixa.</p>
                    ) : (
                      <div className="space-y-2">
                        {track.lyrics.map((line, index) => (
                          <button
                            key={line.time}
                            type="button"
                            onClick={() => dispatch({ type: 'seek', time: line.time })}
                            className={`block w-full text-left text-[14px] font-medium leading-snug transition-colors ${
                              index === activeLine ? 'text-white' : 'text-white/40 hover:text-white/75'
                            }`}
                          >
                            {line.text}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-2.5 rounded-lg border border-line bg-gunmetal/55 p-3.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[12px] font-semibold text-white/90">Créditos</h3>
                      <span className="truncate text-[11px] text-pale-slate">{track.album}</span>
                    </div>
                    <div className="space-y-2">
                      {track.credits.map((credit) => (
                        <div key={`${credit.role}-${credit.name}`}>
                          <div className="text-[12.5px] font-medium text-white/95">{credit.name}</div>
                          <div className="text-xs text-pale-slate">{credit.role}</div>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ============ Barra do player ============ */}
      <footer className="shrink-0 bg-canvas px-2 py-2">
        <div className="glass grid h-20 grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-4 rounded-xl px-4">
          {/* Faixa atual */}
          <div className="flex min-w-0 items-center gap-3">
            <AlbumArt coverKey={track.coverKey} className="size-12 rounded-md" />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold">{track.title}</div>
              <div className="truncate text-xs text-pale-slate">{track.artist}</div>
            </div>
            <IconButton
              label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
              active={isLiked}
              onClick={() => toggleLike(track.id)}
            >
              <Heart className={`size-4 ${isLiked ? 'fill-white' : ''}`} />
            </IconButton>
          </div>

          {/* Controles + progresso */}
          <div className="flex min-w-0 flex-col items-center gap-1.5">
            <div className="flex items-center gap-4">
              <IconButton
                label={player.shuffle ? 'Ordem aleatória: ligada' : 'Ordem aleatória: desligada'}
                active={player.shuffle}
                onClick={() => dispatch({ type: 'toggleShuffle' })}
              >
                <Shuffle className="size-4" />
              </IconButton>
              <IconButton label="Anterior" onClick={() => dispatch({ type: 'prev' })} className="text-white/85">
                <SkipBack className="size-4 fill-current" />
              </IconButton>
              <button
                type="button"
                aria-label={player.playing ? 'Pausar' : 'Reproduzir'}
                onClick={() => dispatch({ type: 'toggle' })}
                className="grid size-9 place-items-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
              >
                {player.playing ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-4 fill-current" />
                )}
              </button>
              <IconButton
                label="Próxima"
                onClick={() => dispatch({ type: 'next', rand: Math.random() })}
                className="text-white/85"
              >
                <SkipForward className="size-4 fill-current" />
              </IconButton>
              <IconButton
                label={repeatLabel}
                active={player.repeat !== 'off'}
                onClick={() => dispatch({ type: 'cycleRepeat' })}
              >
                {player.repeat === 'one' ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
              </IconButton>
            </div>

            <div className="flex w-full max-w-xl items-center gap-2.5">
              <span className="w-9 text-right text-[11px] tabular-nums text-pale-slate">
                {formatTime(player.time)}
              </span>
              <input
                type="range"
                className="range min-w-0 flex-1"
                aria-label="Progresso da faixa"
                min={0}
                max={track.duration}
                step={1}
                value={player.time}
                onChange={(e) => dispatch({ type: 'seek', time: Number(e.currentTarget.value) })}
                style={fillStyle(progress)}
              />
              <span className="w-9 text-right text-[11px] tabular-nums text-pale-slate">
                {formatTime(track.duration)}
              </span>
            </div>
          </div>

          {/* Painéis, dispositivo e volume */}
          <div className="flex items-center justify-end gap-1">
            <IconButton
              label="Letra e música atual"
              active={panel === 'nowPlaying'}
              onClick={() => togglePanel('nowPlaying')}
            >
              <MicVocal className="size-4" />
            </IconButton>
            <IconButton
              label="Fila de reprodução"
              active={panel === 'queue'}
              onClick={() => togglePanel('queue')}
            >
              <ListMusic className="size-4" />
            </IconButton>
            <IconButton label="Conectar a um dispositivo">
              <Speaker className="size-4" />
            </IconButton>
            <div className="ml-1 flex items-center gap-1">
              <IconButton label={muted ? 'Ativar som' : 'Silenciar'} onClick={() => setMuted((m) => !m)}>
                <VolumeIcon className="size-4" />
              </IconButton>
              <input
                type="range"
                className="range w-24"
                aria-label="Volume"
                min={0}
                max={100}
                step={1}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setVolume(Number(e.currentTarget.value));
                  setMuted(false);
                }}
                style={fillStyle(muted ? 0 : volume)}
              />
            </div>
            <span className="hidden xl:block">
              <IconButton
                label={panel === null ? 'Mostrar painel lateral' : 'Ocultar painel lateral'}
                onClick={() => setPanel((prev) => (prev === null ? 'nowPlaying' : null))}
              >
                <PanelRight className="size-4" />
              </IconButton>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}