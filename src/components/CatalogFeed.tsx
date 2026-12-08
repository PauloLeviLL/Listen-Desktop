import { useState, type ReactNode } from 'react';
import { Heart, ListMusic, Pause, Play, Plus, Search, Trash2 } from 'lucide-react';
import { AlbumArt, type CoverKey } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
  type PlaylistSummary,
} from '../services/listenApi.ts';

export type SectionTab = 'Tudo' | 'Músicas' | 'Fila' | 'Curtidas' | 'Histórico';

const SECTION_TABS: SectionTab[] = ['Tudo', 'Músicas', 'Fila', 'Curtidas', 'Histórico'];
const CARD_GRID =
  'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
const FALLBACK_KEYS: readonly CoverKey[] = [
  'mix01',
  'mix02',
  'mix03',
  'mix04',
  'polyphia',
  'infinito',
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

interface MediaCardProps {
  track: CatalogTrack;
  coverKey: CoverKey;
  badge?: string;
  active: boolean;
  onPlay: () => void;
}

function MediaCard({ track, coverKey, badge, active, onPlay }: MediaCardProps) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className={`group flex flex-col gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
        active
          ? 'border-white/20 bg-surface'
          : 'border-transparent bg-surface/60 hover:border-line hover:bg-surface'
      }`}
    >
      <span className="relative block aspect-square w-full overflow-hidden rounded-md">
        <AlbumArt
          artworkUrl={track.artworkUrl}
          alt={track.title}
          coverKey={coverKey}
          className="size-full rounded-md"
        />
        {badge && (
          <span className="absolute left-2 top-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {badge}
          </span>
        )}
        <span
          className={`absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-white text-black shadow-md transition-opacity ${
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
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-white">
          {track.title}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-pale-slate">
          {track.artist}
        </span>
      </span>
    </button>
  );
}

interface TrackRowProps {
  track: CatalogTrack;
  index: number;
  coverKey: CoverKey;
  current: boolean;
  playing: boolean;
  liked: boolean;
  playlists: readonly PlaylistSummary[];
  onPlay: () => void;
  onToggleLike: () => void;
  onAddToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onQuickCreatePlaylistAndAdd: (name: string, track: CatalogTrack) => void;
}

function TrackRow({
  track,
  index,
  coverKey,
  current,
  playing,
  liked,
  playlists,
  onPlay,
  onToggleLike,
  onAddToPlaylist,
  onQuickCreatePlaylistAndAdd,
}: TrackRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [creatingName, setCreatingName] = useState('');

  const filteredPlaylists = playlists.filter((p) =>
    p.name.toLowerCase().includes(filterText.trim().toLowerCase()),
  );

  return (
    <div
      className={`group relative flex items-center gap-3.5 px-4 py-2.5 transition-colors ${
        current || menuOpen ? 'bg-surface' : 'hover:bg-surface/70'
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
      >
        <span className="grid w-5 shrink-0 place-items-center text-xs tabular-nums text-pale-slate">
          {current && playing ? (
            <span className="flex h-3 items-end gap-0.5" aria-label="Tocando">
              <span className="eq-bar-live h-3 w-0.5 bg-white" />
              <span
                className="eq-bar-live h-3 w-0.5 bg-white"
                style={{ animationDelay: '0.22s' }}
              />
              <span
                className="eq-bar-live h-3 w-0.5 bg-white"
                style={{ animationDelay: '0.44s' }}
              />
            </span>
          ) : (
            index + 1
          )}
        </span>
        <AlbumArt
          artworkUrl={track.artworkUrl}
          alt={track.title}
          coverKey={coverKey}
          className="size-10 shrink-0 rounded"
        />
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-[13px] ${
              current ? 'font-semibold text-white' : 'font-medium text-white/90'
            }`}
          >
            {track.title}
          </span>
          <span className="block truncate text-xs text-pale-slate">{track.artist}</span>
        </span>
        <span className="hidden min-w-0 flex-1 truncate text-xs text-pale-slate/80 xl:block">
          {track.album}
        </span>
      </button>

      {!track.isLocal && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={liked ? 'Remover das curtidas' : 'Curtir faixa'}
            onClick={onToggleLike}
            className={`grid size-7 shrink-0 place-items-center rounded-full transition-opacity ${
              liked
                ? 'text-white opacity-100'
                : 'text-white/55 opacity-0 hover:text-white group-hover:opacity-100'
            }`}
          >
            <Heart className={`size-3.5 ${liked ? 'fill-white' : ''}`} />
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="Adicionar à playlist"
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setFilterText('');
              }}
              className={`grid size-7 shrink-0 place-items-center rounded-full border border-line bg-panel text-white/75 transition-all hover:border-white/30 hover:text-white ${
                menuOpen
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              }`}
            >
              <Plus className="size-3.5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-8 z-30 w-60 rounded-lg border border-line bg-[#121215] p-2 shadow-2xl">
                <div className="mb-1.5 flex items-center gap-1.5 rounded border border-line bg-panel px-2 py-1">
                  <Search className="size-3.5 text-pale-slate" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Procurar uma playlist"
                    className="w-full bg-transparent text-xs text-white placeholder-pale-slate/70 outline-none"
                  />
                </div>

                <div className="mb-1.5 flex items-center gap-1">
                  <input
                    type="text"
                    value={creatingName}
                    onChange={(e) => setCreatingName(e.target.value)}
                    placeholder="Nova playlist..."
                    className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 text-xs text-white placeholder-pale-slate/70 outline-none focus:border-white/30"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!creatingName.trim()) return;
                      onQuickCreatePlaylistAndAdd(creatingName.trim(), track);
                      setCreatingName('');
                      setMenuOpen(false);
                    }}
                    className="h-7 rounded bg-white px-2 text-[11px] font-semibold text-black hover:bg-zinc-200"
                  >
                    Criar
                  </button>
                </div>

                <div className="max-h-40 space-y-0.5 overflow-y-auto border-t border-line pt-1">
                  {filteredPlaylists.length === 0 ? (
                    <p className="px-2 py-2 text-center text-[11px] text-pale-slate">
                      Nenhuma playlist encontrada
                    </p>
                  ) : (
                    filteredPlaylists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddToPlaylist(pl.id, track);
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-white transition-colors hover:bg-surface"
                      >
                        <ListMusic className="size-3.5 shrink-0 text-pale-slate" />
                        <span className="truncate">{pl.name}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-pale-slate">
        {formatTime(track.durationSeconds)}
      </span>
    </div>
  );
}

interface CatalogFeedProps {
  section: SectionTab;
  searchQuery: string;
  trendingTracks: readonly CatalogTrack[];
  searchResults: readonly CatalogTrack[];
  likedTracks: readonly CatalogTrack[];
  historyTracks: readonly CatalogTrack[];
  queueTracks: readonly CatalogTrack[];
  playlists: readonly PlaylistSummary[];
  currentTrackKey: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  likedIds: ReadonlySet<string>;
  onSelectSection: (tab: SectionTab) => void;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onToggleLike: (track: CatalogTrack) => void;
  onClearHistory: () => void;
  onAddTrackToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onQuickCreatePlaylistAndAdd: (name: string, track: CatalogTrack) => void;
}

export function CatalogFeed({
  section,
  searchQuery,
  trendingTracks,
  searchResults,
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
  onToggleLike,
  onClearHistory,
  onAddTrackToPlaylist,
  onQuickCreatePlaylistAndAdd,
}: CatalogFeedProps) {
  const greeting = getGreeting();
  const trimmedQuery = searchQuery.trim();
  const isActive = (track: CatalogTrack) =>
    currentTrackKey === getTrackKey(track) && isPlaying;

  let content: ReactNode;

  if (error) {
    content = (
      <div className="rounded-lg border border-red-900/70 bg-surface px-4 py-3 text-xs text-red-300">
        {error}
      </div>
    );
  } else if (isLoading && trendingTracks.length === 0) {
    content = (
      <div className="rounded-lg border border-line bg-panel py-14 text-center text-xs text-pale-slate">
        Carregando catálogo...
      </div>
    );
  } else if (trimmedQuery && section === 'Tudo') {
    content = (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-white">
            Resultados para “{trimmedQuery}”
          </h2>
          <span className="text-xs tabular-nums text-pale-slate">
            {searchResults.length} {searchResults.length === 1 ? 'faixa' : 'faixas'}
          </span>
        </div>
        {searchResults.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line py-14 text-center text-sm text-pale-slate">
            Nenhuma faixa encontrada.
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {searchResults.map((t, i) => {
              const key = getTrackKey(t);
              return (
                <TrackRow
                  key={key}
                  track={t}
                  index={i}
                  coverKey={FALLBACK_KEYS[i % FALLBACK_KEYS.length]}
                  current={currentTrackKey === key}
                  playing={isPlaying}
                  liked={likedIds.has(t.externalId)}
                  playlists={playlists}
                  onPlay={() => onPlayTrack(t, searchResults)}
                  onToggleLike={() => onToggleLike(t)}
                  onAddToPlaylist={onAddTrackToPlaylist}
                  onQuickCreatePlaylistAndAdd={onQuickCreatePlaylistAndAdd}
                />
              );
            })}
          </div>
        )}
      </section>
    );
  } else if (section === 'Tudo') {
    const recentSpotlight = historyTracks.slice(0, 5);
    const spotlight = trendingTracks.slice(0, 5);
    const moreTrending = trendingTracks.slice(5, 15);

    content = (
      <div className="space-y-7">
        {recentSpotlight.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                  {greeting}
                </span>
                <h1 className="text-xl font-semibold tracking-tight text-white">
                  Tocados recentemente
                </h1>
              </div>
              <button
                type="button"
                onClick={() => onSelectSection('Histórico')}
                className="text-xs font-medium text-pale-slate transition-colors hover:text-white"
              >
                Ver tudo
              </button>
            </div>
            <div className={CARD_GRID}>
              {recentSpotlight.map((track, idx) => (
                <MediaCard
                  key={getTrackKey(track)}
                  track={track}
                  coverKey={FALLBACK_KEYS[idx % FALLBACK_KEYS.length]}
                  active={isActive(track)}
                  onPlay={() => onPlayTrack(track, historyTracks)}
                />
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          {recentSpotlight.length === 0 && (
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
              {greeting}
            </span>
          )}
          <h2 className="text-xl font-semibold tracking-tight text-white">
            Em alta na Audius
          </h2>
          <div className={CARD_GRID}>
            {spotlight.map((track, idx) => (
              <MediaCard
                key={getTrackKey(track)}
                track={track}
                coverKey={FALLBACK_KEYS[idx % FALLBACK_KEYS.length]}
                badge={`0${idx + 1}`}
                active={isActive(track)}
                onPlay={() => onPlayTrack(track, trendingTracks)}
              />
            ))}
          </div>
        </section>

        {moreTrending.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight text-white">
              Mais faixas em destaque
            </h2>
            <div className={CARD_GRID}>
              {moreTrending.map((track, idx) => (
                <MediaCard
                  key={getTrackKey(track)}
                  track={track}
                  coverKey={FALLBACK_KEYS[(idx + 1) % FALLBACK_KEYS.length]}
                  active={isActive(track)}
                  onPlay={() => onPlayTrack(track, trendingTracks)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  } else {
    const activeList: readonly CatalogTrack[] =
      section === 'Fila'
        ? queueTracks
        : section === 'Curtidas'
          ? likedTracks
          : section === 'Histórico'
            ? historyTracks
            : trendingTracks;

    const heading =
      section === 'Fila'
        ? `Fila (${activeList.length})`
        : section === 'Curtidas'
          ? `Curtidas (${activeList.length})`
          : section === 'Histórico'
            ? `Histórico (${activeList.length})`
            : `Todas em alta (${activeList.length})`;

    content = (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-white">{heading}</h2>
          {section === 'Histórico' && historyTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-pale-slate transition-colors hover:border-red-500/40 hover:text-red-200"
            >
              <Trash2 className="size-3.5" />
              Limpar histórico
            </button>
          )}
        </div>

        {activeList.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line py-14 text-center text-sm text-pale-slate">
            Nenhuma faixa por aqui ainda.
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {activeList.map((t, i) => {
              const key = getTrackKey(t);
              return (
                <TrackRow
                  key={key}
                  track={t}
                  index={i}
                  coverKey={FALLBACK_KEYS[i % FALLBACK_KEYS.length]}
                  current={currentTrackKey === key}
                  playing={isPlaying}
                  liked={likedIds.has(t.externalId)}
                  playlists={playlists}
                  onPlay={() => onPlayTrack(t, activeList)}
                  onToggleLike={() => onToggleLike(t)}
                  onAddToPlaylist={onAddTrackToPlaylist}
                  onQuickCreatePlaylistAndAdd={onQuickCreatePlaylistAndAdd}
                />
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return (
    <main className="catalog-panel-gradient flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTION_TABS.map((tab) => {
            const active = section === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectSection(tab)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-surface text-pale-slate hover:bg-gunmetal hover:text-white'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{content}</div>
    </main>
  );
}