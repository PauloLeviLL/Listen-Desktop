
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  AudioLines,
  Heart,
  Headphones,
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
import type { PlaybackLifecycleState } from '../services/playbackManager.ts';
import type { PanelTab } from './NowPlayingPanel.tsx';
import { IconButton } from './ui/icon-button.tsx';
import { FollowedLikersIndicator } from './FollowedLikersIndicator.tsx';
import type { AlbumArtworkTheme } from '../utils/albumArtworkTheme.ts';
import { useAudioOutputDevice } from '../hooks/useAudioOutputDevice.ts';
import { openBluetoothSettings } from '../services/audioOutputDevice.ts';
import { isTauriRuntime } from '../services/mediaStorage.ts';

function fillStyle(percent: number): CSSProperties {
  const safe = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return { '--fill': `${safe}%` } as CSSProperties;
}

interface PlayerBarProps {
  track: CatalogTrack | null;
  artworkTheme?: AlbumArtworkTheme;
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
  onOpenUser: (username: string) => void;
}

export function PlayerBar({
  track,
  artworkTheme,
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
  onOpenUser,
}: PlayerBarProps) {
  const audioOutput = useAudioOutputDevice();

  // Referências do marquee do dispositivo de áudio.
  const audioOutputViewportRef = useRef<HTMLSpanElement | null>(null);
  const audioOutputMeasureRef = useRef<HTMLSpanElement | null>(null);

  const [audioOutputMarquee, setAudioOutputMarquee] = useState({
    enabled: false,
    duration: 0,
  });

  useLayoutEffect(() => {
    const viewport = audioOutputViewportRef.current;
    const measureText = audioOutputMeasureRef.current;

    if (!viewport || !measureText || !audioOutput) {
      setAudioOutputMarquee({ enabled: false, duration: 0 });
      return;
    }

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    );

    const measure = () => {
      const textWidth = measureText.scrollWidth;
      const distance = textWidth - viewport.clientWidth;
      const enabled = !reducedMotion.matches && distance > 1;

      const cycleDistance = textWidth + 32;
      const animationDuration = Math.max(
        4,
        (cycleDistance / 32) / 0.76,
      );

      setAudioOutputMarquee((current) =>
        current.enabled === enabled &&
        current.duration === animationDuration
          ? current
          : {
              enabled,
              duration: animationDuration,
            },
      );
    };

    measure();

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);

    observer?.observe(viewport);
    observer?.observe(measureText);

    window.addEventListener('resize', measure);
    reducedMotion.addEventListener('change', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      reducedMotion.removeEventListener('change', measure);
    };
  }, [audioOutput]);

  const [audioSettingsError, setAudioSettingsError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    console.info(
      `[AudioOutput] PlayerBar committed=${
        audioOutput
          ? `endpoint_visible kind=${audioOutput.kind}`
          : 'no_endpoint'
      }`,
    );
  }, [audioOutput]);

  const maxDuration = duration > 0 ? duration : track?.durationSeconds ?? 0;
  const clampedTime = Math.min(currentTime, maxDuration || currentTime);
  const progress =
    maxDuration > 0 ? (clampedTime / maxDuration) * 100 : 0;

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

  const VolumeIcon =
    muted || volume === 0
      ? VolumeX
      : volume < 50
        ? Volume1
        : Volume2;

  const AudioOutputIcon =
    audioOutput?.kind === 'headphones'
      ? Headphones
      : audioOutput?.kind === 'speaker'
        ? Speaker
        : audioOutput
          ? AudioLines
          : Speaker;

  const handleConnectAudioDevice = async () => {
    setAudioSettingsError(null);

    if (!isTauriRuntime()) return;

    try {
      await openBluetoothSettings();
    } catch (error) {
      console.error(
        '[AudioOutput] Failed to open Windows Bluetooth settings.',
        error,
      );

      setAudioSettingsError(
        'Não foi possível abrir as configurações Bluetooth do Windows.',
      );
    }
  };

  const playerThemeStyle =
    track && artworkTheme
      ? { backgroundColor: artworkTheme.lyricsAccent }
      : undefined;

  const progressThemeStyle =
    track && artworkTheme
      ? {
          '--player-progress-color': `color-mix(in srgb, ${artworkTheme.base} 48%, white)`,
        } as CSSProperties
      : undefined;

  return (
    <footer className="shrink-0 bg-canvas px-2.5 pb-2.5">
      <div
        style={playerThemeStyle}
        className="grid h-22 grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)_minmax(0,1fr)] items-center gap-3.5 rounded-xl border border-white/10 bg-[#0d0d10] px-3.5 transition-[background-color] duration-700 ease-out sm:gap-4.5 sm:px-5 motion-reduce:transition-none"
      >
        {/* Informações da faixa */}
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
              className="truncate text-xs text-white"
            >
              {secondaryLabel}
            </div>

            <FollowedLikersIndicator
              data={followedTrackLikers}
              onOpenUser={onOpenUser}
              size={20}
              maxVisible={2}
              className="mt-0.5 max-w-full"
              textTone="white"
            />
          </div>

          {track && !track.isLocal && (
            <IconButton
              label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
              size="md"
              active={isLiked}
              onClick={() => onToggleLike(track)}
            >
              <Heart
                className={`size-4.5 ${
                  isLiked ? 'fill-white text-white' : ''
                }`}
              />
            </IconButton>
          )}
        </div>

        {/* Controles de reprodução */}
        <div className="flex min-w-0 flex-col items-center gap-2">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <IconButton
              label={
                shuffle
                  ? 'Ordem aleatória: ligada'
                  : 'Ordem aleatória: desligada'
              }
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

          {/* Barra de progresso */}
          <div className="flex w-full max-w-2xl items-center gap-2.5">
            <span className="w-10 text-right text-xs tabular-nums text-white">
              {formatTime(clampedTime)}
            </span>

            <input
              type="range"
              className="range player-range min-w-0 flex-1"
              aria-label="Progresso da faixa"
              disabled={!track || maxDuration <= 0}
              min={0}
              max={maxDuration > 0 ? maxDuration : 100}
              step={1}
              value={clampedTime}
              onChange={(event) =>
                onSeek(Number(event.currentTarget.value))
              }
              style={{
                ...fillStyle(progress),
                ...(progressThemeStyle ?? {}),
              }}
            />

            <span className="w-10 text-xs tabular-nums text-white">
              {formatTime(maxDuration)}
            </span>
          </div>
        </div>

        {/* Controles do lado direito */}
        <div className="relative flex items-center justify-end gap-1.5">
          <IconButton
            label="Detalhes da faixa atual"
            size="md"
            active={panel === 'nowPlaying'}
            onClick={() => onTogglePanel('nowPlaying')}
            className="text-white"
          >
            <MicVocal className="size-4.5" />
          </IconButton>

          <IconButton
            label="Fila de reprodução"
            size="md"
            active={panel === 'queue'}
            onClick={() => onTogglePanel('queue')}
            className="text-white"
          >
            <ListMusic className="size-4.5" />
          </IconButton>

          <span className="hidden md:inline-flex">
            <IconButton
              label={
                audioOutput
                  ? `Saída de áudio: ${audioOutput.name}`
                  : audioSettingsError ?? 'Conectar a um dispositivo'
              }
              size="md"
              onClick={handleConnectAudioDevice}
              className="text-white"
            >
              <AudioOutputIcon className="size-4.5 shrink-0" />
            </IconButton>

            {audioSettingsError && (
              <span className="sr-only" role="status">
                {audioSettingsError}
              </span>
            )}
          </span>

          <div className="ml-1 hidden items-center gap-1.5 sm:flex">
            <IconButton
              label={muted ? 'Ativar som' : 'Silenciar'}
              size="md"
              onClick={onToggleMute}
              className="text-white"
            >
              <VolumeIcon className="size-4.5" />
            </IconButton>

            <input
              type="range"
              className="range volume-range w-24 lg:w-28"
              aria-label="Volume"
              min={0}
              max={100}
              step={1}
              value={muted ? 0 : volume}
              onChange={(event) =>
                onChangeVolume(Number(event.currentTarget.value))
              }
              style={fillStyle(muted ? 0 : volume)}
            />
          </div>

          <span className="hidden xl:inline-flex">
            <IconButton
              label={
                panel === null
                  ? 'Mostrar painel lateral'
                  : 'Ocultar painel lateral'
              }
              size="md"
              onClick={onToggleSidebarPanel}
              className="text-white"
            >
              <PanelRight className="size-4.5" />
            </IconButton>
          </span>

          {/* Nome da saída de áudio com marquee */}
          {audioOutput && (
            <div
              title={audioOutput.name}
              className="absolute right-14 top-full mt-0.5 flex max-w-44 items-center justify-end gap-1.5 text-2xs text-white"
            >
              <AudioOutputIcon
                className="size-3.5 shrink-0"
                aria-hidden="true"
              />

              <span
                ref={audioOutputViewportRef}
                className="device-name-viewport min-w-0"
              >
                {/* Medidor permanente: não é substituído pelo marquee */}
                <span
                  ref={audioOutputMeasureRef}
                  className="device-name-measure"
                  aria-hidden="true"
                >
                  {audioOutput.name}
                </span>

                {audioOutputMarquee.enabled ? (
                  <span
                    key={audioOutput.name}
                    className="device-name-track"
                    style={
                      {
                        '--now-playing-marquee-duration': `${audioOutputMarquee.duration}s`,
                      } as CSSProperties
                    }
                  >
                    <span
                      className="device-name-copy"
                      aria-hidden="true"
                    >
                      {audioOutput.name}
                    </span>

                    <span
                      className="device-name-copy"
                      aria-hidden="true"
                    >
                      {audioOutput.name}
                    </span>
                  </span>
                ) : (
                  <span className="device-name-static">
                    {audioOutput.name}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
