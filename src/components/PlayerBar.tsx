import type { CSSProperties } from 'react';
import {
  Heart,
  ListMusic,
  MicVocal,
  PanelRight,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  type CatalogTrack,
  type RepeatMode,
  type FollowedTrackLikersResponse,
} from '../services/listenApi.ts';
import { formatFollowedTrackLikers } from '../services/listenApi.ts';
import type { PlaybackLifecycleState } from '../services/playbackManager.ts';
import type { PanelTab } from './NowPlayingPanel.tsx';
import { IconButton } from './ui/icon-button.tsx';

function fillStyle(percent: number): CSSProperties {
  const safe = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return { '--fill': `${safe}%` } as CSSProperties;
}

interface PlayerBarProps {
  track: CatalogTrack | null;
  followedTrackLikers?: FollowedTrackLikersResponse | null;
  isPlaying: boolean;
  playbackState?: PlaybackLifecycleState;
  statusMessage?: string | null;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isLiked: boolean;
  panel: PanelTab | null;
  volume: number;
  muted: boolean;
  onToggleLike: (track: CatalogTrack) => void;
  onToggleShuffle: () => void;
  onPrev: () => void;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onCycleRepeat: () => void;
  onSeek: (time: number) => void;
  onTogglePanel: (tab: PanelTab) => void;
  onToggleSidebarPanel: () => void;
  onToggleMute: () => void;
  onChangeVolume: (value: number) => void;
}

export function PlayerBar({
  track,
  followedTrackLikers = null,
  isPlaying,
  playbackState = 'idle',
  statusMessage = null,
  currentTime,
  duration,
  shuffle,
  repeat,
  isLiked,
  panel,
  volume,
  muted,
  onToggleLike,
  onToggleShuffle,
  onPrev,
  onTogglePlayPause,
  onNext,
  onCycleRepeat,
  onSeek,
  onTogglePanel,
  onToggleSidebarPanel,
  onToggleMute,
  onChangeVolume,
}: PlayerBarProps) {
  const maxDuration = duration > 0 ? duration : track?.durationSeconds ?? 0;
  const clampedTime = Math.min(currentTime, maxDuration || currentTime);
  const progress = maxDuration > 0 ? (clampedTime / maxDuration) * 100 : 0;

  const isResolvingOrLoading =
    playbackState === 'resolving' || playbackState === 'loading';
  const isUnavailableOrError =
    playbackState === 'unavailable' || playbackState === 'error';

  const secondaryLabel = !track
    ? 'Selecione uma música para começar'
    : isResolvingOrLoading
      ? `${track.artist} · Carregando...`
      : isUnavailableOrError
        ? statusMessage || `${track.artist} · Indisponível`
        : track.artist;

  const repeatLabel =
    repeat === 'off'
      ? 'Repetir: desligado'
      : repeat === 'all'
        ? 'Repetir: todas'
        : 'Repetir: faixa atual';
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;
  const followedLikersLabel = followedTrackLikers
    ? formatFollowedTrackLikers(followedTrackLikers)
    : null;

  return (
    <footer className="shrink-0 bg-canvas px-2.5 pb-2.5">
      <div className="grid h-22 grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)_minmax(0,1fr)] items-center gap-3.5 rounded-xl border border-white/10 bg-[#0d0d10] px-3.5 sm:gap-4.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
          <AlbumArt
            artworkUrl={track?.artworkUrl}
            alt={track?.title ?? ''}
            className="size-12 shrink-0 rounded-md sm:size-13.5"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">
              {track ? track.title : 'Nenhuma faixa tocando'}
            </div>
            <div
              title={secondaryLabel}
              className={`truncate text-xs ${
                isUnavailableOrError ? 'text-zinc-300' : 'text-zinc-400'
              }`}
            >
              {secondaryLabel}
            </div>
            {followedLikersLabel && (
              <div className="max-w-full truncate text-2xs text-zinc-500" title={followedLikersLabel}>
                {followedLikersLabel}
              </div>
            )}
          </div>
          {track && !track.isLocal && (
            <IconButton
              label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
              size="md"
              active={isLiked}
              onClick={() => onToggleLike(track)}
            >
              <Heart className={`size-4.5 ${isLiked ? 'fill-white text-white' : ''}`} />
            </IconButton>
          )}
        </div>

        <div className="flex min-w-0 flex-col items-center gap-2">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <IconButton
              label={shuffle ? 'Ordem aleatória: ligada' : 'Ordem aleatória: desligada'}
              size="md"
              active={shuffle}
              onClick={onToggleShuffle}
            >
              <Shuffle className="size-4.5" />
            </IconButton>
            <IconButton
              label="Anterior"
              size="md"
              disabled={!track}
              onClick={onPrev}
              className="text-zinc-200"
            >
              <SkipBack className="size-4.5 fill-current" />
            </IconButton>
            <button
              type="button"
              disabled={!track}
              aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
              onClick={onTogglePlayPause}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
            >
              {isPlaying ? (
                <Pause className="size-4.5 fill-current" />
              ) : (
                <Play className="ml-0.5 size-4.5 fill-current" />
              )}
            </button>
            <IconButton
              label="Próxima"
              size="md"
              disabled={!track}
              onClick={onNext}
              className="text-zinc-200"
            >
              <SkipForward className="size-4.5 fill-current" />
            </IconButton>
            <IconButton
              label={repeatLabel}
              size="md"
              active={repeat !== 'off'}
              onClick={onCycleRepeat}
            >
              {repeat === 'one' ? (
                <Repeat1 className="size-4.5" />
              ) : (
                <Repeat className="size-4.5" />
              )}
            </IconButton>
          </div>

          <div className="flex w-full max-w-2xl items-center gap-2.5">
            <span className="w-10 text-right text-xs tabular-nums text-zinc-400">
              {formatTime(clampedTime)}
            </span>
            <input
              type="range"
              className="range min-w-0 flex-1"
              aria-label="Progresso da faixa"
              disabled={!track || maxDuration <= 0}
              min={0}
              max={maxDuration > 0 ? maxDuration : 100}
              step={1}
              value={clampedTime}
              onChange={(e) => onSeek(Number(e.currentTarget.value))}
              style={fillStyle(progress)}
            />
            <span className="w-10 text-xs tabular-nums text-zinc-400">
              {formatTime(maxDuration)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5">
          <IconButton
            label="Detalhes da faixa atual"
            size="md"
            active={panel === 'nowPlaying'}
            onClick={() => onTogglePanel('nowPlaying')}
          >
            <MicVocal className="size-4.5" />
          </IconButton>
          <IconButton
            label="Fila de reprodução"
            size="md"
            active={panel === 'queue'}
            onClick={() => onTogglePanel('queue')}
          >
            <ListMusic className="size-4.5" />
          </IconButton>
          <span className="hidden md:inline-flex">
            <IconButton label="Conectar a um dispositivo" size="md">
              <Speaker className="size-4.5" />
            </IconButton>
          </span>
          <div className="ml-1 hidden items-center gap-1.5 sm:flex">
            <IconButton label={muted ? 'Ativar som' : 'Silenciar'} size="md" onClick={onToggleMute}>
              <VolumeIcon className="size-4.5" />
            </IconButton>
            <input
              type="range"
              className="range w-24 lg:w-28"
              aria-label="Volume"
              min={0}
              max={100}
              step={1}
              value={muted ? 0 : volume}
              onChange={(e) => onChangeVolume(Number(e.currentTarget.value))}
              style={fillStyle(muted ? 0 : volume)}
            />
          </div>
          <span className="hidden xl:inline-flex">
            <IconButton
              label={panel === null ? 'Mostrar painel lateral' : 'Ocultar painel lateral'}
              size="md"
              onClick={onToggleSidebarPanel}
            >
              <PanelRight className="size-4.5" />
            </IconButton>
          </span>
        </div>
      </div>
    </footer>
  );
}
