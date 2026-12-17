import type { CatalogTrack } from './listenApi';
import type { YouTubeEmbedAdapter } from './playbackManager';

const YT_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const YT_IFRAME_SCRIPT_ID = 'listen-youtube-iframe-api';
const YT_HOST_CONTAINER_ID = 'listen-youtube-embed-host';
const STOP_CONFIRMATION_TIMEOUT_MS = 5000;
const VIDEO_CUE_TIMEOUT_MS = 10000;
const SEEK_CONFIRMATION_TIMEOUT_MS = 5000;
const SEEK_CONFIRMATION_TOLERANCE_SECONDS = 2.5;
const SEEK_POLL_INTERVAL_MS = 100;
const PLAY_START_TIMEOUT_MS = 20000;
const PLAY_BUFFERING_MAX_MS = 60000;

class YouTubeOperationCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YouTubeOperationCancelledError';
  }
}

class YouTubeAutoplayBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YouTubeAutoplayBlockedError';
  }
}

interface YTPlayerInstance {
  loadVideoById: (
    mediaContentUrlOrObject:
      | string
      | {
          videoId: string;
          startSeconds?: number;
        },
    startSeconds?: number,
  ) => void;
  cueVideoById: (
    mediaContentUrlOrObject:
      | string
      | {
          videoId: string;
          startSeconds?: number;
        },
    startSeconds?: number,
  ) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getVolume: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoUrl: () => string;
  destroy?: () => void;
}

interface YTPlayerEvent {
  target: YTPlayerInstance;
  data: number;
}

interface YTAutoplayBlockedEvent {
  target: YTPlayerInstance;
}

interface YTStopWaiter {
  player: YTPlayerInstance;
  videoId: string;
  resolve: () => void;
  reject: (error: Error) => void;
  timeoutId: number;
}

interface YTVideoCueWaiter {
  player: YTPlayerInstance;
  track: CatalogTrack;
  videoId: string;
  resolve: () => void;
  reject: (error: Error) => void;
  timeoutId: number;
}

interface YTPlayWaiter {
  player: YTPlayerInstance;
  track: CatalogTrack;
  resolve: () => void;
  reject: (error: Error) => void;
  timeoutId: number;
  startedAt: number;
  promise: Promise<void>;
}

interface YTCuedSeekOperation {
  player: YTPlayerInstance;
  track: CatalogTrack;
  desiredSeconds: number;
  promise: Promise<void>;
}

interface YTPlayerOptions {
  width?: string | number;
  height?: string | number;
  videoId?: string;
  host?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTPlayerEvent) => void;
    onError?: (event: YTPlayerEvent) => void;
    onAutoplayBlocked?: (event: YTAutoplayBlockedEvent) => void;
  };
}

interface YTNamespace {
  Player: new (elementId: string, options: YTPlayerOptions) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface ListenYouTubeEmbedAdapterCallbacks {
  onLoadedMetadata?: (duration: number, track: CatalogTrack) => void;
  onTimeUpdate?: (currentTime: number, duration: number, track: CatalogTrack) => void;
  onPlay?: (track: CatalogTrack) => void;
  onPause?: (currentTime: number, track: CatalogTrack | null) => void;
  onEnded?: (track: CatalogTrack) => void;
  onError?: (message: string, track: CatalogTrack | null) => void;
  onUnavailable?: (message: string, track: CatalogTrack | null) => void;
  onDefinitiveUnavailable?: (message: string, track: CatalogTrack) => void;
}

export function isDefinitiveYouTubePlaybackError(code: number): boolean {
  return code === 2 || code === 100 || code === 101 || code === 150;
}

export function extractYouTubeVideoId(
  track: Pick<CatalogTrack, 'provider' | 'externalId' | 'streamUrl'>,
): string | null {
  const candidates = [
    (track.externalId || '').trim(),
    (track.streamUrl || '').trim(),
  ];

  for (const raw of candidates) {
    if (!raw) continue;

    if (YT_VIDEO_ID_REGEX.test(raw)) {
      return raw;
    }

    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();

      if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
        const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
        if (YT_VIDEO_ID_REGEX.test(seg)) return seg;
      }

      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        const vParam = (parsed.searchParams.get('v') || '').trim();
        if (YT_VIDEO_ID_REGEX.test(vParam)) return vParam;

        const parts = parsed.pathname.split('/').filter(Boolean);
        const embedIdx = parts.findIndex((p) =>
          ['embed', 'v', 'shorts', 'live'].includes(p.toLowerCase()),
        );
        if (embedIdx >= 0 && parts[embedIdx + 1]) {
          const candidateId = parts[embedIdx + 1].trim();
          if (YT_VIDEO_ID_REGEX.test(candidateId)) return candidateId;
        }
      }
    } catch {
      // Não é URL válida; segue para próximo candidato
    }
  }

  return null;
}

function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Identificador de vídeo inválido no player incorporado.';
    case 5:
      return 'O player HTML5 não conseguiu reproduzir este conteúdo no ambiente atual.';
    case 100:
      return 'Este vídeo não foi encontrado ou foi removido.';
    case 101:
    case 150:
      return 'O proprietário do vídeo desativou a reprodução incorporada.';
    default:
      return 'Não foi possível reproduzir esta faixa via YouTube Embed.';
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window !== 'undefined' && window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Ambiente sem DOM para carregar o YouTube IFrame API.'));
      return;
    }

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousReady) {
        try {
          previousReady();
        } catch {
          // Ignora callback anterior
        }
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API inicializou sem o construtor Player.'));
      }
    };

    const existingScript = document.getElementById(
      YT_IFRAME_SCRIPT_ID,
    ) as HTMLScriptElement | null;
    if (!existingScript) {
      const script = document.createElement('script');
      script.id = YT_IFRAME_SCRIPT_ID;
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiLoadPromise = null;
        reject(new Error('Falha de rede ao carregar o script do YouTube IFrame API.'));
      };
      document.head.appendChild(script);
    }

    const pollInterval = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(pollInterval);
        resolve(window.YT);
      }
    }, 150);

    window.setTimeout(() => {
      window.clearInterval(pollInterval);
      if (!window.YT?.Player) {
        apiLoadPromise = null;
        reject(new Error('Tempo esgotado ao carregar o YouTube IFrame API.'));
      }
    }, 10000);
  });

  return apiLoadPromise;
}

export class ListenYouTubeEmbedAdapter implements YouTubeEmbedAdapter {
  private readonly callbacks: ListenYouTubeEmbedAdapterCallbacks;
  private player: YTPlayerInstance | null = null;
  private playerElementId: string | null = null;
  private readyPromise: Promise<YTPlayerInstance> | null = null;
  private isReady = false;
  private activeTrack: CatalogTrack | null = null;
  private volume0To100 = 80;
  private muted = false;
  private tickTimer: number | null = null;
  private endedEmittedForTrack = false;
  private stopWaiter: YTStopWaiter | null = null;
  private videoCueWaiter: YTVideoCueWaiter | null = null;
  private playWaiter: YTPlayWaiter | null = null;
  private cuedSeekOperation: YTCuedSeekOperation | null = null;
  private pendingStop: Promise<void> | null = null;
  private playerGeneration = 0;
  private quarantineError: string | null = null;
  private quarantinedPlayer: YTPlayerInstance | null = null;
  private disposed = false;

  public constructor(callbacks: ListenYouTubeEmbedAdapterCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private ensureHostContainer(): string {
    if (typeof document === 'undefined') {
      throw new Error('DOM indisponível para o player incorporado.');
    }

    let host = document.getElementById(YT_HOST_CONTAINER_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = YT_HOST_CONTAINER_ID;
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.left = '-9999px';
      host.style.top = '-9999px';
      host.style.width = '1px';
      host.style.height = '1px';
      host.style.overflow = 'hidden';
      host.style.pointerEvents = 'none';
      host.style.opacity = '0';
      document.body.appendChild(host);
    }

    if (!this.playerElementId) {
      this.playerElementId = `listen-yt-player-slot-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
    }

    let slot = document.getElementById(this.playerElementId);
    if (!slot) {
      slot = document.createElement('div');
      slot.id = this.playerElementId;
      host.appendChild(slot);
    }

    return this.playerElementId;
  }

  private async ensurePlayer(initialVideoId: string): Promise<YTPlayerInstance> {
    if (this.disposed) {
      throw new Error('O adapter do player do YouTube já foi descartado.');
    }

    if (this.player && this.isReady) {
      return this.player;
    }

    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = (async () => {
      const YT = await loadYouTubeIframeApi();
      if (this.disposed) {
        throw new Error('O adapter do player do YouTube já foi descartado.');
      }
      const generation = this.playerGeneration;
      const elementId = this.ensureHostContainer();

      // Em WebView2/Tauri, usar origin HTTP/HTTPS quando disponível evita origin=null bloqueado
      const pageOrigin =
        typeof window !== 'undefined' &&
        /^https?:\/\//i.test(window.location?.origin ?? '')
          ? window.location.origin
          : undefined;

      return await new Promise<YTPlayerInstance>((resolve, reject) => {
        let settled = false;

        const timeoutId = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            this.readyPromise = null;
            reject(new Error('Tempo esgotado ao inicializar o player do YouTube.'));
          }
        }, 10000);

        const playerVars: Record<string, string | number> = {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        };

        if (pageOrigin) {
          playerVars.origin = pageOrigin;
        }

        const instance = new YT.Player(elementId, {
          width: 1,
          height: 1,
          videoId: initialVideoId,
          host: 'https://www.youtube-nocookie.com',
          playerVars,
          events: {
            onReady: (event) => {
              window.clearTimeout(timeoutId);
              if (generation !== this.playerGeneration || this.quarantineError) {
                settled = true;
                reject(new Error('Instância antiga do player do YouTube invalidada.'));
                return;
              }
              this.player = event.target;
              this.isReady = true;
              this.applyVolumeInternal(event.target);
              if (!settled) {
                settled = true;
                resolve(event.target);
              }
            },
            onStateChange: (event) => {
              this.handlePlayerStateEvent(event, YT.PlayerState);
            },
            onError: (event) => {
              const message = describeYouTubeError(event.data);
              if (this.videoCueWaiter?.player === event.target) {
                this.cancelVideoCueWaiter(message);
              }
              if (!this.isCurrentPlayerEvent(event)) {
                if (!settled) {
                  window.clearTimeout(timeoutId);
                  settled = true;
                  this.readyPromise = null;
                  reject(new Error(message));
                }
                return;
              }
              const playWaiter = this.playWaiter;
              if (playWaiter?.player === event.target && playWaiter.track === this.activeTrack) {
                this.finishPlayWaiter(playWaiter, new Error(message));
              }
              window.clearTimeout(timeoutId);
              this.stopProgressLoop();
              const failedTrack = this.activeTrack;
              const definitive = isDefinitiveYouTubePlaybackError(event.data);
              if (failedTrack && definitive) this.callbacks.onDefinitiveUnavailable?.(message, failedTrack);
              if (!settled) {
                settled = true;
                this.readyPromise = null;
                reject(new Error(message));
                return;
              }
              if (definitive) {
                this.callbacks.onUnavailable?.(message, this.activeTrack);
              } else {
                this.callbacks.onError?.(message, this.activeTrack);
              }
            },
            onAutoplayBlocked: (event) => this.handleAutoplayBlocked(event),
          },
        });

        this.player = instance;
      });
    })();

    return this.readyPromise;
  }

  private applyVolumeInternal(target: YTPlayerInstance): void {
    try {
      if (this.muted || this.volume0To100 <= 0) {
        target.setVolume(0);
        target.mute();
      } else {
        target.unMute();
        target.setVolume(Math.min(100, Math.max(0, Math.round(this.volume0To100))));
      }
    } catch {
      // Ignora erro de volume antes de pronto
    }
  }

  private startProgressLoop(): void {
    this.stopProgressLoop();
    this.tickTimer = window.setInterval(() => {
      const track = this.activeTrack;
      const p = this.player;
      if (!track || !p || !this.isReady) return;

      try {
        const current = Math.max(0, Number(p.getCurrentTime()) || 0);
        const rawDur = Number(p.getDuration()) || 0;
        const total =
          rawDur > 0
            ? rawDur
            : track.durationSeconds > 0
              ? track.durationSeconds
              : 0;
        if (total > 0) {
          this.callbacks.onLoadedMetadata?.(total, track);
        }
        this.callbacks.onTimeUpdate?.(current, total, track);
      } catch {
        // Ignora erro momentâneo durante transição
      }
    }, 400);
  }

  private stopProgressLoop(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private handleStateChange(
    stateCode: number,
    playerStates: YTNamespace['PlayerState'],
  ): void {
    const track = this.activeTrack;
    if (!track) return;

    if (stateCode === playerStates.PLAYING) {
      this.endedEmittedForTrack = false;
      const p = this.player;
      if (p) {
        this.applyVolumeInternal(p);
        const dur = Number(p.getDuration()) || track.durationSeconds || 0;
        if (dur > 0) {
          this.callbacks.onLoadedMetadata?.(dur, track);
        }
      }
      this.startProgressLoop();
      this.callbacks.onPlay?.(track);
      return;
    }

    if (stateCode === playerStates.PAUSED) {
      this.stopProgressLoop();
      const pos = this.player ? Math.max(0, Number(this.player.getCurrentTime()) || 0) : 0;
      this.callbacks.onPause?.(pos, track);
      return;
    }

    if (stateCode === playerStates.ENDED) {
      this.stopProgressLoop();
      if (!this.endedEmittedForTrack) {
        this.endedEmittedForTrack = true;
        this.callbacks.onEnded?.(track);
      }
    }
  }

  private getPlayerVideoId(player: YTPlayerInstance): string | null {
    try {
      return extractYouTubeVideoId({
        provider: 'youtube',
        externalId: '',
        streamUrl: player.getVideoUrl(),
      });
    } catch {
      return null;
    }
  }

  private isCurrentPlayerEvent(event: YTPlayerEvent): boolean {
    if (this.player && event.target !== this.player) return false;
    if (!this.activeTrack) return false;

    const expectedVideoId = extractYouTubeVideoId(this.activeTrack);
    return Boolean(
      expectedVideoId && this.getPlayerVideoId(event.target) === expectedVideoId,
    );
  }

  private handlePlayerStateEvent(
    event: YTPlayerEvent,
    playerStates: YTNamespace['PlayerState'],
  ): void {
    const waiter = this.stopWaiter;
    if (waiter && event.target === waiter.player) {
      this.confirmStopIfObserved(waiter, event.data);
      if (this.stopWaiter) return;
    }

    if (
      !this.isCurrentPlayerEvent(event) ||
      event.data !== event.target.getPlayerState()
    ) {
      return;
    }

    const playWaiter = this.playWaiter;
    if (playWaiter?.player === event.target && playWaiter.track === this.activeTrack) {
      if (event.data === playerStates.PLAYING) this.finishPlayWaiter(playWaiter);
      // The bounded deadline is extended while the player reports buffering.
    }

    const cueWaiter = this.videoCueWaiter;
    if (
      cueWaiter &&
      cueWaiter.player === event.target &&
      cueWaiter.track === this.activeTrack &&
      event.data === playerStates.CUED &&
      this.getPlayerVideoId(event.target) === cueWaiter.videoId
    ) {
      this.finishVideoCueWaiter(cueWaiter);
    }

    this.handleStateChange(event.data, playerStates);
  }

  private finishPlayWaiter(waiter: YTPlayWaiter, error?: Error): void {
    if (this.playWaiter !== waiter) return;
    window.clearTimeout(waiter.timeoutId);
    this.playWaiter = null;
    if (error) waiter.reject(error);
    else waiter.resolve();
  }

  private handleAutoplayBlocked(event: YTAutoplayBlockedEvent): void {
    if (event.target !== this.player || !this.activeTrack) return;
    const message = 'O navegador bloqueou o início da reprodução do YouTube.';
    const waiter = this.playWaiter;
    if (waiter?.player === event.target && waiter.track === this.activeTrack) {
      this.finishPlayWaiter(waiter, new YouTubeAutoplayBlockedError(message));
      return;
    }
    this.callbacks.onError?.(message, this.activeTrack);
  }

  private waitForPlaybackStart(
    player: YTPlayerInstance,
    track: CatalogTrack,
  ): Promise<void> {
    if (this.playWaiter?.player === player && this.playWaiter.track === track) {
      return this.playWaiter.promise;
    }
    if (this.playWaiter) {
      this.finishPlayWaiter(this.playWaiter, new YouTubeOperationCancelledError('A retomada foi substituída.'));
    }
    let waiter!: YTPlayWaiter;
    const promise = new Promise<void>((resolve, reject) => {
      waiter = {
        player,
        track,
        resolve,
        reject,
        timeoutId: 0,
        startedAt: Date.now(),
        promise: Promise.resolve(),
      };
      const armTimeout = (delay: number) => {
        waiter.timeoutId = window.setTimeout(() => {
          if (this.playWaiter !== waiter) return;
          let state: number | null = null;
          try { state = player.getPlayerState(); } catch { /* player may be detached */ }
          const bufferedLongEnough = Date.now() - waiter.startedAt >= PLAY_BUFFERING_MAX_MS;
          if (state === window.YT?.PlayerState.BUFFERING && !bufferedLongEnough) {
            armTimeout(Math.min(10000, PLAY_BUFFERING_MAX_MS - (Date.now() - waiter.startedAt)));
            return;
          }
          this.finishPlayWaiter(waiter, new Error(
            'Tempo esgotado aguardando o início da reprodução do YouTube.',
          ));
        }, delay);
      };
      this.playWaiter = waiter;
      armTimeout(PLAY_START_TIMEOUT_MS);
    });
    waiter.promise = promise;
    return promise;
  }

  private finishVideoCueWaiter(waiter: YTVideoCueWaiter): void {
    if (this.videoCueWaiter !== waiter) return;
    window.clearTimeout(waiter.timeoutId);
    this.videoCueWaiter = null;
    waiter.resolve();
  }

  private cancelVideoCueWaiter(message: string): void {
    const waiter = this.videoCueWaiter;
    if (!waiter) return;
    window.clearTimeout(waiter.timeoutId);
    this.videoCueWaiter = null;
    waiter.reject(new YouTubeOperationCancelledError(message));
  }

  private waitForVideoCue(
    player: YTPlayerInstance,
    track: CatalogTrack,
    videoId: string,
  ): Promise<void> {
    this.cancelVideoCueWaiter('A preparação do vídeo foi substituída por outra faixa.');
    return new Promise<void>((resolve, reject) => {
      const waiter: YTVideoCueWaiter = {
        player,
        track,
        videoId,
        resolve,
        reject,
        timeoutId: window.setTimeout(() => {
          if (this.videoCueWaiter !== waiter) return;
          this.videoCueWaiter = null;
          reject(new Error('Tempo esgotado aguardando a preparação do vídeo do YouTube.'));
        }, VIDEO_CUE_TIMEOUT_MS),
      };
      this.videoCueWaiter = waiter;
    });
  }

  private async cueVideoAtPosition(
    player: YTPlayerInstance,
    track: CatalogTrack,
    videoId: string,
    startSeconds: number,
  ): Promise<void> {
    const cueReady = this.waitForVideoCue(player, track, videoId);
    try {
      player.cueVideoById({
        videoId,
        startSeconds: Number.isFinite(startSeconds) ? Math.max(0, startSeconds) : 0,
      });
    } catch (error) {
      this.cancelVideoCueWaiter('A preparação do vídeo falhou antes do estado CUED.');
      await cueReady.catch(() => undefined);
      throw error;
    }
    await cueReady;
    if (
      this.activeTrack !== track ||
      this.player !== player ||
      this.getPlayerVideoId(player) !== videoId
    ) {
      throw new Error('A preparação do vídeo foi substituída por outra faixa.');
    }
  }

  private requestCuedSeek(
    player: YTPlayerInstance,
    track: CatalogTrack,
    videoId: string,
    seconds: number,
  ): Promise<void> {
    const current = this.cuedSeekOperation;
    if (current?.player === player && current.track === track) {
      current.desiredSeconds = seconds;
      return current.promise;
    }

    const operation: YTCuedSeekOperation = {
      player,
      track,
      desiredSeconds: seconds,
      promise: Promise.resolve(),
    };
    operation.promise = (async () => {
      try {
        let appliedSeconds = Number.NaN;
        do {
          appliedSeconds = operation.desiredSeconds;
          await this.cueVideoAtPosition(player, track, videoId, appliedSeconds);
        } while (
          this.cuedSeekOperation === operation &&
          operation.desiredSeconds !== appliedSeconds
        );
      } catch (error) {
        if (!(error instanceof YouTubeOperationCancelledError)) throw error;
      } finally {
        if (this.cuedSeekOperation === operation) this.cuedSeekOperation = null;
      }
    })();
    this.cuedSeekOperation = operation;
    return operation.promise;
  }

  private confirmStopIfObserved(waiter: YTStopWaiter, eventState: number): void {
    const actualState = waiter.player.getPlayerState();
    const playerStates = window.YT?.PlayerState;
    const isPlaying = actualState === playerStates?.PLAYING ||
      actualState === playerStates?.BUFFERING;
    const actualVideoId = this.getPlayerVideoId(waiter.player);

    if (
      eventState !== actualState ||
      isPlaying ||
      (actualVideoId !== null && actualVideoId !== waiter.videoId)
    ) {
      return;
    }

    this.finishStopWaiter(waiter);
  }

  private finishStopWaiter(waiter: YTStopWaiter): void {
    if (this.stopWaiter !== waiter) return;
    window.clearTimeout(waiter.timeoutId);
    this.stopWaiter = null;
    waiter.resolve();
  }

  public async loadTrack(
    track: CatalogTrack,
    autoplay: boolean,
    startSeconds = 0,
  ): Promise<boolean> {
    if (this.disposed) {
      this.callbacks.onUnavailable?.(
        'O adapter do player do YouTube já foi descartado.',
        track,
      );
      return false;
    }

    if (this.pendingStop) {
      await this.pendingStop;
    }

    if (this.disposed) {
      this.callbacks.onUnavailable?.(
        'O adapter do player do YouTube já foi descartado.',
        track,
      );
      return false;
    }

    if (this.quarantineError) {
      this.callbacks.onUnavailable?.(this.quarantineError, track);
      return false;
    }

    const videoId = extractYouTubeVideoId(track);
    if (!videoId) {
      this.callbacks.onUnavailable?.(
        'Não foi possível identificar um vídeo válido para reprodução incorporada.',
        track,
      );
      return false;
    }

    this.activeTrack = track;
    this.endedEmittedForTrack = false;
    if (this.videoCueWaiter?.track !== track) {
      this.cancelVideoCueWaiter('A preparação do vídeo foi substituída por outra faixa.');
    }

    try {
      const player = await this.ensurePlayer(videoId);
      if (this.activeTrack !== track) {
        return false;
      }

      if (autoplay) {
        const started = this.waitForPlaybackStart(player, track);
        try {
          player.loadVideoById({ videoId, startSeconds: 0 });
        } catch (error) {
          const waiter = this.playWaiter;
          if (waiter?.player === player && waiter.track === track) {
            this.finishPlayWaiter(
              waiter,
              error instanceof Error ? error : new Error('Falha ao iniciar o vídeo do YouTube.'),
            );
          }
        }
        await started;
      } else {
      // CUED confirms preparation; getCurrentTime is not treated as a seek acknowledgement.
        await this.cueVideoAtPosition(player, track, videoId, startSeconds);
      }

      this.applyVolumeInternal(player);
      return true;
    } catch (err) {
      if (this.activeTrack !== track || this.disposed) return false;
      if (err instanceof YouTubeOperationCancelledError) return false;
      if (
        err instanceof YouTubeAutoplayBlockedError ||
        (err instanceof Error && err.message.includes('Tempo esgotado aguardando o início da reprodução'))
      ) {
        throw err;
      }
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Falha ao carregar o player incorporado do YouTube.';
      this.callbacks.onUnavailable?.(msg, track);
      return false;
    }
  }

  public async play(): Promise<boolean> {
    if (this.disposed || this.quarantineError || !this.activeTrack) {
      return false;
    }
    if (!this.player || !this.isReady) {
      return this.loadTrack(this.activeTrack, true);
    }
    const player = this.player;
    const track = this.activeTrack;
    if (player.getPlayerState() === window.YT?.PlayerState.PLAYING) return true;
    if (this.playWaiter?.player === player && this.playWaiter.track === track) {
      await this.playWaiter.promise;
      return this.player === player && this.activeTrack === track;
    }
    const started = this.waitForPlaybackStart(player, track);
    this.applyVolumeInternal(this.player);
    try {
      player.playVideo();
    } catch (error) {
      const waiter = this.playWaiter;
      if (waiter?.player === player && waiter.track === track) {
        this.finishPlayWaiter(waiter, error instanceof Error ? error : new Error('Falha ao iniciar o YouTube.'));
      }
    }
    await started;
    if (this.player !== player || this.activeTrack !== track) return false;
    return true;
  }

  public async pause(): Promise<void> {
    this.stopProgressLoop();
    if (!this.player || !this.isReady) return;
    this.player.pauseVideo();
  }

  public async seek(seconds: number, expectedTrack?: CatalogTrack): Promise<void> {
    if (!this.player || !this.isReady || !Number.isFinite(seconds) || seconds < 0) {
      throw new Error('O player do YouTube não está pronto para restaurar a posição.');
    }
    const player = this.player;
    const track = expectedTrack ?? this.activeTrack;
    if (!track || this.activeTrack !== track) {
      throw new Error('A faixa mudou antes da restauração da posição.');
    }
    const expectedVideoId = extractYouTubeVideoId(track);
    if (!expectedVideoId || this.getPlayerVideoId(player) !== expectedVideoId) {
      throw new Error('O vídeo ativo não corresponde à faixa solicitada para a busca.');
    }

    const playerState = player.getPlayerState();
    if (playerState === window.YT?.PlayerState.CUED) {
      try {
        await this.requestCuedSeek(player, track, expectedVideoId, seconds);
      } catch (error) {
        if (error instanceof YouTubeOperationCancelledError) return;
        throw error;
      }
      return;
    }

    player.seekTo(seconds, true);
    await new Promise<void>((resolve, reject) => {
      const startedAt = Date.now();
      let pollTimer: number | null = null;
      const finish = (error?: Error) => {
        if (pollTimer !== null) window.clearInterval(pollTimer);
        window.clearTimeout(timeoutId);
        if (error) reject(error);
        else resolve();
      };
      const checkPosition = () => {
        if (this.player !== player || this.activeTrack !== track) {
          finish(new Error('A restauração da posição foi cancelada porque a faixa mudou.'));
          return;
        }
        let currentTime: number;
        try {
          currentTime = Number(player.getCurrentTime());
        } catch {
          currentTime = Number.NaN;
        }
        if (
          Number.isFinite(currentTime) &&
          Math.abs(currentTime - seconds) <= SEEK_CONFIRMATION_TOLERANCE_SECONDS
        ) {
          finish();
          return;
        }
        if (Date.now() - startedAt >= SEEK_CONFIRMATION_TIMEOUT_MS) {
          finish(new Error('Tempo esgotado aguardando a posição restaurada do YouTube.'));
        }
      };
      const timeoutId = window.setTimeout(() => {
        finish(new Error('Tempo esgotado aguardando a posição restaurada do YouTube.'));
      }, SEEK_CONFIRMATION_TIMEOUT_MS);
      pollTimer = window.setInterval(checkPosition, SEEK_POLL_INTERVAL_MS);
      checkPosition();
    });
  }

  public stop(): Promise<void> {
    if (this.pendingStop) return this.pendingStop;

    this.stopProgressLoop();
    this.cancelVideoCueWaiter('A preparação do vídeo foi cancelada pela parada do player.');
    if (this.playWaiter) {
      this.finishPlayWaiter(this.playWaiter, new YouTubeOperationCancelledError('A retomada foi cancelada pela parada do player.'));
    }
    const stoppingTrack = this.activeTrack;
    this.activeTrack = null;
    this.endedEmittedForTrack = false;
    if (!stoppingTrack) return Promise.resolve();

    const operation = this.stopAndConfirm(stoppingTrack);
    const trackedOperation = operation.finally(() => {
      if (this.pendingStop === trackedOperation) this.pendingStop = null;
    });
    this.pendingStop = trackedOperation;
    return trackedOperation;
  }

  private async stopAndConfirm(track: CatalogTrack): Promise<void> {
    const player = this.player && this.isReady ? this.player : null;
    if (!player) return;

    const videoId = this.getPlayerVideoId(player) ?? extractYouTubeVideoId(track);
    if (!videoId) return;

    const playerStates = window.YT?.PlayerState;
    const stateBeforeStop = player.getPlayerState();
    const wasActive = stateBeforeStop === playerStates?.PLAYING ||
      stateBeforeStop === playerStates?.BUFFERING;
    if (!wasActive) return;

    await new Promise<void>((resolve, reject) => {
      const waiter: YTStopWaiter = {
        player,
        videoId,
        resolve,
        reject,
        timeoutId: window.setTimeout(() => {
          if (this.stopWaiter !== waiter) return;
          this.stopWaiter = null;
          const destroyError = this.invalidatePlayerAfterStopTimeout(player);
          reject(
            destroyError
              ? new Error(
                  'Tempo esgotado ao confirmar a parada do YouTube. A instância foi invalidada, mas não pôde ser destruída; novas faixas foram bloqueadas.',
                  { cause: destroyError },
                )
              : new Error('Tempo esgotado ao confirmar a parada do YouTube.'),
          );
        }, STOP_CONFIRMATION_TIMEOUT_MS),
      };
      this.stopWaiter = waiter;

      try {
        player.stopVideo();
        this.confirmStopIfObserved(waiter, player.getPlayerState());
      } catch (error) {
        window.clearTimeout(waiter.timeoutId);
        this.stopWaiter = null;
        const stopError = error instanceof Error ? error : new Error('Falha ao parar o player do YouTube.');
        const destroyError = this.invalidatePlayerAfterStopTimeout(player);
        reject(
          destroyError
            ? new Error(
                `Falha ao parar o player do YouTube (${stopError.message}); a instância foi invalidada, mas não pôde ser destruída e novas faixas foram bloqueadas.`,
                { cause: destroyError },
              )
            : new Error(`Falha ao parar o player do YouTube (${stopError.message}); a instância foi invalidada.`),
        );
      }
    });
  }

  private invalidatePlayerAfterStopTimeout(player: YTPlayerInstance): Error | null {
    if (this.player === player) {
      this.playerGeneration += 1;
      this.player = null;
      this.playerElementId = null;
      this.readyPromise = null;
      this.isReady = false;
    }
    this.activeTrack = null;
    this.endedEmittedForTrack = false;

    try {
      if (!player.destroy) {
        throw new Error('A API do player não disponibiliza destroy().');
      }
      player.destroy();
      this.quarantineError = null;
      this.quarantinedPlayer = null;
      return null;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'erro desconhecido';
      this.quarantinedPlayer = player;
      this.quarantineError = `O player anterior não pôde ser destruído (${detail}); a reprodução via YouTube foi bloqueada por segurança.`;
      return error instanceof Error ? error : new Error(detail);
    }
  }

  public setVolume(volume0To100: number, muted: boolean): void {
    this.volume0To100 = Math.min(100, Math.max(0, volume0To100));
    this.muted = muted;
    if (this.player && this.isReady) {
      this.applyVolumeInternal(this.player);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.playerGeneration += 1;
    this.stopProgressLoop();
    this.cancelVideoCueWaiter('O adapter foi descartado durante a preparação do vídeo.');
    if (this.playWaiter) {
      this.finishPlayWaiter(this.playWaiter, new YouTubeOperationCancelledError('A retomada foi cancelada pelo descarte do adapter.'));
    }
    this.activeTrack = null;
    // A rejeição continua disponível a quem aguarda stop(), mas não fica sem handler
    // caso o descarte aconteça enquanto nenhum chamador observa a operação.
    void this.pendingStop?.catch(() => undefined);
    if (this.stopWaiter) {
      window.clearTimeout(this.stopWaiter.timeoutId);
      this.stopWaiter.reject(new Error('Player do YouTube descartado durante a parada.'));
      this.stopWaiter = null;
    }
    const playerToDispose = this.player ?? this.quarantinedPlayer;
    let destroySucceeded = !playerToDispose;
    if (playerToDispose) {
      try {
        playerToDispose.stopVideo();
      } catch {
        // A falha ao parar não deve impedir a tentativa de destruição.
      }
      try {
        if (!playerToDispose.destroy) {
          throw new Error('A API do player não disponibiliza destroy().');
        }
        playerToDispose.destroy();
        destroySucceeded = true;
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'erro desconhecido';
        this.quarantineError ??= `O player do YouTube não pôde ser destruído durante o descarte (${detail}); ele permanece invalidado.`;
      }
    }
    this.player = null;
    this.playerElementId = null;
    this.readyPromise = null;
    this.isReady = false;
    if (destroySucceeded) {
      this.quarantinedPlayer = null;
      this.quarantineError = null;
    } else if (playerToDispose) {
      this.quarantinedPlayer = playerToDispose;
    }
  }
}
