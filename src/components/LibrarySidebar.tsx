import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  FileAudio,
  Heart,
  Library,
  ListMusic,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  Search,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  getTrackKey,
  type CatalogTrack,
  type PlaylistSummary,
} from '../services/listenApi.ts';
import { IconButton } from './IconButton.tsx';

export type SidebarFilter = 'Curtidas' | 'Em alta' | 'Playlists' | 'Locais';

const SIDEBAR_FILTERS: SidebarFilter[] = ['Curtidas', 'Em alta', 'Playlists', 'Locais'];

interface LibrarySidebarProps {
  expanded: boolean;
  likedTracks: readonly CatalogTrack[];
  trendingTracks: readonly CatalogTrack[];
  localTracks: readonly CatalogTrack[];
  playlists: readonly PlaylistSummary[];
  selectedPlaylistId: string | null;
  activeFilter: SidebarFilter | null;
  currentTrackKey: string | null;
  isPlaying: boolean;
  onToggleExpanded: (next: boolean) => void;
  onSelectFilter: (filter: SidebarFilter | null) => void;
  onOpenLikesTab: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onCreatePlaylist: (name: string, description?: string) => Promise<void>;
  onFocusSearch: () => void;
  onImportLocalFiles: (files: FileList) => void;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
}

export function LibrarySidebar({
  expanded,
  likedTracks,
  trendingTracks,
  localTracks,
  playlists,
  selectedPlaylistId,
  activeFilter,
  currentTrackKey,
  isPlaying,
  onToggleExpanded,
  onSelectFilter,
  onOpenLikesTab,
  onSelectPlaylist,
  onCreatePlaylist,
  onFocusSearch,
  onImportLocalFiles,
  onPlayTrack,
}: LibrarySidebarProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [savingPlaylist, setSavingPlaylist] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportLocalFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSavingPlaylist(true);
    try {
      await onCreatePlaylist(newName.trim(), newDescription.trim() || undefined);
      setNewName('');
      setNewDescription('');
      setCreatingPlaylist(false);
      setCreateMenuOpen(false);
    } finally {
      setSavingPlaylist(false);
    }
  };

  const showingPlaylists = activeFilter === 'Playlists';

  const sidebarList: readonly CatalogTrack[] =
    activeFilter === 'Locais'
      ? localTracks
      : activeFilter === 'Em alta'
        ? trendingTracks
        : likedTracks;

  return (
    <aside
      className={`relative flex shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel transition-all duration-200 ${
        expanded ? 'w-72 xl:w-80' : 'w-18'
      }`}
    >
      {expanded ? (
        <>
          <div className="flex items-center justify-between px-4 pb-3 pt-4">
            <button
              type="button"
              onClick={() => onSelectFilter(null)}
              className="flex items-center gap-2.5 text-white/85 transition-colors hover:text-white"
            >
              <Library className="size-5" />
              <span className="text-sm font-semibold tracking-tight">Sua Biblioteca</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen((prev) => !prev);
                  setCreatingPlaylist(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-gunmetal"
              >
                <Plus className="size-3.5" />
                Criar
              </button>

              <IconButton
                label="Recolher biblioteca"
                onClick={() => onToggleExpanded(false)}
                className="hover:bg-surface"
              >
                <Minimize2 className="size-3.5" />
              </IconButton>
            </div>
          </div>

          {createMenuOpen && (
            <div className="mx-3 mb-2.5 rounded-lg border border-line bg-surface p-1.5 shadow-xl">
              {!creatingPlaylist ? (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setCreatingPlaylist(true)}
                    className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-gunmetal"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-panel">
                      <ListMusic className="size-4 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-white">
                        Playlist
                      </span>
                      <span className="block truncate text-[11px] text-pale-slate">
                        Crie uma playlist com músicas
                      </span>
                    </span>
                  </button>

                  <label className="flex w-full cursor-pointer items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-gunmetal">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-panel">
                      <FileAudio className="size-4 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-white">
                        Arquivos locais
                      </span>
                      <span className="block truncate text-[11px] text-pale-slate">
                        Importar áudios do computador
                      </span>
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      multiple
                      onChange={(e) => {
                        handleFileChange(e);
                        setCreateMenuOpen(false);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-2 p-1.5">
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nome da playlist"
                    className="h-8 w-full rounded border border-line bg-panel px-2.5 text-xs text-white placeholder-pale-slate/70 outline-none focus:border-white/30"
                  />
                  <input
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Descrição (opcional)"
                    className="h-8 w-full rounded border border-line bg-panel px-2.5 text-xs text-white placeholder-pale-slate/70 outline-none focus:border-white/30"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingPlaylist(false);
                        setCreateMenuOpen(false);
                      }}
                      className="rounded px-2.5 py-1 text-xs text-pale-slate hover:text-white"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingPlaylist}
                      className="rounded bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
                    >
                      {savingPlaylist ? 'Salvando...' : 'Criar'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-3">
            {SIDEBAR_FILTERS.map((filter) => {
              const active = activeFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFilter(active ? null : filter)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-surface text-pale-slate hover:bg-gunmetal hover:text-white'
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 px-4 pb-2">
            <IconButton
              label="Focar busca"
              size="xs"
              onClick={onFocusSearch}
              className="hover:bg-surface"
            >
              <Search className="size-3.5" />
            </IconButton>
            <span className="text-xs tabular-nums text-pale-slate">
              {showingPlaylists
                ? `${playlists.length} ${playlists.length === 1 ? 'playlist' : 'playlists'}`
                : `${sidebarList.length} ${sidebarList.length === 1 ? 'faixa' : 'faixas'}`}
            </span>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 pb-2 pt-3">
          <IconButton
            label="Expandir biblioteca"
            onClick={() => onToggleExpanded(true)}
            className="hover:bg-surface"
          >
            <Library className="size-5" />
          </IconButton>
          <IconButton
            label="Expandir para mostrar nomes"
            size="xs"
            onClick={() => onToggleExpanded(true)}
            className="hover:bg-surface"
          >
            <Maximize2 className="size-3.5" />
          </IconButton>
        </div>
      )}

      <div
        className={`min-h-0 flex-1 overflow-y-auto pb-3 ${
          expanded ? 'space-y-0.5 px-2' : 'flex flex-col items-center space-y-1.5 px-2'
        }`}
      >
        {expanded && !showingPlaylists && activeFilter !== 'Locais' && (
          <button
            type="button"
            onClick={onOpenLikesTab}
            className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface/60"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-md border border-line bg-surface">
              <Heart className="size-5 fill-white text-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-white">
                Músicas Curtidas
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-pale-slate">
                <Pin className="size-3 shrink-0 rotate-45 text-white/80" />
                <span className="truncate">
                  {likedTracks.length}{' '}
                  {likedTracks.length === 1 ? 'faixa salva' : 'faixas salvas'}
                </span>
              </span>
            </span>
          </button>
        )}

        {showingPlaylists ? (
          playlists.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-pale-slate">
              Nenhuma playlist criada ainda.
            </p>
          ) : (
            playlists.map((pl) => {
              const selected = selectedPlaylistId === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                    selected ? 'bg-surface' : 'hover:bg-surface/60'
                  }`}
                >
                  {pl.coverUrl ? (
                    <AlbumArt
                      artworkUrl={pl.coverUrl}
                      alt={pl.name}
                      className="size-12 rounded-md"
                    />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-md border border-line bg-surface">
                      <ListMusic className="size-5 text-white/80" />
                    </span>
                  )}

                  {expanded && (
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-white">
                        {pl.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-pale-slate">
                        {pl.trackCount} {pl.trackCount === 1 ? 'faixa' : 'faixas'}
                      </span>
                    </span>
                  )}
                </button>
              );
            })
          )
        ) : (
          <>
            {sidebarList.length === 0 && (
              <p className="px-2 py-6 text-center text-xs text-pale-slate">
                {activeFilter === 'Locais'
                  ? 'Nenhum arquivo local importado.'
                  : 'Nenhuma faixa por aqui.'}
              </p>
            )}

            {sidebarList.map((track) => {
              const key = getTrackKey(track);
              const playingNow = currentTrackKey === key && isPlaying;

              if (!expanded) {
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={track.title}
                    title={`${track.title} — ${track.artist}`}
                    onClick={() => onPlayTrack(track, sidebarList)}
                    className={`grid size-12 shrink-0 place-items-center rounded-lg transition-colors ${
                      currentTrackKey === key ? 'ring-1 ring-white/35' : 'hover:bg-surface'
                    }`}
                  >
                    {track.isLocal && !track.artworkUrl ? (
                      <span className="grid size-12 place-items-center rounded-md border border-line bg-surface">
                        <FileAudio className="size-5 text-white/80" />
                      </span>
                    ) : (
                      <AlbumArt
                        artworkUrl={track.artworkUrl}
                        alt={track.title}
                        className="size-12 rounded-md"
                      />
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onPlayTrack(track, sidebarList)}
                  className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                    currentTrackKey === key ? 'bg-surface' : 'hover:bg-surface/60'
                  }`}
                >
                  {track.isLocal && !track.artworkUrl ? (
                    <span className="grid size-12 shrink-0 place-items-center rounded-md border border-line bg-surface">
                      <FileAudio className="size-5 text-white/80" />
                    </span>
                  ) : (
                    <AlbumArt
                      artworkUrl={track.artworkUrl}
                      alt={track.title}
                      className="size-12 rounded-md"
                    />
                  )}

                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-[13px] ${
                        playingNow ? 'font-semibold text-white' : 'font-medium text-white/90'
                      }`}
                    >
                      {track.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-pale-slate">
                      {track.artist}
                    </span>
                  </span>

                  {playingNow && (
                    <span className="flex h-3 shrink-0 items-end gap-0.5 pr-1" aria-label="Tocando">
                      <span className="eq-bar-live h-2.5 w-0.5 bg-white" />
                      <span
                        className="eq-bar-live h-3 w-0.5 bg-white"
                        style={{ animationDelay: '0.2s' }}
                      />
                      <span
                        className="eq-bar-live h-2 w-0.5 bg-white"
                        style={{ animationDelay: '0.4s' }}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </>
        )}
      </div>
    </aside>
  );
}