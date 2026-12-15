import { useEffect, useMemo, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Heart,
  ListMusic,
  Loader2,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
  type LyricLine,
  type PlaylistSummary,
  type FollowedTrackLikersResponse,
} from '../services/listenApi.ts';
import { formatFollowedTrackLikers } from '../services/listenApi.ts';
import type { TrackRadioUiState } from '../services/trackRadio.ts';
import { IconButton } from './ui/icon-button.tsx';

export type PanelTab = 'nowPlaying' | 'queue';

export type NowPlayingClickTarget =
  | { kind: 'artwork'; track: CatalogTrack }
  | { kind: 'title'; track: CatalogTrack }
  | { kind: 'artist'; artistName: string; track: CatalogTrack }
  | { kind: 'lyric'; index: number; timeSeconds?: number; text: string; track: CatalogTrack };

export interface NowPlayingPanelProps {
  panel: PanelTab;
  track: CatalogTrack | null;
  followedTrackLikers?: FollowedTrackLikersResponse | null;
  currentTime: number;
  lyrics?: readonly LyricLine[];
  isLiked: boolean;
  queue: CatalogTrack[];
  automaticQueue?: CatalogTrack[];
  playlists: PlaylistSummary[];
  onClose: () => void;
  onToggleLike: (track: CatalogTrack) => void;
  onAddTrackToPlaylist: (playlistId: string, track: CatalogTrack) => void;
  onPlayTrack: (track: CatalogTrack, list?: readonly CatalogTrack[]) => void;
  onPlayAutomaticTrack?: (track: CatalogTrack) => void;
  trackRadioState?: TrackRadioUiState;
  onRetryTrackRadio?: () => void;
  onMoveQueueItem: (index: number, direction: -1 | 1) => void;
  onRemoveQueueItem: (index: number) => void;
  onSelectArtist: (artistName: string) => void;
  onItemPress?: (target: NowPlayingClickTarget) => void;
}

const PAD_PALETTE = [
  '#1f2933',
  '#252232',
  '#1d2b27',
  '#2e2127',
  '#2b241d',
  '#1f2430',
  '#29202b',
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
  followedTrackLikers = null,
  currentTime,
  lyrics = [],
  isLiked,
  queue,
  automaticQueue = [],
  playlists,
  onClose,
  onToggleLike,
  onAddTrackToPlaylist,
  onPlayTrack,
  onPlayAutomaticTrack,
  trackRadioState,
  onRetryTrackRadio,
  onMoveQueueItem,
  onRemoveQueueItem,
  onSelectArtist,
  onItemPress,
}: NowPlayingPanelProps) {
  const currentKey = track ? getTrackKey(track) : null;
  const followedLikersLabel = followedTrackLikers
    ? formatFollowedTrackLikers(followedTrackLikers)
    : null;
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
    <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-panel xl:w-90">
      <div className="flex items-center justify-between border-b border-white/10 px-4.5 py-3.5">
        <div className="flex items-center gap-2.5">
          <ListMusic className="size-4.5 text-zinc-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-white">
            {panel === 'queue' ? 'Fila de Reprodução' : 'Tocando Agora'}
          </span>
        </div>
        <IconButton label="Fechar painel lateral" size="sm" onClick={onClose}>
          <span className="text-base leading-none">×</span>
        </IconButton>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4.5">
        {panel === 'nowPlaying' && (
          <>
            {!track ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                Escolha uma faixa para começar a ouvir.
              </p>
            ) : (
              <div className="space-y-4">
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

                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onItemPress?.({ kind: 'title', track })}
                      className="block w-full truncate text-left text-lg font-bold text-white hover:underline"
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
                      className="truncate text-left text-xs text-zinc-400 hover:text-white hover:underline"
                    >
                      {track.artist}
                    </button>
                  {followedLikersLabel && (
                    <p className="mt-1 truncate text-2xs text-zinc-500" title={followedLikersLabel}>
                      {followedLikersLabel}
                    </p>
                  )}
                  </div>

                  {!track.isLocal && (
                    <IconButton
                      label={isLiked ? 'Descurtir' : 'Curtir'}
                      size="md"
                      active={isLiked}
                      onClick={() => onToggleLike(track)}
                    >
                      <Heart className={`size-4.5 ${isLiked ? 'fill-white text-white' : ''}`} />
                    </IconButton>
                  )}
                </div>

                {!track.isLocal && playlists.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-xs font-medium text-zinc-400">
                      Salvar em playlist
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onAddTrackToPlaylist(pl.id, track)}
                          className="flex items-center gap-1 rounded-full border border-white/10 bg-surface px-3 py-1 text-xs text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                        >
                          <Plus className="size-3.5" />
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  style={{ backgroundColor: padColor }}
                  className="max-h-88 overflow-y-auto rounded-xl border border-white/10 p-4.5 text-white transition-colors duration-500"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                      Letra
                    </span>
                    {activeIndex >= 0 && (
                      <span className="text-xs tabular-nums text-zinc-300">
                        {formatTime(currentTime)}
                      </span>
                    )}
                  </div>

                  {lyrics.length === 0 ? (
                    <p className="text-xs leading-relaxed text-zinc-300">
                      Nenhuma letra disponível para esta faixa no momento.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {lyrics.map((line, index) => {
                        const isCurrentLine = index === activeIndex;
                        const lineStyle =
                          activeIndex < 0
                            ? 'text-xs font-medium opacity-85 hover:opacity-100'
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
                            className={`block w-full rounded-lg px-2 py-1 text-left leading-snug text-white transition-colors hover:bg-white/8 ${lineStyle}`}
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
            {queue.length === 0 && automaticQueue.length === 0 && (!trackRadioState || trackRadioState.status === 'idle') ? (
              <p className="py-8 text-center text-xs text-zinc-400">
                Nenhuma faixa na fila.
              </p>
            ) : (
              <>
              {queue.length > 0 && (
                <section aria-label="Fila manual" className="space-y-1.5">
                  <h3 className="px-2 pt-1 text-2xs font-semibold uppercase tracking-wide text-zinc-400">
                    Fila manual
                  </h3>
                  {queue.map((item, idx) => {
                const key = getTrackKey(item);
                const isCurrent = currentKey === key;
                return (
                  <div
                    key={`${key}-${idx}`}
                    className={`flex items-center justify-between gap-1.5 rounded-lg p-2 ${
                      isCurrent ? 'bg-white/8' : 'hover:bg-white/4'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(item, queue)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span className="w-5 text-center text-xs tabular-nums text-zinc-400">
                        {isCurrent ? (
                          <Play className="inline size-3.5 fill-white text-white" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <AlbumArt
                        artworkUrl={item.artworkUrl}
                        alt={item.title}
                        className="size-9 shrink-0 rounded"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-white">
                          {item.title}
                        </span>
                        <span className="block truncate text-2xs text-zinc-400">
                          {item.artist}
                        </span>
                      </span>
                    </button>

                    <IconButton
                      label="Subir na fila"
                      size="sm"
                      disabled={idx === 0}
                      onClick={() => onMoveQueueItem(idx, -1)}
                      className="size-7.5"
                    >
                      <ArrowUp className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Descer na fila"
                      size="sm"
                      disabled={idx === queue.length - 1}
                      onClick={() => onMoveQueueItem(idx, 1)}
                      className="size-7.5"
                    >
                      <ArrowDown className="size-4" />
                    </IconButton>
                    <IconButton
                      label="Remover da fila"
                      size="sm"
                      onClick={() => onRemoveQueueItem(idx)}
                      className="size-7.5"
                    >
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                );
                  })}
                </section>
              )}
              {(automaticQueue.length > 0 || (trackRadioState && trackRadioState.status !== 'idle')) && (
                <section aria-label="Recomendações automáticas" className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between px-2 pt-1">
                    <h3 className="text-2xs font-semibold uppercase tracking-wide text-zinc-400">
                      Rádio da faixa
                    </h3>
                    {trackRadioState?.status === 'loading' && (
                      <span className="inline-flex items-center gap-1.5 text-2xs text-zinc-400" role="status">
                        <Loader2 className="size-3 animate-spin" />
                        Buscando…
                      </span>
                    )}
                  </div>
                  {automaticQueue.map((item, idx) => {
                    const key = getTrackKey(item);
                    return (
                      <div
                        key={`radio-${key}-${idx}`}
                        className="flex items-center gap-2.5 rounded-lg p-2 hover:bg-white/4"
                      >
                        <button
                          type="button"
                          onClick={() => (onPlayAutomaticTrack ?? onPlayTrack)(item)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          aria-label={`Reproduzir recomendação ${item.title} por ${item.artist}`}
                        >
                          <span className="w-5 text-center text-xs tabular-nums text-zinc-400">{idx + 1}</span>
                          <AlbumArt
                            artworkUrl={item.artworkUrl}
                            alt={item.title}
                            className="size-9 shrink-0 rounded"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-white">{item.title}</span>
                            <span className="block truncate text-2xs text-zinc-400">{item.artist}</span>
                          </span>
                        </button>
                        <span className="shrink-0 rounded-full bg-white/6 px-2 py-1 text-2xs text-zinc-400">
                          Rádio
                        </span>
                      </div>
                    );
                  })}
                  {trackRadioState?.status === 'loading' && automaticQueue.length === 0 && (
                    <div className="space-y-1.5 px-2 py-1" aria-label="Carregando recomendações">
                      {Array.from({ length: 3 }).map((_, idx) => (
                        <div key={idx} className="flex items-center gap-2.5 rounded-lg p-1.5">
                          <div className="size-9 shrink-0 animate-pulse rounded bg-white/8" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="h-3 w-2/3 animate-pulse rounded bg-white/8" />
                            <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/6" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {trackRadioState?.status === 'empty' && automaticQueue.length === 0 && (
                    <p className="px-2 py-2 text-xs text-zinc-400">
                      Não houve novas recomendações nesta etapa. A rádio ainda pode continuar buscando.
                    </p>
                  )}
                  {trackRadioState?.status === 'exhausted' && automaticQueue.length === 0 && (
                    <p className="px-2 py-2 text-xs text-zinc-400">
                      Não há mais candidatos validados nesta sessão de descoberta.
                    </p>
                  )}
                  {trackRadioState?.status === 'unavailable' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400">
                      <span>{automaticQueue.length > 0
                        ? 'O provedor está temporariamente indisponível. As faixas já enfileiradas continuam disponíveis.'
                        : 'O provedor está temporariamente indisponível.'}</span>
                      {onRetryTrackRadio && (
                        <button type="button" onClick={onRetryTrackRadio} className="shrink-0 font-medium text-white hover:underline">
                          Tentar novamente
                        </button>
                      )}
                    </div>
                  )}
                  {trackRadioState?.status === 'not-found' && automaticQueue.length === 0 && (
                    <p className="px-2 py-2 text-xs text-zinc-400">
                      Não foi possível identificar a faixa-semente no provedor.
                    </p>
                  )}
                  {trackRadioState?.status === 'error' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400">
                      <span>Falha ao carregar recomendações.</span>
                      {onRetryTrackRadio && (
                        <button
                          type="button"
                          onClick={onRetryTrackRadio}
                          className="shrink-0 font-medium text-white hover:underline"
                        >
                          Tentar novamente
                        </button>
                      )}
                    </div>
                  )}
                </section>
              )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
