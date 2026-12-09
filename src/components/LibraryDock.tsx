import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ChevronDown,
  FileAudio,
  Flame,
  FolderOpen,
  Heart,
  Library,
  ListMusic,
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
import { Dock, DockIcon, DockItem, DockLabel } from './ui/dock.tsx';

export type SidebarFilter = 'Curtidas' | 'Em alta' | 'Playlists' | 'Locais';

const SIDEBAR_FILTERS: {
  id: SidebarFilter;
  label: string;
  icon: typeof Heart;
}[] = [
  { id: 'Curtidas', label: 'Curtidas', icon: Heart },
  { id: 'Em alta', label: 'Em alta', icon: Flame },
  { id: 'Playlists', label: 'Playlists', icon: ListMusic },
  { id: 'Locais', label: 'Locais', icon: FolderOpen },
];

interface LibraryDockProps {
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

export function LibraryDock({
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
}: LibraryDockProps) {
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

  const handleFilterClick = (filter: SidebarFilter) => {
    const nextFilter = activeFilter === filter ? null : filter;
    onSelectFilter(nextFilter);
    if (!expanded) {
      onToggleExpanded(true);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 flex w-full max-w-2xl -translate-x-1/2 flex-col items-center overflow-visible px-3">
      {expanded && (
        <div className="pointer-events-auto mb-2 w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-surface/95 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#161619] px-4 py-2.5">
            <button
              type="button"
              onClick={() => onSelectFilter(null)}
              className="flex items-center gap-2 text-zinc-200 transition-colors hover:text-white"
            >
              <Library className="size-4 text-zinc-300" />
              <span className="text-xs font-semibold tracking-tight text-zinc-100">
                Sua Biblioteca
              </span>
              <span className="text-[11px] tabular-nums text-pale-slate">
                ·{' '}
                {showingPlaylists
                  ? `${playlists.length} ${playlists.length === 1 ? 'playlist' : 'playlists'}`
                  : `${sidebarList.length} ${sidebarList.length === 1 ? 'faixa' : 'faixas'}`}
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onFocusSearch}
                title="Buscar"
                className="flex size-7 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-[#222227] hover:text-white"
              >
                <Search className="size-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen((prev) => !prev);
                  setCreatingPlaylist(false);
                }}
                className="flex h-7 items-center gap-1 rounded-full border border-white/10 bg-[#222227] px-2.5 text-xs font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-[#2a2a30] hover:text-white"
              >
                <Plus className="size-3.5" />
                Criar
              </button>

              <button
                type="button"
                onClick={() => onToggleExpanded(false)}
                title="Fechar biblioteca"
                className="flex size-7 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-[#222227] hover:text-white"
              >
                <ChevronDown className="size-4" />
              </button>
            </div>
          </div>

          {createMenuOpen && (
            <div className="mx-3 mt-2.5 rounded-xl border border-line bg-surface p-2 shadow-xl">
              {!creatingPlaylist ? (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setCreatingPlaylist(true)}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-gunmetal"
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

                  <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-gunmetal">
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
                <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-2 p-1">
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

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 py-2.5">
            {SIDEBAR_FILTERS.map(({ id, label }) => {
              const active = activeFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFilter(active ? null : id)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-surface text-pale-slate hover:bg-gunmetal hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="max-h-64 space-y-0.5 overflow-y-auto px-2 pb-3">
            {!showingPlaylists && activeFilter !== 'Locais' && (
              <button
                type="button"
                onClick={() => {
                  onOpenLikesTab();
                  onToggleExpanded(false);
                }}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface/60"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-surface">
                  <Heart className="size-4 fill-white text-white" />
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
                      onClick={() => {
                        onSelectPlaylist(pl.id);
                        onToggleExpanded(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                        selected ? 'bg-surface' : 'hover:bg-surface/60'
                      }`}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-surface">
                        <ListMusic className="size-4 text-white/80" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-white">
                          {pl.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-pale-slate">
                          {pl.trackCount} {pl.trackCount === 1 ? 'faixa' : 'faixas'}
                        </span>
                      </span>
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
                        <span className="grid size-10 shrink-0 place-items-center rounded-md border border-line bg-surface">
                          <FileAudio className="size-4 text-white/80" />
                        </span>
                      ) : (
                        <AlbumArt
                          artworkUrl={track.artworkUrl}
                          alt={track.title}
                          className="size-10 rounded-md"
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
        </div>
      )}

      <div className="pointer-events-auto flex w-full items-center justify-center overflow-visible">
        <Dock className="items-center justify-center">
          <DockItem
            onClick={() => onToggleExpanded(!expanded)}
            className={`aspect-square rounded-full border transition-colors ${
              expanded
                ? 'border-white/30 bg-white text-black'
                : 'border-white/10 bg-[#1e1e23] text-zinc-200 hover:border-white/20 hover:text-white'
            }`}
          >
            <DockLabel>Sua Biblioteca</DockLabel>
            <DockIcon>
              <Library className="size-full" />
            </DockIcon>
          </DockItem>

          {SIDEBAR_FILTERS.map(({ id, label, icon: Icon }) => {
            const active = activeFilter === id && expanded;
            return (
              <DockItem
                key={id}
                onClick={() => handleFilterClick(id)}
                className={`aspect-square rounded-full border transition-colors ${
                  active
                    ? 'border-white/30 bg-white text-black'
                    : 'border-white/10 bg-[#1e1e23] text-zinc-200 hover:border-white/20 hover:text-white'
                }`}
              >
                <DockLabel>{label}</DockLabel>
                <DockIcon>
                  <Icon
                    className={`size-full ${id === 'Curtidas' && active ? 'fill-black' : ''}`}
                  />
                </DockIcon>
              </DockItem>
            );
          })}

          <DockItem
            onClick={() => {
              onToggleExpanded(true);
              setCreateMenuOpen(true);
              setCreatingPlaylist(true);
            }}
            className="aspect-square rounded-full border border-white/10 bg-[#1e1e23] text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
          >
            <DockLabel>Nova Playlist</DockLabel>
            <DockIcon>
              <Plus className="size-full" />
            </DockIcon>
          </DockItem>

          <DockItem
            className="aspect-square rounded-full border border-white/10 bg-[#1e1e23] text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
          >
            <DockLabel>Importar Áudios</DockLabel>
            <DockIcon>
              <label className="flex size-full cursor-pointer items-center justify-center">
                <FileAudio className="size-full" />
                <input
                  type="file"
                  accept="audio/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </DockIcon>
          </DockItem>
        </Dock>
      </div>
    </div>
  );
}