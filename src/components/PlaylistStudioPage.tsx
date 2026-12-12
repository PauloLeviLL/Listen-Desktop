import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Edit3,
  ImagePlus,
  ListMusic,
  ListPlus,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { AlbumArt } from '../covers';
import {
  formatTime,
  getTrackKey,
  searchCatalogOverview,
  streamCatalogSearch,
  type CatalogTrack,
  type PlaylistDetail,
} from '../services/listenApi';
import {
  computeCollectionSummary,
  getPlaylistCollectionId,
  type OfflineCollectionEntry,
  type TrackDownloadEntry,
} from '../services/offlineDownloads';
import type { DownloadedTrackRecord } from '../services/mediaStorage';
import {
  getSavedPlaylistCover,
  setSavedPlaylistCover,
} from '../services/playlistCoverStorage';
import { FlowButton } from './ui/flow-button';
import { IconButton } from './ui/icon-button';

const MAX_COVER_BYTES = 3 * 1024 * 1024;
const ALLOWED_COVER_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler a imagem selecionada.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao carregar o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

function shuffleTracks(tracks: readonly CatalogTrack[]): CatalogTrack[] {
  const copy = [...tracks];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface PlaylistStudioPageProps {
  playlist: PlaylistDetail | null;
  draftMode?: boolean;
  trendingTracks: readonly CatalogTrack[];
  likedTracks: readonly CatalogTrack[];
  downloadEntries?: Readonly<Record<string, TrackDownloadEntry>>;
  offlineCollections?: Readonly<Record<string, OfflineCollectionEntry>>;
  downloadedRecords?: Readonly<Record<string, DownloadedTrackRecord>>;
  currentTrackKey: string | null;
  isPlaying: boolean;
  onBack: () => void;
  onCreatePlaylist: (name: string, coverUrl: string | null) => Promise<PlaylistDetail | null>;
  onUpdatePlaylistName: (
    playlistId: string,
    name: string,
    coverUrl: string | null,
  ) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onDownloadPlaylist?: (playlist: PlaylistDetail) => void;
  onRetryPlaylistFailed?: (collectionId: string) => void;
  onDownloadTrack?: (track: CatalogTrack) => void;
  onAddTrack: (playlistId: string, track: CatalogTrack) => Promise<void>;
  onRemoveTrack: (track: CatalogTrack) => Promise<void>;
  onMoveTrack: (index: number, direction: -1 | 1) => Promise<void>;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
  onQueueTrack: (track: CatalogTrack, playNext?: boolean) => void;
  onSelectArtist: (artistName: string) => void;
  onNotify: (message: string) => void;
}

export function PlaylistStudioPage({
  playlist,
  draftMode = false,
  trendingTracks,
  likedTracks,
  downloadEntries = {},
  offlineCollections = {},
  downloadedRecords = {},
  currentTrackKey,
  isPlaying,
  onBack,
  onCreatePlaylist,
  onUpdatePlaylistName,
  onDeletePlaylist,
  onDownloadPlaylist,
  onRetryPlaylistFailed,
  onDownloadTrack,
  onAddTrack,
  onRemoveTrack,
  onMoveTrack,
  onPlayTrack,
  onQueueTrack,
  onSelectArtist,
  onNotify,
}: PlaylistStudioPageProps) {
  const isNewMode = draftMode || !playlist;

  const [nameInput, setNameInput] = useState<string>(() => playlist?.name ?? '');
  const [coverUrl, setCoverUrl] = useState<string | null>(() =>
    playlist ? getSavedPlaylistCover(playlist.id) : null,
  );
  const [isEditingMeta, setIsEditingMeta] = useState<boolean>(() => isNewMode);
  const [processingCover, setProcessingCover] = useState<boolean>(false);
  const [savingMeta, setSavingMeta] = useState<boolean>(false);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [pickerOpen, setPickerOpen] = useState<boolean>(true);
  const [pickerQuery, setPickerQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<CatalogTrack[]>([]);
  const [searchingTracks, setSearchingTracks] = useState<boolean>(false);
  const [addingTrackKey, setAddingTrackKey] = useState<string | null>(null);

  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const pickerInputRef = useRef<HTMLInputElement | null>(null);
  const searchSeqRef = useRef<number>(0);

  useEffect(() => {
    const clean = pickerQuery.trim();
    if (clean.length < 2) {
      return;
    }

    const controller = new AbortController();
    const seq = ++searchSeqRef.current;

    const timer = window.setTimeout(async () => {
      if (controller.signal.aborted || seq !== searchSeqRef.current) return;
      setSearchingTracks(true);
      let received = false;

      try {
        await streamCatalogSearch(
          clean,
          {
            onTracks: (tracks: CatalogTrack[]) => {
              if (controller.signal.aborted || seq !== searchSeqRef.current) return;
              received = true;
              setSearchResults(tracks);
            },
            onDone: () => {
              if (controller.signal.aborted || seq !== searchSeqRef.current) return;
              setSearchingTracks(false);
            },
          },
          controller.signal,
        );
      } catch {
        if (controller.signal.aborted || seq !== searchSeqRef.current) return;
        if (!received) {
          try {
            const overview = await searchCatalogOverview(clean, controller.signal);
            if (!controller.signal.aborted && seq === searchSeqRef.current) {
              setSearchResults(overview.tracks ?? []);
            }
          } catch {
            if (!controller.signal.aborted && seq === searchSeqRef.current) {
              setSearchResults([]);
            }
          }
        }
      } finally {
        if (!controller.signal.aborted && seq === searchSeqRef.current) {
          setSearchingTracks(false);
        }
      }
    }, 240);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [pickerQuery]);

  const handlePickerQueryChange = (value: string) => {
    setPickerQuery(value);
    if (value.trim().length < 2) {
      searchSeqRef.current += 1;
      setSearchResults([]);
      setSearchingTracks(false);
    }
  };

  const handleCoverFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setMetaError(null);

      if (!ALLOWED_COVER_TYPES.has(file.type) && !file.type.startsWith('image/')) {
        setMetaError('Selecione um arquivo de imagem válido (JPG, PNG, WEBP ou GIF).');
        return;
      }

      if (file.size > MAX_COVER_BYTES) {
        setMetaError('A imagem deve ter no máximo 3 MB.');
        return;
      }

      setProcessingCover(true);
      try {
        const dataUrl = await readImageAsDataUrl(file);
        setCoverUrl(dataUrl);
        if (playlist) {
          setSavedPlaylistCover(playlist.id, dataUrl);
          onNotify('Capa da playlist atualizada');
        } else {
          onNotify('Capa selecionada');
        }
      } catch (err) {
        setMetaError(
          err instanceof Error ? err.message : 'Não foi possível processar a capa.',
        );
      } finally {
        setProcessingCover(false);
      }
    },
    [playlist, onNotify],
  );

  const handleRemoveCover = useCallback(() => {
    setMetaError(null);
    setCoverUrl(null);
    if (playlist) {
      setSavedPlaylistCover(playlist.id, null);
      onNotify('Capa padrão restaurada');
    }
  }, [playlist, onNotify]);

  const handleSaveMetadata = async (e?: FormEvent) => {
    e?.preventDefault();
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setMetaError('Informe um nome para a playlist.');
      return;
    }

    setSavingMeta(true);
    setMetaError(null);
    try {
      if (!playlist) {
        const created = await onCreatePlaylist(cleanName, coverUrl);
        if (created) {
          setSavedPlaylistCover(created.id, coverUrl);
          setIsEditingMeta(false);
        }
      } else {
        await onUpdatePlaylistName(playlist.id, cleanName, coverUrl);
        setSavedPlaylistCover(playlist.id, coverUrl);
        setIsEditingMeta(false);
      }
    } catch (err) {
      setMetaError(
        err instanceof Error ? err.message : 'Não foi possível salvar a playlist.',
      );
    } finally {
      setSavingMeta(false);
    }
  };

  const playlistTracks = useMemo<readonly CatalogTrack[]>(
    () => playlist?.tracks ?? [],
    [playlist?.tracks],
  );

  const existingTrackKeys = useMemo<Set<string>>(() => {
    const keys = new Set<string>();
    for (const track of playlistTracks) {
      keys.add(getTrackKey(track));
    }
    return keys;
  }, [playlistTracks]);

  const candidateTracks = useMemo<CatalogTrack[]>(() => {
    if (pickerQuery.trim().length >= 2) {
      return searchResults;
    }
    const merged: CatalogTrack[] = [];
    const seen = new Set<string>();
    for (const track of [...likedTracks, ...trendingTracks]) {
      if (track.isLocal) continue;
      const key = getTrackKey(track);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(track);
      }
    }
    return merged.slice(0, 12);
  }, [pickerQuery, searchResults, likedTracks, trendingTracks]);

  const handleAddCandidateTrack = async (track: CatalogTrack) => {
    const trackKey = getTrackKey(track);
    if (addingTrackKey === trackKey) return;

    if (existingTrackKeys.has(trackKey)) {
      onNotify(`"${track.title}" já está nesta playlist`);
      return;
    }

    setAddingTrackKey(trackKey);
    try {
      let targetId = playlist?.id;
      if (!targetId) {
        const fallbackName = nameInput.trim() || 'Nova Playlist';
        const created = await onCreatePlaylist(fallbackName, coverUrl);
        if (!created) return;
        setNameInput(created.name);
        setSavedPlaylistCover(created.id, coverUrl);
        targetId = created.id;
      }

      await onAddTrack(targetId, track);
    } finally {
      setAddingTrackKey(null);
    }
  };

  const totalSeconds = playlistTracks.reduce(
    (acc: number, item: CatalogTrack) =>
      acc + (item.durationSeconds > 0 ? item.durationSeconds : 0),
    0,
  );

  const collectionId = playlist ? getPlaylistCollectionId(playlist.id) : null;
  const savedCollection = collectionId ? offlineCollections[collectionId] : undefined;

  const liveCollectionSummary = useMemo(() => {
    if (!playlist || playlistTracks.length === 0) return null;
    const baseCol: OfflineCollectionEntry = savedCollection ?? {
      id: getPlaylistCollectionId(playlist.id),
      kind: 'playlist',
      title: playlist.name,
      subtitle: `${playlistTracks.length} faixas`,
      artworkUrl: coverUrl,
      trackKeys: playlistTracks.map((t) => getTrackKey(t)),
      tracksByKey: Object.fromEntries(
        playlistTracks.map((t) => [getTrackKey(t), t]),
      ),
      updatedAt: 0,
    };
    return computeCollectionSummary(
      baseCol,
      downloadEntries as Record<string, TrackDownloadEntry>,
      downloadedRecords as Record<string, DownloadedTrackRecord>,
    );
  }, [
    playlist,
    playlistTracks,
    savedCollection,
    coverUrl,
    downloadEntries,
    downloadedRecords,
  ]);

  const handleShufflePlaylist = () => {
    if (playlistTracks.length === 0) return;
    const shuffled = shuffleTracks(playlistTracks);
    onPlayTrack(shuffled[0], shuffled);
    onNotify('Reproduzindo playlist no aleatório');
  };

  return (
    <main className="relative z-10 min-w-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-6xl space-y-7 p-4 pb-28 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-surface px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
          >
            <X className="size-3.5" />
            <span>Voltar</span>
          </button>

          <span className="text-2xs font-medium uppercase tracking-widest text-zinc-500">
            {isNewMode ? 'Criar playlist' : 'Gerenciar playlist'}
          </span>
        </div>

        <section className="flex flex-col gap-6 border-b border-line pb-6 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
            <div className="group relative size-40 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-surface shadow-2xl sm:size-48">
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={nameInput.trim() || 'Capa da playlist'}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-2 bg-[#111115] text-zinc-400">
                  <ListMusic className="size-10 text-zinc-300" />
                  <span className="text-2xs font-medium text-zinc-500">
                    Capa Listen
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={processingCover}
                onClick={() => coverInputRef.current?.click()}
                className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/70 text-xs font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ImagePlus className="size-5" />
                <span>
                  {processingCover
                    ? 'Processando...'
                    : coverUrl
                      ? 'Trocar capa'
                      : 'Escolher capa'}
                </span>
              </button>

              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => void handleCoverFileChange(e)}
                className="hidden"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                Playlist
              </p>

              {isEditingMeta ? (
                <form
                  onSubmit={(e) => void handleSaveMetadata(e)}
                  className="max-w-md space-y-3"
                >
                  <input
                    type="text"
                    required
                    autoFocus
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Nome da playlist"
                    aria-label="Nome da playlist"
                    className="h-10 w-full rounded-xl border border-white/20 bg-surface px-3.5 text-base font-semibold text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/50"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <FlowButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      withArrow={false}
                      loading={savingMeta}
                    >
                      <Check className="size-3.5" />
                      <span>{playlist ? 'Salvar nome' : 'Criar playlist'}</span>
                    </FlowButton>

                    <FlowButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      withArrow={false}
                      disabled={processingCover}
                      onClick={() => coverInputRef.current?.click()}
                    >
                      <ImagePlus className="size-3.5" />
                      <span>
                        {processingCover
                          ? 'Processando...'
                          : coverUrl
                            ? 'Substituir capa'
                            : 'Adicionar capa'}
                      </span>
                    </FlowButton>

                    {coverUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveCover}
                        className="rounded-full px-2.5 py-1 text-xs text-zinc-400 transition-colors hover:text-white"
                      >
                        Remover capa
                      </button>
                    )}

                    {playlist && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameInput(playlist.name);
                          setCoverUrl(getSavedPlaylistCover(playlist.id));
                          setMetaError(null);
                          setIsEditingMeta(false);
                        }}
                        className="rounded-full px-2.5 py-1 text-xs text-zinc-400 transition-colors hover:text-white"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="space-y-1.5">
                  <h1 className="truncate text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {playlist?.name || nameInput || 'Playlist sem nome'}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-pale-slate">
                    <span>
                      {playlistTracks.length}{' '}
                      {playlistTracks.length === 1 ? 'faixa' : 'faixas'}
                      {totalSeconds > 0 ? ` · ${formatTime(totalSeconds)}` : ''}
                    </span>
                    {savedCollection && liveCollectionSummary && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-surface px-2.5 py-0.5 text-2xs font-medium text-zinc-200">
                        {liveCollectionSummary.status === 'completed' && (
                          <Check className="size-3 text-emerald-300" />
                        )}
                        <span>{liveCollectionSummary.label}</span>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {metaError && (
                <p role="alert" className="text-xs font-medium text-red-300">
                  {metaError}
                </p>
              )}
            </div>
          </div>

          {!isEditingMeta && playlist && (
            <div className="flex flex-wrap items-center gap-2">
              {playlistTracks.length > 0 && (
                <>
                  <FlowButton
                    type="button"
                    variant="primary"
                    size="sm"
                    withArrow={false}
                    onClick={() => void onPlayTrack(playlistTracks[0], playlistTracks)}
                  >
                    <Play className="size-3.5 fill-black" />
                    <span>Tocar</span>
                  </FlowButton>

                  <FlowButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    withArrow={false}
                    onClick={handleShufflePlaylist}
                  >
                    <Shuffle className="size-3.5" />
                    <span>Aleatório</span>
                  </FlowButton>

                  {onDownloadPlaylist && (
                    <FlowButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      withArrow={false}
                      onClick={() => onDownloadPlaylist(playlist)}
                    >
                      {liveCollectionSummary?.status === 'completed' ? (
                        <Check className="size-3.5 text-emerald-300" />
                      ) : liveCollectionSummary?.status === 'downloading' ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Download className="size-3.5" />
                      )}
                      <span>
                        {liveCollectionSummary?.status === 'completed'
                          ? 'Baixada offline'
                          : 'Baixar playlist'}
                      </span>
                    </FlowButton>
                  )}

                  {liveCollectionSummary &&
                    liveCollectionSummary.failedCount > 0 &&
                    onRetryPlaylistFailed &&
                    collectionId && (
                      <FlowButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        withArrow={false}
                        onClick={() => onRetryPlaylistFailed(collectionId)}
                      >
                        <RotateCcw className="size-3.5" />
                        <span>Repetir falhas ({liveCollectionSummary.failedCount})</span>
                      </FlowButton>
                    )}
                </>
              )}

              <FlowButton
                type="button"
                variant="secondary"
                size="sm"
                withArrow={false}
                onClick={() => {
                  setPickerOpen(true);
                  window.setTimeout(() => pickerInputRef.current?.focus(), 60);
                }}
              >
                <Plus className="size-3.5" />
                <span>Adicionar músicas</span>
              </FlowButton>

              <FlowButton
                type="button"
                variant="secondary"
                size="sm"
                withArrow={false}
                onClick={() => {
                  setNameInput(playlist.name);
                  setCoverUrl(getSavedPlaylistCover(playlist.id));
                  setMetaError(null);
                  setIsEditingMeta(true);
                }}
              >
                <Edit3 className="size-3.5" />
                <span>Editar</span>
              </FlowButton>

              <FlowButton
                type="button"
                variant="secondary"
                size="sm"
                withArrow={false}
                onClick={() => void onDeletePlaylist(playlist.id)}
              >
                <Trash2 className="size-3.5" />
                <span>Excluir</span>
              </FlowButton>
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-surface/65 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Adicionar músicas à playlist
              </h2>
              <p className="text-xs text-zinc-400">
                Busque no catálogo do Listen ou escolha entre faixas curtidas e em alta.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              className="rounded-full border border-white/10 bg-panel px-3 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              {pickerOpen ? 'Ocultar busca' : 'Mostrar busca'}
            </button>
          </div>

          {pickerOpen && (
            <div className="space-y-3 pt-1">
              <div className="flex h-10 items-center gap-2.5 rounded-full border border-white/10 bg-panel px-3.5 focus-within:border-white/30">
                <Search className="size-4 shrink-0 text-zinc-400" />
                <input
                  ref={pickerInputRef}
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => handlePickerQueryChange(e.target.value)}
                  placeholder="Buscar música ou artista..."
                  className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
                />
                {pickerQuery && (
                  <button
                    type="button"
                    onClick={() => handlePickerQueryChange('')}
                    aria-label="Limpar busca de músicas"
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              {pickerQuery.trim().length === 1 ? (
                <p className="py-4 text-center text-xs text-zinc-400">
                  Digite pelo menos 2 caracteres para buscar músicas.
                </p>
              ) : searchingTracks && candidateTracks.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-400">
                  Buscando faixas...
                </p>
              ) : candidateTracks.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-400">
                  Nenhuma música encontrada.
                </p>
              ) : (
                <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                  {candidateTracks.map((track: CatalogTrack) => {
                    const key = getTrackKey(track);
                    const alreadyAdded = existingTrackKeys.has(key);
                    const isAdding = addingTrackKey === key;

                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/6 bg-panel/80 p-2 transition-colors hover:border-white/15"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <AlbumArt
                            artworkUrl={track.artworkUrl}
                            alt={track.title}
                            className="size-10 shrink-0 rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">
                              {track.title}
                            </p>
                            <p className="truncate text-xs text-zinc-400">
                              {track.artist}
                            </p>
                          </div>
                        </div>

                        <span className="hidden text-xs tabular-nums text-zinc-400 sm:inline">
                          {formatTime(track.durationSeconds)}
                        </span>

                        <button
                          type="button"
                          disabled={alreadyAdded || isAdding}
                          onClick={() => void handleAddCandidateTrack(track)}
                          className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${
                            alreadyAdded
                              ? 'border border-white/10 bg-surface text-zinc-400'
                              : 'bg-white text-black hover:bg-zinc-200 disabled:opacity-50'
                          }`}
                        >
                          {alreadyAdded ? (
                            <>
                              <Check className="size-3.5" />
                              <span>Na playlist</span>
                            </>
                          ) : (
                            <>
                              <Plus className="size-3.5" />
                              <span>{isAdding ? 'Adicionando...' : 'Adicionar'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              Músicas da playlist
            </h2>
            <span className="text-xs tabular-nums text-zinc-400">
              {playlistTracks.length}{' '}
              {playlistTracks.length === 1 ? 'faixa' : 'faixas'}
            </span>
          </div>

          {playlistTracks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 bg-surface/40 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">
                Nenhuma música adicionada ainda
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Use a busca acima para adicionar faixas à sua playlist.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {playlistTracks.map((track: CatalogTrack, idx: number) => {
                const key = getTrackKey(track);
                const isCurrent = currentTrackKey === key;
                const entry = downloadEntries[key];
                const isDownloaded =
                  Boolean(downloadedRecords[key] && downloadedRecords[key].sizeBytes >= 1024) ||
                  entry?.status === 'completed';

                return (
                  <div
                    key={key}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2 transition-colors sm:gap-3 ${
                      isCurrent
                        ? 'border-white/25 bg-[#1b1b20]'
                        : 'border-white/6 bg-surface/75 hover:border-white/15 hover:bg-[#19191e]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void onPlayTrack(track, playlistTracks)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="w-6 text-center text-xs tabular-nums text-zinc-400">
                        {isCurrent && isPlaying ? '▶' : idx + 1}
                      </span>
                      <AlbumArt
                        artworkUrl={track.artworkUrl}
                        alt={track.title}
                        className="size-11 shrink-0 rounded-md"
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
                          className="block truncate text-xs text-zinc-400 hover:text-white hover:underline"
                        >
                          {track.artist}
                        </span>
                      </span>
                    </button>

                    <span className="hidden text-xs tabular-nums text-zinc-400 sm:inline">
                      {formatTime(track.durationSeconds)}
                    </span>

                    {!track.isLocal && onDownloadTrack && (
                      isDownloaded ? (
                        <span
                          title="Baixada offline"
                          className="inline-flex size-8 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
                        >
                          <Check className="size-4" />
                        </span>
                      ) : entry?.status === 'downloading' || entry?.status === 'queued' ? (
                        <span
                          title="Baixando..."
                          className="inline-flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/8 text-zinc-200"
                        >
                          <Loader2 className="size-4 animate-spin" />
                        </span>
                      ) : entry?.status === 'error' && entry.errorKind === 'unsupported' ? (
                        <span
                          title={entry.errorMessage || 'Esta fonte não permite reprodução offline.'}
                          className="inline-flex size-8 items-center justify-center rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-200"
                        >
                          <X className="size-4" />
                        </span>
                      ) : (
                        <IconButton
                          label="Baixar faixa"
                          size="sm"
                          onClick={() => onDownloadTrack(track)}
                        >
                          <Download className="size-4" />
                        </IconButton>
                      )
                    )}

                    <IconButton
                      label="Adicionar à fila"
                      size="sm"
                      onClick={() => onQueueTrack(track, false)}
                    >
                      <ListPlus className="size-4" />
                    </IconButton>

                    <IconButton
                      label="Mover para cima"
                      size="sm"
                      disabled={idx === 0}
                      onClick={() => void onMoveTrack(idx, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </IconButton>

                    <IconButton
                      label="Mover para baixo"
                      size="sm"
                      disabled={idx === playlistTracks.length - 1}
                      onClick={() => void onMoveTrack(idx, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </IconButton>

                    <IconButton
                      label="Remover da playlist"
                      size="sm"
                      onClick={() => void onRemoveTrack(track)}
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
