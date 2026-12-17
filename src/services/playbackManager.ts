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
  loadTrack: (track: CatalogTrack, autoplay: boolean, startSeconds?: number) => Promise<boolean> | boolean;
  play: () => Promise<boolean | void> | boolean | void;
  pause: () => Promise<void> | void;
  seek: (seconds: number, expectedTrack?: CatalogTrack) => Promise<void> | void;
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
  private audioSourceRequestId: number | null = null;
  private activeObjectUrl: string | null = null;
  private fromLocalDisk = false;

  private requestSeq = 0;
  private activeController: AbortController | null = null;
  private embedAdapter: YouTubeEmbedAdapter | null = null;
  private renewalFailureReportedForRequest: number | null = null;
  private seekRequestSeq = 0;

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
    this.seekRequestSeq += 1;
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

  private isCurrentAudioSource(): boolean {
    return this.audioSourceRequestId !== null &&
      this.audioSourceRequestId === this.requestSeq &&
      this.currentTrack !== null;
  }

  private rejectLicensedStreamRetry(
    track: CatalogTrack,
    requestId: number,
    signal?: AbortSignal,
  ): boolean {
    if (
      this.isStale(requestId, signal) ||
      !this.currentTrack ||
      getTrackKey(this.currentTrack) !== getTrackKey(track) ||
      this.modality !== 'LICENSED STREAM'
    ) {
      return false;
    }

    this.currentTime = Math.max(this.currentTime, this.audio.currentTime || 0);
    const message = 'Esta fonte não possui um mecanismo autorizado para renovar a URL de áudio.';
    this.state = 'error';
    this.errorMessage = message;
    if (this.renewalFailureReportedForRequest !== requestId) {
      this.renewalFailureReportedForRequest = requestId;
      this.options.onError?.(message, track);
    }
    this.emit();
    return true;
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
    this.audioSourceRequestId = null;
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
        !this.isCurrentAudioSource() ||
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
        !this.isCurrentAudioSource() ||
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
      if (
        !this.isCurrentAudioSource() ||
        this.modality === 'YOUTUBE EMBED' ||
        !this.currentTrack ||
        this.audio.paused
      ) return;
      this.errorMessage = null;
      this.state = 'playing';
      this.options.onPlay?.(this.currentTrack, this.modality, this.fromLocalDisk);
      this.emit();
    });

    this.audio.addEventListener('pause', () => {
      if (!this.isCurrentAudioSource() || this.modality === 'YOUTUBE EMBED' || !this.currentTrack) return;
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
        !this.isCurrentAudioSource() ||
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
      if (!this.isCurrentAudioSource() || this.modality === 'YOUTUBE EMBED') return;
      if (this.state === 'resolving' || this.state === 'loading') return;
      const code = this.audio.error?.code;
      if (code === MediaError.MEDIA_ERR_ABORTED) {
        return;
      }
      if (!this.audio.error) return;
      const track = this.currentTrack;
      if (!track) return;

      const requestId = this.requestSeq;
      const signal = this.activeController?.signal;
      if (signal && this.rejectLicensedStreamRetry(track, requestId, signal)) return;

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
    this.modality = 'YOUTUBE EMBED';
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
    autoplay = true,
    initialPositionSeconds = 0,
  ): Promise<boolean> {
    if (!this.embedAdapter) return false;
    const videoId = extractYouTubeVideoId(track);
    if (!videoId) return false;

    this.resetHtmlAudio(true);
    this.modality = 'YOUTUBE EMBED';
    this.currentSourceUrl = `https://www.youtube-nocookie.com/embed/${videoId}`;
    this.fromLocalDisk = false;
    this.errorMessage = null;
    this.state = autoplay ? 'loading' : 'paused';
    this.emit();

    const loaded = await this.embedAdapter.loadTrack(
      track,
      autoplay,
      autoplay ? undefined : Math.max(0, initialPositionSeconds),
    );
    if (this.isStale(requestId, signal)) return false;

    if (!loaded) {
      // The embed adapter may have reported a playback-start failure through its
      // error callback. Keep that concrete error instead of replacing it with
      // the generic unavailable result from the resolver path.
      if (this.currentTrack === track && this.getSnapshot().state === 'error') return true;
      return false;
    }

    return true;
  }

  public async playTrack(
    track: CatalogTrack,
    opts: { initialPositionSeconds?: number } = {},
  ): Promise<void> {
    const { requestId, signal } = this.beginOperation();
    const isSameTrack =
      this.currentTrack !== null &&
      getTrackKey(this.currentTrack) === getTrackKey(track);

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

    this.markTrackUnavailable(
      track,
      'Não foi possível confirmar uma fonte autorizada para reproduzir esta faixa.',
      requestId,
      signal,
    );
  }

  public async prepareSessionTrack(
    track: CatalogTrack,
    positionSeconds = 0,
  ): Promise<void> {
    const { requestId, signal } = this.beginOperation();
    this.audioSourceRequestId = null;
    this.errorMessage = null;
    this.state = 'resolving';
    try {
      this.audio.pause();
    } catch {
      // Ignore failures while pausing the previous session source.
    }
    this.emit();

    try {
      await this.stopEmbedAdapter(true);
    } catch (err) {
      if (this.isStale(requestId, signal)) return;
      const message = err instanceof Error && err.message
        ? `Não foi possível confirmar a parada da faixa anterior: ${err.message}`
        : 'Não foi possível confirmar a parada da faixa anterior.';
      // A parada não foi confirmada: mantenha a faixa publicada anterior no snapshot.
      this.state = 'error';
      this.errorMessage = message;
      this.options.onError?.(message, track);
      this.emit();
      return;
    }
    if (this.isStale(requestId, signal)) return;

    this.currentTrack = track;
    this.currentTime = Math.max(0, positionSeconds);
    this.duration = track.durationSeconds > 0 ? track.durationSeconds : 0;
    this.errorMessage = null;
    this.state = 'resolving';
    this.emit();

    try {
      const localMatch = await getPlaybackAudioObjectUrl(track);
      if (this.isStale(requestId, signal)) {
        if (localMatch?.url.startsWith('blob:')) {
          URL.revokeObjectURL(localMatch.url);
        }
        return;
      }

      if (localMatch?.url) {
        this.audioSourceRequestId = requestId;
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
        this.state = 'paused';
        this.emit();
        return;
      }
    } catch {
      if (this.isStale(requestId, signal)) return;
    }

    if (track.isLocal) {
      this.markTrackUnavailable(
        track,
        'O arquivo local desta faixa não está disponível.',
        requestId,
        signal,
      );
      return;
    }

    if (!this.options.resolveRemotePlayback) {
      this.markTrackUnavailable(
        track,
        'Não foi possível confirmar uma fonte autorizada para restaurar esta faixa.',
        requestId,
        signal,
      );
      return;
    }

    let resolution: PlaybackResolutionResponse | null;
    try {
      resolution = await this.options.resolveRemotePlayback(track, signal);
    } catch (err) {
      if (this.isStale(requestId, signal)) return;
      const message = err instanceof Error && err.message
        ? err.message
        : 'Não foi possível resolver a fonte desta faixa para a sessão.';
      this.markTrackError(track, message, requestId, signal);
      return;
    }
    if (this.isStale(requestId, signal)) return;

    if (resolution?.available === false || resolution?.modality === 'UNAVAILABLE' || !resolution) {
      this.markTrackUnavailable(
        track,
        resolution?.reason || 'Esta faixa não está disponível para restauração da sessão.',
        requestId,
        signal,
      );
      return;
    }

    if (resolution.modality === 'LICENSED STREAM' && resolution.streamUrl) {
      await this.loadHtmlAudioSource(
        track,
        resolution.streamUrl,
        'LICENSED STREAM',
        false,
        false,
        positionSeconds,
        requestId,
        signal,
        false,
      );
      return;
    }

    if (resolution.modality === 'YOUTUBE EMBED') {
      let loaded: boolean;
      try {
        loaded = await this.tryLoadYouTubeEmbed(track, requestId, signal, false, positionSeconds);
      } catch (err) {
        if (this.isStale(requestId, signal)) return;
        const message = err instanceof Error && err.message
          ? err.message
          : 'Não foi possível restaurar a posição da faixa incorporada.';
        this.markTrackError(track, message, requestId, signal);
        return;
      }
      if (this.isStale(requestId, signal)) return;
      if (!loaded) {
        this.markTrackUnavailable(
          track,
          resolution.reason || 'Não foi possível preparar o YouTube Embed para esta faixa.',
          requestId,
          signal,
        );
      }
      return;
    }

    this.markTrackUnavailable(
      track,
      resolution.reason || 'Esta faixa não possui uma modalidade de reprodução válida.',
      requestId,
      signal,
    );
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
    autoplay = true,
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
    this.audioSourceRequestId = requestId;
    this.currentSourceUrl = url;
    this.fromLocalDisk = fromLocalDisk;
    this.errorMessage = null;
    this.state = autoplay ? 'loading' : 'paused';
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

    if (!autoplay) return;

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

      if (this.rejectLicensedStreamRetry(track, requestId, signal)) return;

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
        const requestId = this.requestSeq;
        const trackKey = getTrackKey(this.currentTrack);
        const signal = this.activeController?.signal;
        this.state = 'loading';
        this.errorMessage = null;
        this.emit();
        try {
          const resumed = await this.embedAdapter.play();
          if (
            this.isStale(requestId, signal) ||
            !this.currentTrack ||
            getTrackKey(this.currentTrack) !== trackKey
          ) return;
          if (resumed === false) {
            throw new Error('O player incorporado não está disponível para retomar esta faixa.');
          }
        } catch (err) {
          if (
            this.isStale(requestId, signal) ||
            !this.currentTrack ||
            getTrackKey(this.currentTrack) !== trackKey
          ) return;
          const message = err instanceof Error && err.message
            ? err.message
            : 'Não foi possível retomar a reprodução pelo YouTube Embed.';
          this.state = 'error';
          this.errorMessage = message;
          this.options.onError?.(message, this.currentTrack);
          this.emit();
        }
      }
      return;
    }

    const track = this.currentTrack;
    if (
      !track.isLocal &&
      (this.audio.error || this.state === 'error' || this.state === 'unavailable')
    ) {
      if (this.modality === 'LICENSED STREAM') {
        const requestId = this.requestSeq;
        const signal = this.activeController?.signal;
        this.rejectLicensedStreamRetry(track, requestId, signal);
      } else if (this.modality === 'UNAVAILABLE') {
        await this.playTrack(track, { initialPositionSeconds: this.currentTime });
      }
      return;
    }

    if (this.audio.paused || this.audio.error || this.state === 'unavailable') {
      const requestId = this.requestSeq;
      const trackKey = getTrackKey(track);
      try {
        this.errorMessage = null;
        this.state = 'loading';
        this.emit();
        await this.audio.play();
        if (
          this.isStale(requestId) ||
          !this.currentTrack ||
          getTrackKey(this.currentTrack) !== trackKey
        ) return;
        this.state = 'playing';
        this.emit();
      } catch (err) {
        if (
          this.isStale(requestId) ||
          !this.currentTrack ||
          getTrackKey(this.currentTrack) !== trackKey
        ) return;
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
      const seekRequestId = ++this.seekRequestSeq;
      const track = this.currentTrack;
      await this.embedAdapter.seek(seconds, track ?? undefined);
      if (seekRequestId !== this.seekRequestSeq || this.currentTrack !== track) return;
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

    if (!track.isLocal && this.options.checkRemoteAvailability) {
      const controller = new AbortController();
      try {
        const remote = await this.options.checkRemoteAvailability(track, controller.signal);
        if (remote) return remote;
      } catch {
        // A falha de consulta não comprova disponibilidade remota.
      }
    }

    return {
      provider: track.provider,
      externalId: track.externalId,
      available: false,
      modality: 'UNAVAILABLE',
      reason: 'Não foi possível confirmar uma fonte remota para esta faixa.',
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
