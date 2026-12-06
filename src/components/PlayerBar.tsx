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
import type { Track } from '../data.ts';
import { formatTime } from '../player.ts';
import type { PlayerState } from '../player.ts';
import { IconButton } from './IconButton.tsx';
import type { PanelTab } from './NowPlayingPanel.tsx';

function fillStyle(percent: number): CSSProperties {
  return { '--fill': `${percent}%` } as CSSProperties;
}

interface PlayerBarProps {
  player: PlayerState;
  track: Track;
  isLiked: boolean;
  panel: PanelTab | null;
  volume: number;
  muted: boolean;
  onToggleLike: (trackId: string) => void;
  onToggleShuffle: () => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onCycleRepeat: () => void;
  onSeek: (time: number) => void;
  onTogglePanel: (tab: PanelTab) => void;
  onToggleSidebarPanel: () => void;
  onToggleMute: () => void;
  onChangeVolume: (value: number) => void;
}

export function PlayerBar({
  player,
  track,
  isLiked,
  panel,
  volume,
  muted,
  onToggleLike,
  onToggleShuffle,
  onPrev,
  onTogglePlay,
  onNext,
  onCycleRepeat,
  onSeek,
  onTogglePanel,
  onToggleSidebarPanel,
  onToggleMute,
  onChangeVolume,
}: PlayerBarProps) {
  const progress = (player.time / track.duration) * 100;
  const repeatLabel =
    player.repeat === 'off'
      ? 'Repetir: desligado'
      : player.repeat === 'all'
        ? 'Repetir: todas'
        : 'Repetir: faixa atual';
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  return (
    <footer className="shrink-0 bg-canvas px-2 pb-2">
      <div className="glass grid h-20 grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-4 rounded-xl px-4">
        <div className="flex min-w-0 items-center gap-3">
          <AlbumArt coverKey={track.coverKey} className="size-12 rounded-md" />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{track.title}</div>
            <div className="truncate text-xs text-pale-slate">{track.artist}</div>
          </div>
          <IconButton
            label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
            active={isLiked}
            onClick={() => onToggleLike(track.id)}
          >
            <Heart className={`size-4 ${isLiked ? 'fill-white' : ''}`} />
          </IconButton>
        </div>

        <div className="flex min-w-0 flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <IconButton
              label={player.shuffle ? 'Ordem aleatória: ligada' : 'Ordem aleatória: desligada'}
              active={player.shuffle}
              onClick={onToggleShuffle}
            >
              <Shuffle className="size-4" />
            </IconButton>
            <IconButton label="Anterior" onClick={onPrev} className="text-white/80">
              <SkipBack className="size-4 fill-current" />
            </IconButton>
            <button
              type="button"
              aria-label={player.playing ? 'Pausar' : 'Reproduzir'}
              onClick={onTogglePlay}
              className="grid size-9 place-items-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
            >
              {player.playing ? (
                <Pause className="size-4 fill-current" />
              ) : (
                <Play className="ml-0.5 size-4 fill-current" />
              )}
            </button>
            <IconButton label="Próxima" onClick={onNext} className="text-white/80">
              <SkipForward className="size-4 fill-current" />
            </IconButton>
            <IconButton
              label={repeatLabel}
              active={player.repeat !== 'off'}
              onClick={onCycleRepeat}
            >
              {player.repeat === 'one' ? (
                <Repeat1 className="size-4" />
              ) : (
                <Repeat className="size-4" />
              )}
            </IconButton>
          </div>

          <div className="flex w-full max-w-xl items-center gap-2.5">
            <span className="w-9 text-right text-[11px] tabular-nums text-pale-slate">
              {formatTime(player.time)}
            </span>
            <input
              type="range"
              className="range min-w-0 flex-1"
              aria-label="Progresso da faixa"
              min={0}
              max={track.duration}
              step={1}
              value={player.time}
              onChange={(e) => onSeek(Number(e.currentTarget.value))}
              style={fillStyle(progress)}
            />
            <span className="w-9 text-[11px] tabular-nums text-pale-slate">
              {formatTime(track.duration)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1">
          <IconButton
            label="Letra e música atual"
            active={panel === 'nowPlaying'}
            onClick={() => onTogglePanel('nowPlaying')}
          >
            <MicVocal className="size-4" />
          </IconButton>
          <IconButton
            label="Fila de reprodução"
            active={panel === 'queue'}
            onClick={() => onTogglePanel('queue')}
          >
            <ListMusic className="size-4" />
          </IconButton>
          <IconButton label="Conectar a um dispositivo">
            <Speaker className="size-4" />
          </IconButton>
          <div className="ml-1 flex items-center gap-1">
            <IconButton label={muted ? 'Ativar som' : 'Silenciar'} onClick={onToggleMute}>
              <VolumeIcon className="size-4" />
            </IconButton>
            <input
              type="range"
              className="range w-24"
              aria-label="Volume"
              min={0}
              max={100}
              step={1}
              value={muted ? 0 : volume}
              onChange={(e) => onChangeVolume(Number(e.currentTarget.value))}
              style={fillStyle(muted ? 0 : volume)}
            />
          </div>
          <span className="hidden xl:block">
            <IconButton
              label={panel === null ? 'Mostrar painel lateral' : 'Ocultar painel lateral'}
              onClick={onToggleSidebarPanel}
            >
              <PanelRight className="size-4" />
            </IconButton>
          </span>
        </div>
      </div>
    </footer>
  );
}