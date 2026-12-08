import { useState } from 'react';
import {
  Clock,
  Heart,
  ListPlus,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
  type PlaylistSummary,
  type RecommendationShelf,
} from '../services/listenApi.ts';

export type SectionTab = 'Tudo' | 'Recomendado' | 'Em Alta' | 'Curtidas' | 'Histórico';

export interface CatalogFeedProps {
  section: SectionTab;
  searchQuery: string;
  trendingTracks: CatalogTrack[];
  recommendationShelves: RecommendationShelf[];
  searchResults: CatalogTrack[];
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

export function CatalogFeed({
  section,
  searchQuery,
  trendingTracks,
  recommendationShelves,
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
  const isSearching = trimmedQuery.length > 0;

  const renderTrackRow = (
    track: CatalogTrack,
    index: number,
    contextList: readonly CatalogTrack[],
  ) => {
    const key = getTrackKey(track);
    const isCurrent = currentTrackKey === key;
    const isLiked = likedIds.has(track.externalId);
    const menuOpen = openMenuKey === key;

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
            className="size-10 rounded"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">
              {track.title}
            </span>
            <span
              onClick={(e) => {
                e.stopPropagation();
                onSelectArtist(track.artist);
              }}
              className="block truncate text-xs text-pale-slate hover:text-white hover:underline"
            >
              {track.artist}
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
            className={`rounded-md p-1.5 transition-colors hover:bg-gunmetal ${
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

  const renderShelf = (shelf: RecommendationShelf) => (
    <section
      key={shelf.id}
      className="rounded-xl border border-line bg-surface/40 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-4 text-pale-slate" />
            <h2 className="text-base font-semibold text-white">{shelf.title}</h2>
          </div>
          <p className="text-xs text-pale-slate">{shelf.subtitle}</p>
        </div>

        {shelf.tracks.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQueueShelf(shelf.tracks)}
              className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel px-3 text-xs font-medium text-pale-slate transition-colors hover:text-white"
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

      {shelf.tracks.length === 0 ? (
        <p className="py-4 text-xs text-pale-slate">
          Ouça, curta ou adicione faixas a playlists para refinar este mix.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shelf.tracks.slice(0, 6).map((track) => {
            const key = getTrackKey(track);
            const isCurrent = currentTrackKey === key;
            return (
              <div
                key={key}
                className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors ${
                  isCurrent
                    ? 'border-white/30 bg-surface'
                    : 'border-line/70 bg-panel/80 hover:bg-surface'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(track, shelf.tracks)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <AlbumArt
                    artworkUrl={track.artworkUrl}
                    alt={track.title}
                    className="size-11 rounded"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-white">
                      {track.title}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectArtist(track.artist);
                      }}
                      className="block truncate text-[11px] text-pale-slate hover:text-white hover:underline"
                    >
                      {track.artist}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  title="Adicionar à fila"
                  onClick={() => onQueueTrack(track, false)}
                  className="rounded-md p-1.5 text-pale-slate hover:bg-gunmetal hover:text-white"
                >
                  <ListPlus className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <main className="min-w-0 flex-1 overflow-y-auto rounded-xl border border-line bg-panel p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTION_TABS.map((tab) => {
            const active = !isSearching && section === tab;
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

        {section === 'Histórico' && !isSearching && historyTracks.length > 0 && (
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

      {isLoading && (
        <p className="py-8 text-center text-xs text-pale-slate">Carregando...</p>
      )}

      {isSearching ? (
        <section className="space-y-1">
          <h2 className="mb-3 text-base font-semibold text-white">
            Resultados para &ldquo;{trimmedQuery}&rdquo;
          </h2>
          {!isLoading && searchResults.length === 0 ? (
            <p className="py-8 text-center text-xs text-pale-slate">
              Nenhuma faixa encontrada.
            </p>
          ) : (
            searchResults.map((track, idx) =>
              renderTrackRow(track, idx, searchResults),
            )
          )}
        </section>
      ) : section === 'Recomendado' ? (
        <div className="space-y-4">
          {recommendationShelves.length === 0 ? (
            <p className="py-10 text-center text-xs text-pale-slate">
              Entre na sua conta e ouça algumas músicas para gerar o Mix Diário e a Descoberta da Semana.
            </p>
          ) : (
            recommendationShelves.map(renderShelf)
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
        <div className="space-y-6">
          {recommendationShelves.length > 0 && (
            <div className="space-y-4">
              {recommendationShelves.slice(0, 2).map(renderShelf)}
            </div>
          )}

          <section className="space-y-1">
            <h2 className="mb-3 text-base font-semibold text-white">Em Alta</h2>
            {trendingTracks.map((track, idx) =>
              renderTrackRow(track, idx, trendingTracks.length > 0 ? trendingTracks : queueTracks),
            )}
          </section>
        </div>
      )}
    </main>
  );
}