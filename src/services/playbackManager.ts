import {
  getTrackKey,
  type CatalogTrack,
  type PlaybackModality,
  type PlaybackResolutionResponse,
  type TrackAvailabilityResponse,
} from './listenApi';
import { getPlaybackAudioObjectUrl } from './mediaStorage';
import { extractYouTubeVideoId } from './youtubeEmbedAdapter';

export type { PlaybackModality };

export type PlaybackLifecycleState =
  | 'idle'
  | 'resolving'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'unavailable'
  | 'error';

export class PlaybackEndEventGuard {
  private lastRequestId: number | null = null;

  claim(requestId: number): boolean {
    if (this.lastRequestId === requestId) return false;
    this.lastRequestId = requestId;
    return true;
  }

  reset(): void {
    this.lastRequestId = null;
  }
}

export interface PlaybackSnapshot {
  state: PlaybackLifecycleState;
  modality: PlaybackModality;
  track: CatalogTrack | null;
  currentTime: number;
  duration: number;
  volume0To100: number;
  muted: boolean;
  errorMessage: string | null;
  sourceUrl: string | null;
  fromLocalDisk: boolean;
}

export interface YouTubeEmbedAdapter {
  loadTrack: (track: CatalogTrack, autoplay: boolean) => Promise<boolean> | boolean;
  play: () => Promise<void> | void;
  pause: () => Promise<void> | void;
  seek: (seconds: number) => Promise<void> | void;
  stop: () => Promise<void> | void;
  setVolume: (volume0To100: number, muted: boolean) => void;
}

export interface PlaybackManagerOptions {
  resolveRemotePlayback?: (
    track: CatalogTrack,
    signal: AbortSignal,
  ) => Promise<PlaybackResolutionResponse | null>;
  checkRemoteAvailability?: (
    track: CatalogTrack,
    signal: AbortSignal,
  ) => Promise<TrackAvailabilityResponse | null>;
  onLoadedMetadata?: (duration: number, track: CatalogTrack) => void;
  onTimeUpdate?: (currentTime: number, duration: number, track: CatalogTrack) => void;
  onPlay?: (track: CatalogTrack, modality: PlaybackModality, fromLocalDisk: boolean) => void;
  onPause?: (currentTime: number, track: CatalogTrack | null) => void;
  onEnded?: (track: CatalogTrack) => void;
  onError?: (message: string, track: CatalogTrack | null) => void;
  onUnavailable?: (message: string, track: CatalogTrack | null) => void;
  onDefinitiveFailure?: (message: string, track: CatalogTrack) => void;
}

function describeHtmlAudioError(err: MediaError | null | undefined): string {
  if (!err) {
    return 'Não foi possível reproduzir o áudio desta faixa.';
  }
  switch (err.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'A reprodução foi interrompida.';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'Erro de rede ao carregar o áudio da faixa.';
    case MediaError.MEDIA_ERR_DECODE:
      return 'O áudio da faixa não pôde ser decodificado.';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'O stream de áudio desta faixa não é suportado ou foi bloqueado no servidor.';
    default:
      return 'Falha ao reproduzir o áudio desta faixa.';
  }
}

export class PlaybackManager {
  private readonly audio: HTMLAudioElement;
  private readonly options: PlaybackManagerOptions;
  private readonly listeners = new Set<(snapshot: PlaybackSnapshot) => void>();

  private state: PlaybackLifecycleState = 'idle';
  private modality: PlaybackModality = 'UNAVAILABLE';
  private currentTrack: CatalogTrack | null = null;
  private currentTime = 0;
  private duration = 0;
  private volume0To100 = 80;
  private muted = false;
  private errorMessage: string | null = null;
  private currentSourceUrl: string | null = null;
  private activeObjectUrl: string | null = null;
  private fromLocalDisk = false;

  private requestSeq = 0;
  private activeController: AbortController | null = null;
  private embedAdapter: YouTubeEmbedAdapter | null = null;
  private retriedExpiredStream = false;

  public constructor(options: PlaybackManagerOptions = {}) {
    this.options = options;
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.audio.volume = this.volume0To100 / 100;
    this.audio.muted = this.muted;
    this.attachAudioListeners();
  }

  public setYouTubeEmbedAdapter(adapter: YouTubeEmbedAdapter | null): void {
    this.embedAdapter = adapter;
    if (adapter) {
      adapter.setVolume(this.volume0To100, this.muted);
    }
  }

  public getAudioElement(): HTMLAudioElement {
    return this.audio;
  }

  public getSnapshot(): PlaybackSnapshot {
    return {
      state: this.state,
      modality: this.modality,
      track: this.currentTrack,
      currentTime: this.currentTime,
      duration: this.duration,
      volume0To100: this.volume0To100,
      muted: this.muted,
      errorMessage: this.errorMessage,
      sourceUrl: this.currentSourceUrl,
      fromLocalDisk: this.fromLocalDisk,
    };
  }

  public subscribe(listener: (snapshot: PlaybackSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private beginOperation(): { requestId: number; signal: AbortSignal } {
    this.requestSeq += 1;
    const requestId = this.requestSeq;

    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }

    const controller = new AbortController();
    this.activeController = controller;
    return { requestId, signal: controller.signal };
  }

  private isStale(requestId: number, signal?: AbortSignal): boolean {
    return requestId !== this.requestSeq || Boolean(signal?.aborted);
  }

  private releaseActiveBlobUrl(keepUrl?: string | null): void {
    if (this.activeObjectUrl && this.activeObjectUrl !== keepUrl) {
      const toRevoke = this.activeObjectUrl;
      this.activeObjectUrl = null;
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(toRevoke);
        } catch {
          // Ignora falha ao revogar blob URL
        }
      }, 250);
    }
  }

  private resetHtmlAudio(clearSrc = true): void {
    try {
      this.audio.pause();
    } catch {
      // Ignora erro ao pausar
    }
    if (clearSrc) {
      this.audio.removeAttribute('src');
      try {
        this.audio.load();
      } catch {
        // Ignora erro ao limpar src
      }
    }
    this.releaseActiveBlobUrl();
    this.currentSourceUrl = null;
    this.fromLocalDisk = false;
  }

  private async stopEmbedAdapter(propagateError = false): Promise<void> {
    if (!this.embedAdapter) return;
    try {
      await this.embedAdapter.stop();
    } catch (error) {
      if (propagateError) throw error;
    }
  }

  private attachAudioListeners(): void {
    this.audio.addEventListener('loadedmetadata', () => {
      if (
        this.modality === 'YOUTUBE EMBED' ||
        !this.currentTrack ||
        this.state === 'resolving'
      ) return;
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        this.duration = this.audio.duration;
        this.options.onLoadedMetadata?.(this.duration, this.currentTrack);
        this.emit();
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      if (
        this.modality === 'YOUTUBE EMBED' ||
        !this.currentTrack ||
        this.state === 'resolving'
      ) return;
      this.currentTime = this.audio.currentTime || 0;
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        this.duration = this.audio.duration;
      }
      this.options.onTimeUpdate?.(this.currentTime, this.duration, this.currentTrack);
      this.emit();
    });

    this.audio.addEventListener('play', () => {
      if (this.modality === 'YOUTUBE EMBED' || !this.currentTrack || this.audio.paused) return;
      this.errorMessage = null;
      this.state = 'playing';
      this.options.onPlay?.(this.currentTrack, this.modality, this.fromLocalDisk);
      this.emit();
    });

    this.audio.addEventListener('pause', () => {
      if (this.modality === 'YOUTUBE EMBED' || !this.currentTrack) return;
      if (!this.audio.paused) return;
      if (this.audio.ended) return;
      if (
        this.state !== 'unavailable' &&
        this.state !== 'error' &&
        this.state !== 'resolving' &&
        this.state !== 'loading' &&
        this.state !== 'idle'
      ) {
        this.state = 'paused';
        this.options.onPause?.(this.audio.currentTime || this.currentTime, this.currentTrack);
        this.emit();
      }
    });

    this.audio.addEventListener('ended', () => {
      if (
        this.modality === 'YOUTUBE EMBED' ||
        !this.audio.ended ||
        this.state === 'resolving' ||
        this.state === 'loading'
      ) return;
      const endedTrack = this.currentTrack;
      this.currentTime = 0;
      this.state = 'paused';
      this.emit();
      if (endedTrack) {
        this.options.onEnded?.(endedTrack);
      }
    });

    this.audio.addEventListener('error', () => {
      if (this.modality === 'YOUTUBE EMBED') return;
      const code = this.audio.error?.code;
      if (code === MediaError.MEDIA_ERR_ABORTED) {
        return;
      }
      if (!this.audio.error) return;
      const track = this.currentTrack;
      if (!track) return;

      if (
        this.modality === 'LICENSED STREAM' &&
        !this.retriedExpiredStream &&
        this.options.resolveRemotePlayback
      ) {
        this.retriedExpiredStream = true;
        void this.playTrack(track, { forceRemoteRetry: true });
        return;
      }

      const msg = describeHtmlAudioError(this.audio.error);
      this.state = 'error';
      this.errorMessage = msg;
      this.options.onError?.(msg, track);
      this.emit();
    });
  }

  public notifyEmbedLoadedMetadata(duration: number, track: CatalogTrack): void {
    if (
      this.modality !== 'YOUTUBE EMBED' ||
      !this.currentTrack ||
      getTrackKey(this.currentTrack) !== getTrackKey(track)
    ) {
      return;
    }
    if (Number.isFinite(duration) && duration > 0) {
      this.duration = duration;
      this.options.onLoadedMetadata?.(duration, track);
      this.emit();
    }
  }

  public notifyEmbedTimeUpdate(
    currentTime: number,
    duration: number,
    track: CatalogTrack,
  ): void {
    if (
      this.modality !== 'YOUTUBE EMBED' ||
      !this.currentTrack ||
      getTrackKey(this.currentTrack) !== getTrackKey(track)
    ) {
      return;
    }
    this.currentTime = Math.max(0, currentTime);
    if (Number.isFinite(duration) && duration > 0) {
      this.duration = duration;
    }
    this.options.onTimeUpdate?.(this.currentTime, this.duration, track);
    this.emit();
  }

  public notifyEmbedPlay(track: CatalogTrack): void {
    if (
      this.modality !== 'YOUTUBE EMBED' ||
      !this.currentTrack ||
      getTrackKey(this.currentTrack) !== getTrackKey(track)
    ) {
      return;
    }
    this.errorMessage = null;
    this.state = 'playing';
    this.options.onPlay?.(track, 'YOUTUBE EMBED', false);
    this.emit();
  }

  public notifyEmbedPause(currentTime: number, track: CatalogTrack | null): void {
    if (
      this.modality !== 'YOUTUBE EMBED' ||
      !this.currentTrack ||
      (track && getTrackKey(this.currentTrack) !== getTrackKey(track))
    ) return;
    this.currentTime = Math.max(0, currentTime);
    if (this.state !== 'unavailable' && this.state !== 'error' && this.state !== 'idle') {
      this.state = 'paused';
      this.options.onPause?.(this.currentTime, track ?? this.currentTrack);
      this.emit();
    }
  }

  public notifyEmbedEnded(track: CatalogTrack): void {
    if (
      this.modality !== 'YOUTUBE EMBED' ||
      !this.currentTrack ||
      getTrackKey(this.currentTrack) !== getTrackKey(track)
    ) return;
    this.currentTime = 0;
    this.state = 'paused';
    this.emit();
    this.options.onEnded?.(track);
  }

  public notifyEmbedFailure(
    message: string,
    track: CatalogTrack | null,
    kind: 'error' | 'unavailable' | 'definitive',
  ): void {
    if (this.modality !== 'YOUTUBE EMBED' || !track || !this.currentTrack) return;
    if (getTrackKey(this.currentTrack) !== getTrackKey(track)) return;
    const targetTrack = track;
    this.currentTrack = targetTrack;
    this.modality = 'UNAVAILABLE';
    this.state = kind === 'definitive' ? 'unavailable' : kind;
    this.errorMessage = message;
    if (kind === 'definitive') {
      this.options.onUnavailable?.(message, targetTrack);
      this.options.onDefinitiveFailure?.(message, targetTrack);
    } else if (kind === 'unavailable') {
      this.options.onUnavailable?.(message, targetTrack);
    } else {
      this.options.onError?.(message, targetTrack);
    }
    this.emit();
  }

  private async tryLoadYouTubeEmbed(
    track: CatalogTrack,
    requestId: number,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!this.embedAdapter) return false;
    const videoId = extractYouTubeVideoId(track);
    if (!videoId) return false;

    this.resetHtmlAudio(true);
    this.modality = 'YOUTUBE EMBED';
    this.currentSourceUrl = `https://www.youtube-nocookie.com/embed/${videoId}`;
    this.fromLocalDisk = false;
    this.errorMessage = null;
    this.state = 'loading';
    this.emit();

    const loaded = await this.embedAdapter.loadTrack(track, true);
    if (this.isStale(requestId, signal)) return false;

    if (!loaded) {
      return false;
    }

    return true;
  }

  public async playTrack(
    track: CatalogTrack,
    opts: { forceRemoteRetry?: boolean; initialPositionSeconds?: number } = {},
  ): Promise<void> {
    const { requestId, signal } = this.beginOperation();
    const isSameTrack =
      this.currentTrack !== null &&
      getTrackKey(this.currentTrack) === getTrackKey(track);

    if (!opts.forceRemoteRetry) {
      this.retriedExpiredStream = false;
    }

    // Invalidate the previous audio before publishing the new track as resolving.
    // The pause listener ignores this transition because the manager is already
    // resolving, so it cannot report the old track as the current paused track.
    this.state = 'resolving';
    try {
      this.audio.pause();
    } catch {
      // Ignore failures while stopping the previous audio source.
    }
    this.errorMessage = null;
    this.emit();

    try {
      await this.stopEmbedAdapter(true);
    } catch (err) {
      if (this.isStale(requestId, signal)) return;
      const message = err instanceof Error && err.message
        ? `Não foi possível confirmar a parada da faixa anterior: ${err.message}`
        : 'Não foi possível confirmar a parada da faixa anterior.';
      this.markTrackError(track, message, requestId, signal);
      return;
    }
    if (this.isStale(requestId, signal)) return;

    if (!isSameTrack) {
      this.currentTime = opts.initialPositionSeconds ?? 0;
      this.duration = track.durationSeconds > 0 ? track.durationSeconds : 0;
    } else if (typeof opts.initialPositionSeconds === 'number') {
      this.currentTime = opts.initialPositionSeconds;
    }

    this.currentTrack = track;
    this.errorMessage = null;
    this.emit();

    // 1. Precedência absoluta: reprodução LOCAL (arquivo local importado ou baixado offline)
    try {
      const localMatch = await getPlaybackAudioObjectUrl(track);
      if (this.isStale(requestId, signal)) {
        if (localMatch?.url.startsWith('blob:')) {
          URL.revokeObjectURL(localMatch.url);
        }
        return;
      }

      if (localMatch && localMatch.url) {
        await this.loadHtmlAudioSource(
          track,
          localMatch.url,
          'LOCAL',
          localMatch.fromLocalDisk,
          localMatch.url.startsWith('blob:'),
          opts.initialPositionSeconds,
          requestId,
          signal,
        );
        return;
      }
    } catch {
      if (this.isStale(requestId, signal)) return;
    }

    // 2. Resolução remota (quando configurada na Etapa 3/4)
    if (this.options.resolveRemotePlayback) {
      try {
        const resolution = await this.options.resolveRemotePlayback(track, signal);
        if (this.isStale(requestId, signal)) return;

        if (resolution?.modality === 'LICENSED STREAM' && resolution.streamUrl) {
          await this.loadHtmlAudioSource(
            track,
            resolution.streamUrl,
            'LICENSED STREAM',
            false,
            false,
            opts.initialPositionSeconds,
            requestId,
            signal,
          );
          return;
        }

        if (resolution?.modality === 'YOUTUBE EMBED') {
          const ok = await this.tryLoadYouTubeEmbed(track, requestId, signal);
          if (this.isStale(requestId, signal)) return;
          if (ok) return;
        }

        const reason =
          resolution?.reason ||
          'Esta faixa não está disponível para reprodução no momento.';
        this.markTrackUnavailable(track, reason, requestId, signal);
        return;
      } catch (err) {
        if (this.isStale(requestId, signal)) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível resolver a reprodução desta faixa.';
        this.markTrackError(track, message, requestId, signal);
        return;
      }
    }

    // 3. Fallback de stream explícito ou YOUTUBE EMBED direto para faixas remotas
    if (!track.isLocal && track.streamUrl && track.streamUrl.trim().length > 0) {
      await this.loadHtmlAudioSource(
        track,
        track.streamUrl.trim(),
        'LICENSED STREAM',
        false,
        false,
        opts.initialPositionSeconds,
        requestId,
        signal,
      );
      return;
    }

    if (!track.isLocal && this.embedAdapter && extractYouTubeVideoId(track)) {
      const ok = await this.tryLoadYouTubeEmbed(track, requestId, signal);
      if (this.isStale(requestId, signal)) return;
      if (ok) return;
    }

    // 4. Sem fonte reproduzível: mantém currentTrack selecionado em UNAVAILABLE
    this.markTrackUnavailable(
      track,
      'Faixa indisponível para reprodução sem fonte local ou stream autorizado.',
      requestId,
      signal,
    );
  }

  public async prepareSessionTrack(
    track: CatalogTrack,
    positionSeconds = 0,
  ): Promise<void> {
    const { requestId, signal } = this.beginOperation();
    this.currentTrack = track;
    this.currentTime = Math.max(0, positionSeconds);
    this.duration = track.durationSeconds > 0 ? track.durationSeconds : 0;
    this.errorMessage = null;
    this.state = 'paused';

    try {
      const localMatch = await getPlaybackAudioObjectUrl(track);
      if (this.isStale(requestId, signal)) {
        if (localMatch?.url.startsWith('blob:')) {
          URL.revokeObjectURL(localMatch.url);
        }
        return;
      }

      if (localMatch?.url) {
        this.releaseActiveBlobUrl(localMatch.url.startsWith('blob:') ? localMatch.url : null);
        if (localMatch.url.startsWith('blob:')) {
          this.activeObjectUrl = localMatch.url;
        }
        this.modality = 'LOCAL';
        this.fromLocalDisk = localMatch.fromLocalDisk;
        this.currentSourceUrl = localMatch.url;
        this.audio.src = localMatch.url;
        this.audio.load();
        if (positionSeconds > 0) {
          this.audio.currentTime = positionSeconds;
        }
        this.emit();
        return;
      }
    } catch {
      if (this.isStale(requestId, signal)) return;
    }

    if (track.streamUrl && track.streamUrl.trim().length > 0) {
      this.modality = 'LICENSED STREAM';
      this.fromLocalDisk = false;
      this.currentSourceUrl = track.streamUrl.trim();
      this.audio.src = track.streamUrl.trim();
      this.audio.load();
      if (positionSeconds > 0) {
        this.audio.currentTime = positionSeconds;
      }
    } else if (!track.isLocal && this.embedAdapter && extractYouTubeVideoId(track)) {
      this.modality = 'YOUTUBE EMBED';
      this.fromLocalDisk = false;
      const videoId = extractYouTubeVideoId(track);
      this.currentSourceUrl = videoId
        ? `https://www.youtube-nocookie.com/embed/${videoId}`
        : null;
      void this.embedAdapter.loadTrack(track, false);
    } else {
      this.modality = 'UNAVAILABLE';
      this.fromLocalDisk = false;
      this.currentSourceUrl = null;
    }

    this.emit();
  }

  private async loadHtmlAudioSource(
    track: CatalogTrack,
    url: string,
    modality: PlaybackModality,
    fromLocalDisk: boolean,
    isBlobUrl: boolean,
    initialPositionSeconds: number | undefined,
    requestId: number,
    signal: AbortSignal,
  ): Promise<void> {
    if (this.isStale(requestId, signal)) {
      if (isBlobUrl) URL.revokeObjectURL(url);
      return;
    }

    this.releaseActiveBlobUrl(isBlobUrl ? url : null);
    if (isBlobUrl) {
      this.activeObjectUrl = url;
    }

    this.modality = modality;
    this.currentSourceUrl = url;
    this.fromLocalDisk = fromLocalDisk;
    this.errorMessage = null;
    this.state = 'loading';
    this.emit();

    this.audio.pause();
    this.audio.src = url;
    this.audio.load();

    if (typeof initialPositionSeconds === 'number' && initialPositionSeconds > 0) {
      try {
        this.audio.currentTime = initialPositionSeconds;
      } catch {
        // Ignora erro antes de metadata
      }
    }

    try {
      await this.audio.play();
      if (this.isStale(requestId, signal)) return;
      this.state = 'playing';
      this.emit();
    } catch (err) {
      if (this.isStale(requestId, signal)) return;

      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }

      if (
        modality === 'LICENSED STREAM' &&
        !this.retriedExpiredStream &&
        this.options.resolveRemotePlayback
      ) {
        this.retriedExpiredStream = true;
        await this.playTrack(track, {
          forceRemoteRetry: true,
          initialPositionSeconds,
        });
        return;
      }

      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Reprodução bloqueada pelo navegador/WebView. Clique em play para continuar.'
          : describeHtmlAudioError(this.audio.error);

      this.state = 'error';
      this.errorMessage = msg;
      this.options.onError?.(msg, track);
      this.emit();
    }
  }

  private markTrackUnavailable(
    track: CatalogTrack,
    message: string,
    requestId: number,
    signal: AbortSignal,
  ): void {
    if (this.isStale(requestId, signal)) return;
    this.resetHtmlAudio(true);
    this.currentTrack = track;
    this.modality = 'UNAVAILABLE';
    this.state = 'unavailable';
    this.errorMessage = message;
    this.options.onUnavailable?.(message, track);
    this.emit();
  }

  private markTrackError(
    track: CatalogTrack,
    message: string,
    requestId: number,
    signal: AbortSignal,
  ): void {
    if (this.isStale(requestId, signal)) return;
    this.resetHtmlAudio(true);
    this.currentTrack = track;
    this.modality = 'UNAVAILABLE';
    this.state = 'error';
    this.errorMessage = message;
    this.options.onError?.(message, track);
    this.emit();
  }

  public async togglePlayPause(): Promise<void> {
    if (!this.currentTrack) return;

    if (this.modality === 'YOUTUBE EMBED' && this.embedAdapter) {
      if (this.state === 'playing') {
        await this.embedAdapter.pause();
        this.state = 'paused';
        this.options.onPause?.(this.currentTime, this.currentTrack);
        this.emit();
      } else {
        this.state = 'loading';
        this.emit();
        await this.embedAdapter.play();
      }
      return;
    }

    if (this.audio.paused || this.audio.error || this.state === 'unavailable') {
      if (this.audio.error && this.currentTrack.streamUrl) {
        this.audio.src = this.currentTrack.streamUrl;
        this.audio.load();
      }
      try {
        this.errorMessage = null;
        this.state = 'loading';
        this.emit();
        await this.audio.play();
        this.state = 'playing';
        this.emit();
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Falha ao reproduzir áudio';
        this.state = 'error';
        this.errorMessage = msg;
        this.options.onError?.(msg, this.currentTrack);
        this.emit();
      }
    } else {
      this.audio.pause();
    }
  }

  public async seek(seconds: number): Promise<void> {
    if (!Number.isFinite(seconds) || seconds < 0) return;

    if (this.modality === 'YOUTUBE EMBED' && this.embedAdapter) {
      await this.embedAdapter.seek(seconds);
      this.currentTime = seconds;
      this.emit();
      return;
    }

    try {
      this.audio.currentTime = seconds;
    } catch {
      // Ignora erro antes de metadata
    }
    this.currentTime = seconds;
    this.emit();
  }

  public setVolumeAndMute(nextVolume0To100: number, nextMuted: boolean): void {
    const clamped = Math.min(100, Math.max(0, nextVolume0To100));
    this.volume0To100 = clamped;
    this.muted = nextMuted;
    this.audio.muted = nextMuted;
    this.audio.volume = clamped / 100;
    this.embedAdapter?.setVolume(clamped, nextMuted);
    this.emit();
  }

  public async checkAvailability(
    track: CatalogTrack,
  ): Promise<TrackAvailabilityResponse> {
    const localMatch = await getPlaybackAudioObjectUrl(track).catch(() => null);
    if (localMatch?.url.startsWith('blob:')) {
      URL.revokeObjectURL(localMatch.url);
    }
    if (localMatch?.url) {
      return {
        provider: track.provider,
        externalId: track.externalId,
        available: true,
        modality: 'LOCAL',
        fromLocalDisk: localMatch.fromLocalDisk,
      };
    }

    if (this.options.checkRemoteAvailability) {
      const controller = new AbortController();
      const remote = await this.options
        .checkRemoteAvailability(track, controller.signal)
        .catch(() => null);
      if (remote) return remote;
    }

    if (track.streamUrl && track.streamUrl.trim().length > 0) {
      return {
        provider: track.provider,
        externalId: track.externalId,
        available: true,
        modality: 'LICENSED STREAM',
      };
    }

    if (!track.isLocal && extractYouTubeVideoId(track)) {
      return {
        provider: track.provider,
        externalId: track.externalId,
        available: true,
        modality: 'YOUTUBE EMBED',
      };
    }

    return {
      provider: track.provider,
      externalId: track.externalId,
      available: false,
      modality: 'UNAVAILABLE',
      reason: 'Nenhuma fonte local ou remota disponível.',
    };
  }

  public async stop(): Promise<void> {
    this.beginOperation();
    this.resetHtmlAudio(true);
    await this.stopEmbedAdapter();
    this.currentTrack = null;
    this.currentTime = 0;
    this.duration = 0;
    this.modality = 'UNAVAILABLE';
    this.state = 'idle';
    this.errorMessage = null;
    this.emit();
  }

  public dispose(): void {
    void this.stop();
    this.listeners.clear();
  }
}
