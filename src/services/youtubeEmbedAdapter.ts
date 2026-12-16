import type { CatalogTrack } from './listenApi';
import type { YouTubeEmbedAdapter } from './playbackManager';

const YT_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const YT_IFRAME_SCRIPT_ID = 'listen-youtube-iframe-api';
const YT_HOST_CONTAINER_ID = 'listen-youtube-embed-host';
const STOP_CONFIRMATION_TIMEOUT_MS = 5000;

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

interface YTStopWaiter {
  player: YTPlayerInstance;
  videoId: string;
  resolve: () => void;
  reject: (error: Error) => void;
  timeoutId: number;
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
              if (!this.isCurrentPlayerEvent(event)) {
                if (!settled) {
                  window.clearTimeout(timeoutId);
                  settled = true;
                  this.readyPromise = null;
                  reject(new Error(message));
                }
                return;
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

    this.handleStateChange(event.data, playerStates);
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

  public async loadTrack(track: CatalogTrack, autoplay: boolean): Promise<boolean> {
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

    try {
      const player = await this.ensurePlayer(videoId);
      if (this.activeTrack !== track) {
        return false;
      }

      if (autoplay) {
        player.loadVideoById({ videoId, startSeconds: 0 });
      } else {
        player.cueVideoById({ videoId, startSeconds: 0 });
      }

      this.applyVolumeInternal(player);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Falha ao carregar o player incorporado do YouTube.';
      this.callbacks.onUnavailable?.(msg, track);
      return false;
    }
  }

  public async play(): Promise<void> {
    if (!this.player || !this.isReady) {
      if (this.activeTrack) {
        await this.loadTrack(this.activeTrack, true);
      }
      return;
    }
    this.applyVolumeInternal(this.player);
    this.player.playVideo();
  }

  public async pause(): Promise<void> {
    this.stopProgressLoop();
    if (!this.player || !this.isReady) return;
    this.player.pauseVideo();
  }

  public async seek(seconds: number): Promise<void> {
    if (!this.player || !this.isReady || !Number.isFinite(seconds) || seconds < 0) {
      return;
    }
    this.player.seekTo(seconds, true);
  }

  public stop(): Promise<void> {
    if (this.pendingStop) return this.pendingStop;

    this.stopProgressLoop();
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
        reject(error instanceof Error ? error : new Error('Falha ao parar o player do YouTube.'));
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
