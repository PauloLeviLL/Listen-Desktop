import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Disc3,
  FileAudio,
  Flame,
  FolderOpen,
  Heart,
  Library,
  ListMusic,
  Loader2,
  Pin,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  getTrackKey,
  type CatalogTrack,
  type PlaylistSummary,
} from '../services/listenApi.ts';
import {
  computeCollectionSummary,
  type OfflineCollectionEntry,
  type TrackDownloadEntry,
} from '../services/offlineDownloads.ts';
import type { DownloadedTrackRecord } from '../services/mediaStorage.ts';
import { IconButton } from './ui/icon-button.tsx';
import { Dock, DockIcon, DockItem, DockLabel } from './ui/dock.tsx';

export type SidebarFilter = 'Curtidas' | 'Em alta' | 'Playlists' | 'Locais';

type LocalCategoryFilter = 'Tudo' | 'Músicas' | 'Álbuns' | 'Playlists';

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

const LOCAL_CATEGORIES: LocalCategoryFilter[] = [
  'Tudo',
  'Músicas',
  'Álbuns',
  'Playlists',
];

interface LibraryDockProps {
  expanded: boolean;
  likedTracks: readonly CatalogTrack[];
  trendingTracks: readonly CatalogTrack[];
  localTracks: readonly CatalogTrack[];
  downloadEntries: Readonly<Record<string, TrackDownloadEntry>>;
  offlineCollections: Readonly<Record<string, OfflineCollectionEntry>>;
  downloadedRecords: Readonly<Record<string, DownloadedTrackRecord>>;
  playlists: readonly PlaylistSummary[];
  selectedPlaylistId: string | null;
  activeFilter: SidebarFilter | null;
  currentTrackKey: string | null;
  isPlaying: boolean;
  onToggleExpanded: (next: boolean) => void;
  onSelectFilter: (filter: SidebarFilter | null) => void;
  onOpenLikesTab: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onOpenCreatePlaylistPage: () => void;
  onCreatePlaylist: (name: string, description?: string) => Promise<void>;
  onFocusSearch: () => void;
  onImportLocalFiles: (files: FileList) => void;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onRetryTrackDownload: (track: CatalogTrack) => void;
  onCancelTrackDownload: (trackKey: string) => void;
  onRetryCollectionFailed: (collectionId: string) => void;
  onNotify: (message: string) => void;
}

export function LibraryDock({
  expanded,
  likedTracks,
  trendingTracks,
  localTracks,
  downloadEntries,
  offlineCollections,
  downloadedRecords,
  playlists,
  selectedPlaylistId,
  activeFilter,
  currentTrackKey,
  isPlaying,
  onToggleExpanded,
  onSelectFilter,
  onOpenLikesTab,
  onSelectPlaylist,
  onOpenCreatePlaylistPage,
  onCreatePlaylist,
  onFocusSearch,
  onImportLocalFiles,
  onPlayTrack,
  onRetryTrackDownload,
  onCancelTrackDownload,
  onRetryCollectionFailed,
  onNotify,
}: LibraryDockProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newName, setNewName] = useState('');
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [localCategory, setLocalCategory] = useState<LocalCategoryFilter>('Tudo');
  const [expandedCollectionId, setExpandedCollectionId] = useState<string | null>(null);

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
      await onCreatePlaylist(newName.trim());
      setNewName('');
      setCreatingPlaylist(false);
      setCreateMenuOpen(false);
    } finally {
      setSavingPlaylist(false);
    }
  };

  const showingPlaylists = activeFilter === 'Playlists';
  const showingLocais = activeFilter === 'Locais';

  const albumCollections = useMemo(
    () =>
      Object.values(offlineCollections)
        .filter((c) => c.kind === 'album')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [offlineCollections],
  );

  const playlistCollections = useMemo(
    () =>
      Object.values(offlineCollections)
        .filter((c) => c.kind === 'playlist')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [offlineCollections],
  );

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

  const renderTrackStatusBadge = (track: CatalogTrack) => {
    if (track.isLocal && track.provider === 'local') {
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-2xs font-medium text-emerald-300">
          <Check className="size-3" />
          <span>Local</span>
        </span>
      );
    }

    const key = getTrackKey(track);
    const entry = downloadEntries[key];
    const hasValidRecord = Boolean(
      downloadedRecords[key] && downloadedRecords[key].sizeBytes >= 1024,
    );

    if (entry?.status === 'downloading' || entry?.status === 'queued') {
      const pctText =
        typeof entry.percent === 'number' ? ` ${Math.round(entry.percent)}%` : '';
      return (
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-2xs font-medium text-zinc-200">
            <Loader2 className="size-3 animate-spin" />
            <span>Baixando...{pctText}</span>
          </span>
          <button
            type="button"
            title="Cancelar download"
            onClick={(e) => {
              e.stopPropagation();
              onCancelTrackDownload(key);
            }}
            className="rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
      );
    }

    if (entry?.status === 'error') {
      if (entry.errorKind === 'unsupported') {
        return (
          <span
            title={entry.errorMessage || 'Esta fonte não permite reprodução offline.'}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-2xs font-medium text-amber-200"
          >
            <AlertCircle className="size-3" />
            <span>Indisponível offline</span>
          </span>
        );
      }

      return (
        <div className="flex shrink-0 items-center gap-1">
          <span
            title={entry.errorMessage || 'Falha no download'}
            className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-2xs font-medium text-red-300"
          >
            <AlertCircle className="size-3" />
            <span>Falhou</span>
          </span>
          <button
            type="button"
            title="Tentar novamente"
            onClick={(e) => {
              e.stopPropagation();
              onRetryTrackDownload(track);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-2xs font-medium text-white transition-colors hover:bg-white/20"
          >
            <RotateCcw className="size-3" />
            <span>Repetir</span>
          </button>
        </div>
      );
    }

    if (entry?.status === 'cancelled') {
      return (
        <button
          type="button"
          title="Retomar download"
          onClick={(e) => {
            e.stopPropagation();
            onRetryTrackDownload(track);
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-2xs font-medium text-zinc-300 transition-colors hover:bg-white/15 hover:text-white"
        >
          <RotateCcw className="size-3" />
          <span>Cancelado · Baixar</span>
        </button>
      );
    }

    if (hasValidRecord || entry?.status === 'completed') {
      return (
        <span
          title="Disponível offline"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-2xs font-medium text-emerald-300"
        >
          <Check className="size-3" />
          <span>Offline</span>
        </span>
      );
    }

    return null;
  };

  const renderLocalTrackRow = (
    track: CatalogTrack,
    contextList: readonly CatalogTrack[],
    compact = false,
  ) => {
    const key = getTrackKey(track);
    const entry = downloadEntries[key];
    const hasValidRecord = Boolean(
      downloadedRecords[key] && downloadedRecords[key].sizeBytes >= 1024,
    );
    const isLocalFile = Boolean(track.isLocal && track.provider === 'local' && track.streamUrl);
    const isAvailableOffline = isLocalFile || hasValidRecord || entry?.status === 'completed';
    const isInProgress = entry?.status === 'downloading' || entry?.status === 'queued';
    const playingNow = currentTrackKey === key && isPlaying;

    return (
      <div
        key={key}
        className={`flex items-center justify-between gap-2.5 rounded-lg p-2 transition-colors ${
          isInProgress ? 'opacity-65' : ''
        } ${currentTrackKey === key ? 'bg-white/8' : 'hover:bg-white/5'}`}
      >
        <button
          type="button"
          onClick={() => {
            if (!isAvailableOffline) {
              if (entry?.status === 'error') {
                onNotify('Esta faixa falhou no download. Clique em Repetir.');
              } else if (entry?.status === 'cancelled') {
                onNotify('Download cancelado. Clique para baixar novamente.');
              } else {
                onNotify('Aguarde a conclusão do download para reproduzir offline.');
              }
              return;
            }
            onPlayTrack(track, contextList);
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          {track.artworkUrl ? (
            <AlbumArt
              artworkUrl={track.artworkUrl}
              alt={track.title}
              className={`${compact ? 'size-9' : 'size-11'} shrink-0 rounded-md`}
            />
          ) : (
            <span
              className={`grid ${compact ? 'size-9' : 'size-11'} shrink-0 place-items-center rounded-md border border-white/10 bg-[#1e1e24]`}
            >
              <FileAudio className="size-4 text-zinc-300" />
            </span>
          )}

          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-sm ${
                playingNow ? 'font-semibold text-white' : 'font-medium text-zinc-100'
              }`}
            >
              {track.title}
            </span>
            <span className="mt-0.5 block truncate text-xs text-zinc-400">
              {track.artist}
              {!compact && track.album ? ` · ${track.album}` : ''}
            </span>
          </span>
        </button>

        {renderTrackStatusBadge(track)}

        {playingNow && (
          <span
            className="flex h-3.5 shrink-0 items-end gap-0.5 pr-1"
            aria-label="Tocando"
          >
            <span className="eq-bar-live h-3 w-0.5 bg-white" />
            <span
              className="eq-bar-live h-3.5 w-0.5 bg-white"
              style={{ animationDelay: '0.2s' }}
            />
            <span
              className="eq-bar-live h-2.5 w-0.5 bg-white"
              style={{ animationDelay: '0.4s' }}
            />
          </span>
        )}
      </div>
    );
  };

  const renderCollectionCard = (col: OfflineCollectionEntry) => {
    const summary = computeCollectionSummary(
      col,
      downloadEntries as Record<string, TrackDownloadEntry>,
      downloadedRecords as Record<string, DownloadedTrackRecord>,
    );
    const isExpanded = expandedCollectionId === col.id;
    const colTracks = col.trackKeys
      .map((k) => col.tracksByKey[k])
      .filter((t): t is CatalogTrack => Boolean(t));

    return (
      <div
        key={col.id}
        className="rounded-xl border border-white/8 bg-[#141418] p-2.5 transition-colors"
      >
        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() =>
              setExpandedCollectionId((prev) => (prev === col.id ? null : col.id))
            }
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            {col.artworkUrl ? (
              <AlbumArt
                artworkUrl={col.artworkUrl}
                alt={col.title}
                className="size-11 shrink-0 rounded-md"
              />
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-md border border-white/10 bg-[#1e1e24]">
                {col.kind === 'album' ? (
                  <Disc3 className="size-4.5 text-zinc-300" />
                ) : (
                  <ListMusic className="size-4.5 text-zinc-300" />
                )}
              </span>
            )}

            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">
                {col.title}
              </span>
              <span className="mt-0.5 block truncate text-xs text-zinc-400">
                {col.kind === 'album' ? 'Álbum' : 'Playlist'} · {summary.label}
              </span>
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {summary.failedCount > 0 && (
              <button
                type="button"
                onClick={() => onRetryCollectionFailed(col.id)}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-2xs font-medium text-white hover:bg-white/20"
              >
                <RotateCcw className="size-3" />
                <span>Repetir falhas ({summary.failedCount})</span>
              </button>
            )}

            {summary.status === 'completed' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-2xs font-medium text-emerald-300">
                <Check className="size-3" />
                <span>Offline</span>
              </span>
            ) : summary.status === 'downloading' || summary.status === 'queued' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-2xs font-medium text-zinc-200">
                <Loader2 className="size-3 animate-spin" />
                <span>Baixando...</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/6 px-2 py-0.5 text-2xs font-medium text-zinc-300">
                <span>{summary.completedCount}/{summary.totalCount}</span>
              </span>
            )}
          </div>
        </div>

        {isExpanded && colTracks.length > 0 && (
          <div className="mt-2.5 space-y-1 border-t border-white/8 pt-2">
            {colTracks.map((t) => renderLocalTrackRow(t, colTracks, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pointer-events-none fixed bottom-23 left-1/2 z-30 flex w-full max-w-2xl -translate-x-1/2 flex-col items-center overflow-visible px-3.5">
      {expanded && (
        <div className="pointer-events-auto mb-2.5 w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/8 bg-[#101013] px-4.5 py-3">
            <button
              type="button"
              onClick={() => onSelectFilter(null)}
              className="flex items-center gap-2.5 text-zinc-200 transition-colors hover:text-white"
            >
              <Library className="size-4.5 text-zinc-300" />
              <span className="text-sm font-semibold tracking-tight text-zinc-100">
                Sua Biblioteca
              </span>
              <span className="text-xs tabular-nums text-zinc-400">
                ·{' '}
                {showingPlaylists
                  ? `${playlists.length} ${playlists.length === 1 ? 'playlist' : 'playlists'}`
                  : showingLocais
                    ? `${localTracks.length} músicas · ${albumCollections.length} álbuns · ${playlistCollections.length} playlists`
                    : `${sidebarList.length} ${sidebarList.length === 1 ? 'faixa' : 'faixas'}`}
              </span>
            </button>

            <div className="flex items-center gap-1.5">
              <IconButton label="Buscar" size="sm" onClick={onFocusSearch}>
                <Search className="size-4" />
              </IconButton>

              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setCreatingPlaylist(false);
                  onToggleExpanded(false);
                  onOpenCreatePlaylistPage();
                }}
                className="flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-[#1e1e24] px-3 text-xs font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-[#282830] hover:text-white"
              >
                <Plus className="size-4" />
                Criar
              </button>

              <IconButton
                label="Fechar biblioteca"
                size="sm"
                onClick={() => onToggleExpanded(false)}
              >
                <ChevronDown className="size-4.5" />
              </IconButton>
            </div>
          </div>

          {createMenuOpen && (
            <div className="mx-3 mt-2.5 rounded-xl border border-white/10 bg-[#18181c] p-2.5 shadow-xl">
              {!creatingPlaylist ? (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onToggleExpanded(false);
                      onOpenCreatePlaylistPage();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg p-2.5 text-left transition-colors hover:bg-white/6"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-panel">
                      <ListMusic className="size-4.5 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-white">
                        Playlist
                      </span>
                      <span className="block truncate text-xs text-zinc-400">
                        Abrir página de criação de playlist
                      </span>
                    </span>
                  </button>

                  <label className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2.5 text-left transition-colors hover:bg-white/6">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-panel">
                      <FileAudio className="size-4.5 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-white">
                        Arquivos locais
                      </span>
                      <span className="block truncate text-xs text-zinc-400">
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
                <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-2.5 p-1">
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nome da playlist"
                    className="h-9 w-full rounded border border-white/10 bg-panel px-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/30"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingPlaylist(false);
                        setCreateMenuOpen(false);
                      }}
                      className="rounded px-3 py-1 text-xs text-zinc-400 hover:text-white"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingPlaylist}
                      className="rounded bg-white px-3.5 py-1 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
                    >
                      {savingPlaylist ? 'Salvando...' : 'Criar'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4.5 py-3">
            {SIDEBAR_FILTERS.map(({ id, label }) => {
              const active = activeFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFilter(active ? null : id)}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-[#1e1e24] text-zinc-300 hover:bg-[#282830] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {showingLocais && (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/6 px-4.5 pb-2.5">
              {LOCAL_CATEGORIES.map((cat) => {
                const active = localCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLocalCategory(cat)}
                    className={`rounded-full px-3 py-1 text-2xs font-medium transition-colors ${
                      active
                        ? 'bg-zinc-200 text-black'
                        : 'bg-[#17171b] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          <div className="max-h-72 space-y-2 overflow-y-auto px-2.5 pb-3.5">
            {!showingPlaylists && !showingLocais && (
              <button
                type="button"
                onClick={() => {
                  onOpenLikesTab();
                  onToggleExpanded(false);
                }}
                className="flex w-full items-center gap-3.5 rounded-lg p-2.5 text-left transition-colors hover:bg-white/5"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-md border border-white/10 bg-[#1e1e24]">
                  <Heart className="size-4.5 fill-white text-white" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">
                    Músicas Curtidas
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                    <Pin className="size-3.5 shrink-0 rotate-45 text-zinc-300" />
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
                <p className="px-2 py-6 text-center text-xs text-zinc-400">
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
                      className={`flex w-full items-center gap-3.5 rounded-lg p-2.5 text-left transition-colors ${
                        selected ? 'bg-white/8' : 'hover:bg-white/5'
                      }`}
                    >
                      <span className="grid size-11 shrink-0 place-items-center rounded-md border border-white/10 bg-[#1e1e24]">
                        <ListMusic className="size-4.5 text-zinc-300" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">
                          {pl.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-zinc-400">
                          {pl.trackCount} {pl.trackCount === 1 ? 'faixa' : 'faixas'}
                        </span>
                      </span>
                    </button>
                  );
                })
              )
            ) : showingLocais ? (
              <div className="space-y-3 pt-1">
                {(localCategory === 'Tudo' || localCategory === 'Álbuns') &&
                  albumCollections.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="px-2 text-2xs font-semibold uppercase tracking-wider text-zinc-400">
                        Álbuns
                      </p>
                      {albumCollections.map(renderCollectionCard)}
                    </div>
                  )}

                {(localCategory === 'Tudo' || localCategory === 'Playlists') &&
                  playlistCollections.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="px-2 text-2xs font-semibold uppercase tracking-wider text-zinc-400">
                        Playlists
                      </p>
                      {playlistCollections.map(renderCollectionCard)}
                    </div>
                  )}

                {(localCategory === 'Tudo' || localCategory === 'Músicas') && (
                  <div className="space-y-1">
                    <p className="px-2 text-2xs font-semibold uppercase tracking-wider text-zinc-400">
                      Músicas
                    </p>
                    {localTracks.length === 0 ? (
                      <p className="px-2 py-4 text-center text-xs text-zinc-400">
                        Nenhuma música individual ou arquivo local ainda.
                      </p>
                    ) : (
                      localTracks.map((track) => renderLocalTrackRow(track, localTracks))
                    )}
                  </div>
                )}

                {localTracks.length === 0 &&
                  albumCollections.length === 0 &&
                  playlistCollections.length === 0 && (
                    <p className="px-2 py-6 text-center text-xs text-zinc-400">
                      Nenhum conteúdo offline encontrado na aba Locais.
                    </p>
                  )}
              </div>
            ) : (
              <>
                {sidebarList.length === 0 && (
                  <p className="px-2 py-6 text-center text-xs text-zinc-400">
                    Nenhuma faixa por aqui.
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
                      className={`flex w-full items-center gap-3.5 rounded-lg p-2.5 text-left transition-colors ${
                        currentTrackKey === key ? 'bg-white/8' : 'hover:bg-white/5'
                      }`}
                    >
                      {track.artworkUrl ? (
                        <AlbumArt
                          artworkUrl={track.artworkUrl}
                          alt={track.title}
                          className="size-11 rounded-md"
                        />
                      ) : (
                        <span className="grid size-11 shrink-0 place-items-center rounded-md border border-white/10 bg-[#1e1e24]">
                          <FileAudio className="size-4.5 text-zinc-300" />
                        </span>
                      )}

                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-sm ${
                            playingNow
                              ? 'font-semibold text-white'
                              : 'font-medium text-zinc-100'
                          }`}
                        >
                          {track.title}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-zinc-400">
                          {track.artist}
                        </span>
                      </span>

                      {playingNow && (
                        <span
                          className="flex h-3.5 shrink-0 items-end gap-0.5 pr-1"
                          aria-label="Tocando"
                        >
                          <span className="eq-bar-live h-3 w-0.5 bg-white" />
                          <span
                            className="eq-bar-live h-3.5 w-0.5 bg-white"
                            style={{ animationDelay: '0.2s' }}
                          />
                          <span
                            className="eq-bar-live h-2.5 w-0.5 bg-white"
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
                : 'border-white/10 bg-[#1a1a1f] text-zinc-200 hover:border-white/20 hover:text-white'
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
                    : 'border-white/10 bg-[#1a1a1f] text-zinc-200 hover:border-white/20 hover:text-white'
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
              setCreateMenuOpen(false);
              setCreatingPlaylist(false);
              onToggleExpanded(false);
              onOpenCreatePlaylistPage();
            }}
            className="aspect-square rounded-full border border-white/10 bg-[#1a1a1f] text-zinc-200 transition-colors hover:border-white/20 hover:text-white"
          >
            <DockLabel>Nova Playlist</DockLabel>
            <DockIcon>
              <Plus className="size-full" />
            </DockIcon>
          </DockItem>

          <DockItem className="aspect-square rounded-full border border-white/10 bg-[#1a1a1f] text-zinc-200 transition-colors hover:border-white/20 hover:text-white">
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
