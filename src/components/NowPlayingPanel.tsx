import {
  ArrowDown,
  ArrowUp,
  Heart,
  ListMusic,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
  type PlaylistSummary,
} from '../services/listenApi.ts';

export type PanelTab = 'nowPlaying' | 'queue';

export interface NowPlayingPanelProps {
  panel: PanelTab;
  track: CatalogTrack | null;
  isLiked: boolean;
  upNext: CatalogTrack[];
  queue: CatalogTrack[];
  playlists: PlaylistSummary[];
  onClose: () => void;
  onToggleLike: (track: CatalogTrack) => void;
  onAddTrackToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onMoveQueueItem: (index: number, direction: -1 | 1) => void;
  onRemoveQueueItem: (index: number) => void;
  onSelectArtist: (artistName: string) => void;
}

export function NowPlayingPanel({
  panel,
  track,
  isLiked,
  upNext,
  queue,
  playlists,
  onClose,
  onToggleLike,
  onAddTrackToPlaylist,
  onPlayTrack,
  onMoveQueueItem,
  onRemoveQueueItem,
  onSelectArtist,
}: NowPlayingPanelProps) {
  const currentKey = track ? getTrackKey(track) : null;

  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <ListMusic className="size-4 text-pale-slate" />
          <span className="text-xs font-semibold uppercase tracking-wider text-white">
            {panel === 'queue' ? 'Fila de Reprodução' : 'Tocando Agora'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-pale-slate transition-colors hover:bg-surface hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {panel === 'nowPlaying' && (
          <>
            {track ? (
              <div className="space-y-3">
                <AlbumArt
                  artworkUrl={track.artworkUrl}
                  alt={track.title}
                  className="aspect-square w-full rounded-xl"
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-bold text-white">
                      {track.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onSelectArtist(track.artist)}
                      className="truncate text-left text-xs text-pale-slate hover:text-white hover:underline"
                    >
                      {track.artist}
                    </button>
                  </div>

                  {!track.isLocal && (
                    <button
                      type="button"
                      onClick={() => onToggleLike(track)}
                      className={`rounded-md p-1.5 transition-colors hover:bg-surface ${
                        isLiked ? 'text-white' : 'text-pale-slate hover:text-white'
                      }`}
                    >
                      <Heart className={`size-4 ${isLiked ? 'fill-white' : ''}`} />
                    </button>
                  )}
                </div>

                {!track.isLocal && playlists.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <p className="text-[11px] font-medium text-pale-slate">
                      Salvar em playlist
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onAddTrackToPlaylist(pl.id, track)}
                          className="flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-pale-slate transition-colors hover:text-white"
                        >
                          <Plus className="size-3" />
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-pale-slate">
                Escolha uma faixa para começar a ouvir.
              </p>
            )}

            <div className="space-y-2 border-t border-line pt-4">
              <p className="text-xs font-semibold text-white">A seguir</p>
              {upNext.length === 0 ? (
                <p className="text-xs text-pale-slate">Fila vazia no momento.</p>
              ) : (
                upNext.slice(0, 8).map((item) => (
                  <button
                    key={getTrackKey(item)}
                    type="button"
                    onClick={() => onPlayTrack(item, queue)}
                    className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-surface"
                  >
                    <AlbumArt
                      artworkUrl={item.artworkUrl}
                      alt={item.title}
                      className="size-9 rounded"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-white">
                        {item.title}
                      </span>
                      <span className="block truncate text-[11px] text-pale-slate">
                        {item.artist}
                      </span>
                    </span>
                    <span className="text-[11px] tabular-nums text-pale-slate">
                      {formatTime(item.durationSeconds)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        )}

        {panel === 'queue' && (
          <div className="space-y-1.5">
            {queue.length === 0 ? (
              <p className="py-8 text-center text-xs text-pale-slate">
                Nenhuma faixa na fila.
              </p>
            ) : (
              queue.map((item, idx) => {
                const key = getTrackKey(item);
                const isCurrent = currentKey === key;
                return (
                  <div
                    key={`${key}-${idx}`}
                    className={`flex items-center justify-between gap-1.5 rounded-lg p-1.5 ${
                      isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(item, queue)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className="w-4 text-center text-[11px] tabular-nums text-pale-slate">
                        {isCurrent ? <Play className="inline size-3 fill-white text-white" /> : idx + 1}
                      </span>
                      <AlbumArt
                        artworkUrl={item.artworkUrl}
                        alt={item.title}
                        className="size-8 rounded"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-white">
                          {item.title}
                        </span>
                        <span className="block truncate text-[11px] text-pale-slate">
                          {item.artist}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      title="Subir na fila"
                      disabled={idx === 0}
                      onClick={() => onMoveQueueItem(idx, -1)}
                      className="rounded p-1 text-pale-slate hover:bg-gunmetal hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Descer na fila"
                      disabled={idx === queue.length - 1}
                      onClick={() => onMoveQueueItem(idx, 1)}
                      className="rounded p-1 text-pale-slate hover:bg-gunmetal hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Remover da fila"
                      onClick={() => onRemoveQueueItem(idx)}
                      className="rounded p-1 text-pale-slate hover:bg-gunmetal hover:text-white"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}