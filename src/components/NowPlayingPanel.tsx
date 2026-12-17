import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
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
import { FollowedLikersIndicator } from './FollowedLikersIndicator.tsx';
import {
  DEFAULT_ALBUM_ARTWORK_THEME,
  getLyricsCardStyle,
  getLyricsPanelGradient,
  type AlbumArtworkTheme,
} from '../utils/albumArtworkTheme.ts';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
  type LyricLine,
  type PlaylistSummary,
  type FollowedTrackLikersResponse,
} from '../services/listenApi.ts';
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
  artworkTheme?: AlbumArtworkTheme;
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
  onOpenUser: (username: string) => void;
  onItemPress?: (target: NowPlayingClickTarget) => void;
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

function NowPlayingTrackTitle({
  title,
  trackKey,
  onClick,
}: {
  title: string;
  trackKey: string;
  onClick: () => void;
}) {
  const viewportRef = useRef<HTMLSpanElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [marquee, setMarquee] = useState({ enabled: false, duration: 0 });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const measure = () => {
      const gap = Number.parseFloat(window.getComputedStyle(text).paddingInlineEnd) || 0;
      const textWidth = text.scrollWidth - gap;
      const distance = textWidth - viewport.clientWidth;
      const enabled = !reducedMotion.matches && distance > 1;
      const cycleDistance = textWidth + gap;
      const duration = Math.max(4, (cycleDistance / 32) / 0.76);
      setMarquee((current) => current.enabled === enabled && current.duration === duration
        ? current
        : { enabled, duration });
    };

    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    observer?.observe(text);
    window.addEventListener('resize', measure);
    reducedMotion.addEventListener('change', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      reducedMotion.removeEventListener('change', measure);
    };
  }, [title, trackKey, marquee.enabled]);

  const marqueeStyle = marquee.enabled
    ? { '--now-playing-marquee-duration': `${marquee.duration}s` } as CSSProperties
    : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      className="block w-full min-w-0 text-left text-lg font-bold text-white hover:underline"
    >
      <span ref={viewportRef} className="now-playing-title-viewport">
        {marquee.enabled ? (
          <span key={trackKey} className="now-playing-title-track" style={marqueeStyle}>
            <span ref={textRef} className="now-playing-title-copy" aria-hidden="true">{title}</span>
            <span className="now-playing-title-copy" aria-hidden="true">{title}</span>
          </span>
        ) : (
          <span ref={textRef} className="now-playing-title-static">{title}</span>
        )}
      </span>
    </button>
  );
}

export function NowPlayingPanel({
  panel,
  track,
  artworkTheme = DEFAULT_ALBUM_ARTWORK_THEME,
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
  onOpenUser,
  onItemPress,
}: NowPlayingPanelProps) {
  const currentKey = track ? getTrackKey(track) : null;
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);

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
    <aside
      style={panel === 'nowPlaying' ? { backgroundImage: getLyricsPanelGradient(artworkTheme) } : undefined}
      className="flex w-80 shrink-0 flex-col overflow-hidden rounded-xl border-0 outline-none ring-0 shadow-none bg-panel transition-[background-image] duration-700 ease-out xl:w-90 motion-reduce:transition-none"
    >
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

      <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto p-4.5">
        {panel === 'nowPlaying' && (
          <>
            {!track ? (
              <p className="py-8 text-center text-xs text-white">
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
                    <NowPlayingTrackTitle
                      key={currentKey ?? track.title}
                      title={track.title}
                      trackKey={currentKey ?? track.title}
                      onClick={() => onItemPress?.({ kind: 'title', track })}
                    />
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
                      className="truncate text-left text-xs text-white hover:underline"
                    >
                      {track.artist}
                    </button>
                  <FollowedLikersIndicator
                    data={followedTrackLikers}
                    onOpenUser={onOpenUser}
                    className="mt-1"
                    textTone="white"
                  />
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
                    <p className="text-xs font-medium text-white">
                      Salvar em playlist
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onAddTrackToPlaylist(pl.id, track)}
                          className="flex items-center gap-1 rounded-full border border-white/10 bg-surface px-3 py-1 text-xs text-white transition-colors hover:border-white/20"
                        >
                          <Plus className="size-3.5" />
                          {pl.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  style={getLyricsCardStyle(artworkTheme)}
                  className="max-h-88 overflow-y-auto rounded-xl border border-white/10 p-4.5 transition-colors duration-700 motion-reduce:transition-none"
                >
                  <div
                    className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5 transition-colors duration-700 motion-reduce:transition-none"
                    style={{ borderBottomColor: artworkTheme.lyricsAccent }}
                  >
                    <span
                      className="text-xs font-semibold uppercase tracking-wider transition-colors duration-700 motion-reduce:transition-none"
                      style={{ color: artworkTheme.lyricsText }}
                    >
                      Letra
                    </span>
                    {activeIndex >= 0 && (
                      <span
                        className="text-xs tabular-nums transition-colors duration-700 motion-reduce:transition-none"
                        style={{ color: artworkTheme.lyricsText }}
                      >
                        {formatTime(currentTime)}
                      </span>
                    )}
                  </div>

                  {lyrics.length === 0 ? (
                    <p
                      className="text-xs leading-relaxed transition-colors duration-700 motion-reduce:transition-none"
                      style={{ color: artworkTheme.lyricsText }}
                    >
                      Nenhuma letra disponível para esta faixa no momento.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {lyrics.map((line, index) => {
                        const isCurrentLine = index === activeIndex;
                        const lineStyle =
                          activeIndex < 0
                            ? 'text-xs font-medium'
                            : isCurrentLine
                              ? 'text-base font-bold'
                              : 'text-xs font-medium';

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
                            className={`block w-full rounded-lg px-2 py-1 text-left leading-snug transition-[background-color,color] duration-700 hover:bg-white/8 motion-reduce:transition-none ${lineStyle}`}
                            style={{ color: artworkTheme.lyricsText }}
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
              <p className="py-8 text-center text-xs text-white">
                Nenhuma faixa na fila.
              </p>
            ) : (
              <>
              {queue.length > 0 && (
                <section aria-label="Fila manual" className="space-y-1.5">
                  <h3 className="px-2 pt-1 text-2xs font-semibold uppercase tracking-wide text-white">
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
                      <span className="w-5 text-center text-xs tabular-nums text-white">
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
                        <span className="block truncate text-2xs text-white">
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
                    <h3 className="text-2xs font-semibold uppercase tracking-wide text-white">
                      Rádio da faixa
                    </h3>
                    {trackRadioState?.status === 'loading' && (
                      <span className="inline-flex items-center gap-1.5 text-2xs text-white" role="status">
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
                          <span className="w-5 text-center text-xs tabular-nums text-white">{idx + 1}</span>
                          <AlbumArt
                            artworkUrl={item.artworkUrl}
                            alt={item.title}
                            className="size-9 shrink-0 rounded"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-white">{item.title}</span>
                            <span className="block truncate text-2xs text-white">{item.artist}</span>
                          </span>
                        </button>
                        <span className="shrink-0 rounded-full bg-white/6 px-2 py-1 text-2xs text-white">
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
                    <p className="px-2 py-2 text-xs text-white">
                      Não houve novas recomendações nesta etapa. A rádio ainda pode continuar buscando.
                    </p>
                  )}
                  {trackRadioState?.status === 'exhausted' && automaticQueue.length === 0 && (
                    <p className="px-2 py-2 text-xs text-white">
                      Não há mais candidatos validados nesta sessão de descoberta.
                    </p>
                  )}
                  {trackRadioState?.status === 'unavailable' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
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
                    <p className="px-2 py-2 text-xs text-white">
                      Não foi possível identificar a faixa-semente no provedor.
                    </p>
                  )}
                  {trackRadioState?.status === 'error' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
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
