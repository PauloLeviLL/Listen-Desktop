import { useEffect, useMemo, useRef } from 'react';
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
  type LyricLine,
  type PlaylistSummary,
} from '../services/listenApi.ts';

export type PanelTab = 'nowPlaying' | 'queue';

export type NowPlayingClickTarget =
  | { kind: 'artwork'; track: CatalogTrack }
  | { kind: 'title'; track: CatalogTrack }
  | { kind: 'artist'; artistName: string; track: CatalogTrack }
  | { kind: 'lyric'; index: number; timeSeconds?: number; text: string; track: CatalogTrack };

export interface NowPlayingPanelProps {
  panel: PanelTab;
  track: CatalogTrack | null;
  currentTime: number;
  lyrics?: readonly LyricLine[];
  isLiked: boolean;
  queue: CatalogTrack[];
  playlists: PlaylistSummary[];
  onClose: () => void;
  onToggleLike: (track: CatalogTrack) => void;
  onAddTrackToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onMoveQueueItem: (index: number, direction: -1 | 1) => void;
  onRemoveQueueItem: (index: number) => void;
  onSelectArtist: (artistName: string) => void;
  onItemPress?: (target: NowPlayingClickTarget) => void;
}

const PAD_PALETTE = [
  '#244866',
  '#392f57',
  '#20493c',
  '#542b37',
  '#4a3620',
  '#273759',
  '#432647',
] as const;

function pickPaletteColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PAD_PALETTE[Math.abs(hash) % PAD_PALETTE.length];
}

function findActiveLyricIndex(lines: readonly LyricLine[], currentTime: number): number {
  let hasTimestamps = false;
  let activeIndex = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].timeSeconds;
    if (typeof t === 'number') {
      hasTimestamps = true;
      if (currentTime >= t) {
        activeIndex = i;
      } else {
        break;
      }
    }
  }

  if (!hasTimestamps) return -1;
  return activeIndex >= 0 ? activeIndex : 0;
}

export function NowPlayingPanel({
  panel,
  track,
  currentTime,
  lyrics = [],
  isLiked,
  queue,
  playlists,
  onClose,
  onToggleLike,
  onAddTrackToPlaylist,
  onPlayTrack,
  onMoveQueueItem,
  onRemoveQueueItem,
  onSelectArtist,
  onItemPress,
}: NowPlayingPanelProps) {
  const currentKey = track ? getTrackKey(track) : null;
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const padColor = useMemo(
    () => (currentKey ? pickPaletteColor(currentKey) : PAD_PALETTE[0]),
    [currentKey],
  );

  const activeIndex = useMemo(
    () => findActiveLyricIndex(lyrics, currentTime),
    [lyrics, currentTime],
  );

  useEffect(() => {
    if (panel !== 'nowPlaying' || activeIndex < 0) return;
    lineRefs.current[activeIndex]?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, [activeIndex, currentKey, panel]);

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
            {!track ? (
              <p className="py-8 text-center text-xs text-pale-slate">
                Escolha uma faixa para começar a ouvir.
              </p>
            ) : (
              <div className="space-y-3.5">
                <button
                  type="button"
                  onClick={() => onItemPress?.({ kind: 'artwork', track })}
                  className="block w-full text-left"
                >
                  <AlbumArt
                    artworkUrl={track.artworkUrl}
                    alt={track.title}
                    className="aspect-square w-full rounded-xl"
                  />
                </button>

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onItemPress?.({ kind: 'title', track })}
                      className="block w-full truncate text-left text-base font-bold text-white hover:underline"
                    >
                      {track.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectArtist(track.artist);
                        onItemPress?.({
                          kind: 'artist',
                          artistName: track.artist,
                          track,
                        });
                      }}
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

                <div
                  style={{ backgroundColor: padColor }}
                  className="max-h-80 overflow-y-auto rounded-xl border border-white/15 p-4 text-white shadow-lg transition-colors duration-500"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-white/15 pb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/85">
                      Letra
                    </span>
                    {activeIndex >= 0 && (
                      <span className="text-[11px] tabular-nums text-white/75">
                        {formatTime(currentTime)}
                      </span>
                    )}
                  </div>

                  {lyrics.length === 0 ? (
                    <p className="text-xs leading-relaxed text-white/80">
                      Nenhuma letra disponível para esta faixa no momento.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {lyrics.map((line, index) => {
                        const isCurrentLine = index === activeIndex;
                        const lineStyle =
                          activeIndex < 0
                            ? 'text-xs font-medium opacity-90 hover:opacity-100'
                            : isCurrentLine
                              ? 'text-base font-bold opacity-100'
                              : 'text-xs font-medium opacity-55 hover:opacity-90';

                        return (
                          <button
                            key={`${index}-${line.timeSeconds ?? 'plain'}`}
                            ref={(el) => {
                              lineRefs.current[index] = el;
                            }}
                            type="button"
                            onClick={() =>
                              onItemPress?.({
                                kind: 'lyric',
                                index,
                                timeSeconds: line.timeSeconds,
                                text: line.text,
                                track,
                              })
                            }
                            className={`block w-full rounded-lg px-1.5 py-1 text-left leading-snug text-white transition-all duration-200 hover:bg-white/10 ${lineStyle}`}
                          >
                            {line.text}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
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
                        {isCurrent ? (
                          <Play className="inline size-3 fill-white text-white" />
                        ) : (
                          idx + 1
                        )}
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