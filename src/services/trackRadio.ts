import {
  getTrackRecommendations,
  getTrackKey,
  TrackRadioSeedNotFoundError,
  TrackRadioTemporarilyUnavailableError,
} from './listenApi';
import type { CatalogTrack } from './listenApi';
import type { QueueManager } from './queueManager';

export interface TrackRadioLoadResult {
  status: 'loaded' | 'stale' | 'error' | 'unavailable' | 'not-found' | 'skipped' | 'cancelled';
  added: number;
}

export type TrackRadioUiStatus = 'idle' | 'loading' | 'loaded' | 'empty' | 'exhausted' | 'unavailable' | 'not-found' | 'error';

export interface TrackRadioUiState {
  status: TrackRadioUiStatus;
  seedKey: string | null;
}

let nextTrackRadioRequestId = 0;
let nextTrackRadioSessionId = 0;

function createTrackRadioSessionId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const suffix = (++nextTrackRadioSessionId).toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${suffix}`;
}

function isUsableRecommendation(track: CatalogTrack | null | undefined): track is CatalogTrack {
  return Boolean(
    track
    && typeof track.provider === 'string' && track.provider.trim()
    && typeof track.externalId === 'string' && track.externalId.trim()
    && typeof track.title === 'string' && track.title.trim()
    && typeof track.artist === 'string' && track.artist.trim()
    && typeof track.durationSeconds === 'number' && Number.isFinite(track.durationSeconds)
    && track.durationSeconds >= 0,
  );
}

const discoveryNotStartedReasons = new Set([
  'feature-disabled',
  'seed-artist-mbid-unavailable',
  'seed-identity-ambiguous',
  'musicbrainz-no-exact-match',
  'musicbrainz-no-recordings',
  'musicbrainz-ambiguous-artist',
  'seed-outside-root-neighborhood',
]);

export class TrackRadioLoader {
  private currentVersion = 0;
  private controller: AbortController | null = null;
  private loading = false;
  private inFlightCompletion: Promise<void> | null = null;
  private sessionKey: string | null = null;
  private sessionId = createTrackRadioSessionId();
  private providerUnavailable = false;
  private inFlightSeedKey: string | null = null;
  private hasMoreBySeed = new Map<string, boolean>();
  private delivered: Set<string> = new Set();
  private rejected: Set<string> = new Set();
  private played: Set<string> = new Set();
  private requestedSeeds: Set<string> = new Set();
  private uiState: TrackRadioUiState = { status: 'idle', seedKey: null };
  private stateListeners = new Set<(state: TrackRadioUiState) => void>();
  private pendingLoad: {
    track: CatalogTrack;
    manager: QueueManager;
    refill: boolean;
    threshold?: number;
    onQueueChanged?: () => void;
    onSeedResolved?: (seed: CatalogTrack) => void;
    version: number;
  } | null = null;

  getState(): TrackRadioUiState {
    return this.uiState;
  }

  hasPendingLoad(): boolean {
    return this.loading && this.inFlightCompletion !== null;
  }

  async waitForPendingLoad(): Promise<boolean> {
    let waited = false;
    while (this.hasPendingLoad()) {
      const completion = this.inFlightCompletion;
      if (!completion) break;
      waited = true;
      await completion;
    }
    return waited;
  }

  subscribe(listener: (state: TrackRadioUiState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.uiState);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private setUiState(status: TrackRadioUiStatus, seedKey: string | null): void {
    if (this.uiState.status === status && this.uiState.seedKey === seedKey) return;
    this.uiState = { status, seedKey };
    for (const listener of this.stateListeners) {
      listener(this.uiState);
    }
  }

  beginPlaybackSession(track: CatalogTrack): void {
    this.cancel();
    this.sessionId = createTrackRadioSessionId();
    this.providerUnavailable = false;
    this.rejected.clear();
    this.played = new Set([getTrackKey(track)]);
    this.delivered = new Set([getTrackKey(track)]);
    this.requestedSeeds.clear();
    this.resetSession(track);
  }

  markPlayed(track: CatalogTrack): void {
    const key = getTrackKey(track);
    this.played.add(key);
    this.delivered.add(key);
  }

  rejectTrack(track: CatalogTrack): void {
    this.rejected.add(getTrackKey(track));
  }

  isRejected(track: CatalogTrack): boolean {
    return this.rejected.has(getTrackKey(track));
  }

  private resetSession(track: CatalogTrack): void {
    this.sessionKey = getTrackKey(track);
    this.hasMoreBySeed.clear();
    this.delivered.add(getTrackKey(track));
  }

  async load(
    currentTrack: CatalogTrack | null,
    manager: QueueManager,
    refill = false,
    onQueueChanged?: () => void,
    onSeedResolved?: (seed: CatalogTrack) => void,
  ): Promise<TrackRadioLoadResult> {
    const requestId = globalThis.crypto?.randomUUID?.() ?? `track-radio-${++nextTrackRadioRequestId}`;
    if (!currentTrack) {
      console.info('[TrackRadio] load skipped', { requestId, reason: 'no-current-track' });
      return { status: 'skipped', added: 0 };
    }

    if (this.providerUnavailable) {
      console.info('[TrackRadio] load skipped', { requestId, reason: 'provider-temporarily-unavailable' });
      return { status: 'skipped', added: 0 };
    }

    if (this.sessionKey === null) {
      this.resetSession(currentTrack);
    }

    const seedKey = getTrackKey(currentTrack);
    if (currentTrack.isLocal || !currentTrack.provider.trim() || !currentTrack.externalId.trim()) {
      console.info('[TrackRadio] load skipped', {
        requestId,
        seed: getTrackKey(currentTrack),
        title: currentTrack.title,
        reason: currentTrack.isLocal ? 'local-track' : 'missing-provider-reference',
      });
      this.requestedSeeds.add(seedKey);
      this.hasMoreBySeed.delete(seedKey);
      return { status: 'skipped', added: 0 };
    }
    if (this.loading) {
      const inFlightSeed = this.inFlightSeedKey;
      if (inFlightSeed !== seedKey) {
        this.pendingLoad = { track: currentTrack, manager, refill, onQueueChanged, onSeedResolved, version: this.currentVersion };
        console.info('[TrackRadio] load deferred', { requestId, seed: seedKey, inFlightSeed, reason: 'normal-seed-change-during-request' });
      } else {
        console.info('[TrackRadio] load skipped', { requestId, seed: seedKey, title: currentTrack.title, reason: 'another-request-in-flight' });
      }
      return { status: 'skipped', added: 0 };
    }
    if (refill && this.hasMoreBySeed.get(seedKey) === false) {
      console.info('[TrackRadio] load skipped', { requestId, seed: seedKey, reason: 'source-exhausted-for-seed' });
      return { status: 'skipped', added: 0 };
    }
    if (!refill && this.requestedSeeds.has(seedKey)) {
      console.info('[TrackRadio] load skipped', { requestId, seed: seedKey, title: currentTrack.title, reason: 'seed-already-requested' });
      return { status: 'skipped', added: 0 };
    }

    const controller = new AbortController();
    this.controller = controller;
    this.inFlightSeedKey = seedKey;
    const version = ++this.currentVersion;

    const requestQueue = manager.snapshot();
    const existingAuto = requestQueue.auto;
    const exclude = [
      getTrackKey(currentTrack),
      ...existingAuto.map((t) => getTrackKey(t)),
      ...requestQueue.manual.map((t) => getTrackKey(t)),
      ...this.delivered,
      ...this.rejected,
      ...this.played,
    ];

    this.loading = true;
    let completeRequest!: () => void;
    const requestCompletion = new Promise<void>((resolve) => {
      completeRequest = resolve;
    });
    this.inFlightCompletion = requestCompletion;
    this.setUiState('loading', seedKey);
    console.info('[TrackRadio] request started', {
      requestId,
      seed: seedKey,
      title: currentTrack.title,
      artist: currentTrack.artist,
      provider: currentTrack.provider,
      externalId: currentTrack.externalId,
      requestedLimit: 20,
      manualQueueSize: manager.snapshot().manual.length,
      autoQueueSize: existingAuto.length,
      excludedCount: new Set(exclude).size,
      refill,
    });
    try {
      const response = await getTrackRecommendations(currentTrack.provider, currentTrack.externalId, 20, exclude, false,
        controller.signal, requestId, this.sessionId);
      if (version !== this.currentVersion) {
        console.info('[TrackRadio] response discarded', { requestId, seed: seedKey, reason: 'stale-seed-response' });
        return { status: 'stale', added: 0 };
      }
      this.sessionId = response.sessionId ?? this.sessionId;
      if (isUsableRecommendation(response.seed)
        && getTrackKey(response.seed) === seedKey
        && (response.seed.artist !== currentTrack.artist || response.seed.title !== currentTrack.title)) {
        onSeedResolved?.(response.seed);
      }

      const responseKeys = new Set<string>();
      const counts = {
        received: response.recommendations.length,
        invalid: 0,
        duplicate: 0,
        seedCandidate: 0,
        alreadyAutomatic: 0,
        alreadyManual: 0,
        alreadyDelivered: 0,
        alreadyPlayed: 0,
        playbackRejected: 0,
      };
      const recs = response.recommendations.filter((r) => {
        if (!isUsableRecommendation(r)) {
          counts.invalid += 1;
          console.info('[TrackRadio] candidate discarded', { requestId, seed: seedKey, candidate: null, reason: 'invalid-track-reference-or-metadata' });
          return false;
        }
        const key = getTrackKey(r);
        const discard = (reason: keyof typeof counts, label: string) => {
          counts[reason] += 1;
          console.info('[TrackRadio] candidate discarded', {
            requestId,
            seed: seedKey,
            candidate: key,
            title: r.title,
            artist: r.artist,
            reason: label,
          });
          return false;
        };
        if (responseKeys.has(key)) return discard('duplicate', 'duplicate-in-api-response');
        responseKeys.add(key);
        if (key === seedKey) return discard('seedCandidate', 'seed-track');
        const currentQueue = manager.snapshot();
        if (currentQueue.auto.some((e) => getTrackKey(e) === key)) return discard('alreadyAutomatic', 'already-in-auto-queue');
        if (currentQueue.manual.some((e) => getTrackKey(e) === key)) return discard('alreadyManual', 'already-in-manual-queue');
        if (this.delivered.has(key)) return discard('alreadyDelivered', 'already-delivered-this-session');
        if (this.played.has(key)) return discard('alreadyPlayed', 'already-played-this-session');
        if (this.isRejected(r)) return discard('playbackRejected', 'playback-rejected-this-session');
        return true;
      });
      recs.forEach((r) => this.delivered.add(getTrackKey(r)));
      const autoBeforeMerge = manager.snapshot().auto;
      const merged = [...autoBeforeMerge, ...recs];
      manager.setAuto(merged);
      onQueueChanged?.();
      const updatedQueue = manager.snapshot();
      const beforeKeys = new Set(autoBeforeMerge.map((track) => getTrackKey(track)));
      const actuallyAdded = updatedQueue.auto.filter((track) => !beforeKeys.has(getTrackKey(track))).length;
      const afterKeys = new Set(updatedQueue.auto.map((track) => getTrackKey(track)));
      console.info('[Queue.auto] mutation', {
        operation: 'setAuto',
        reason: refill ? 'track-radio-refill' : 'track-radio-initial-load',
        beforeCount: autoBeforeMerge.length,
        afterCount: updatedQueue.auto.length,
        affectedIds: [...new Set([...beforeKeys, ...afterKeys])]
          .filter((key) => beforeKeys.has(key) !== afterKeys.has(key)),
        currentTrack: seedKey,
        currentTrackOrigin: 'track-radio-loader',
      });
      const hasMoreForSeed = response.hasMore || response.hasCandidatesToProcess === true;
      const discoverySucceeded = response.source === 'listenbrainz-lb-radio'
        || response.reason === 'no-valid-listenbrainz-candidates';
      const discoveryNotStarted = discoveryNotStartedReasons.has(response.reason ?? '');
      if (response.temporarilyUnavailable) {
        this.providerUnavailable = true;
        this.hasMoreBySeed.delete(seedKey);
      }
      else if (discoverySucceeded) this.hasMoreBySeed.set(seedKey, hasMoreForSeed);
      else this.hasMoreBySeed.delete(seedKey);
      this.requestedSeeds.add(seedKey);
      if (recs.length === 0 && response.hasCandidatesToProcess && !response.temporarilyUnavailable
        && !this.pendingLoad) {
        this.pendingLoad = { track: currentTrack, manager, refill: true, onQueueChanged, onSeedResolved, version };
      }
      const hasPendingSwap = Boolean(this.pendingLoad && this.pendingLoad.version === this.currentVersion);
      if (!hasPendingSwap) {
        this.setUiState(response.temporarilyUnavailable ? 'unavailable'
          : updatedQueue.auto.length > 0 ? 'loaded'
          : hasMoreForSeed ? 'empty'
          : discoverySucceeded ? 'exhausted'
          : discoveryNotStarted ? 'idle' : 'error', seedKey);
      }
      console.info('[TrackRadio] loaded', {
        requestId,
        seed: seedKey,
        source: response.source,
        apiReason: response.reason,
        apiCount: response.count,
        ...counts,
        eligible: recs.length,
        submittedToQueueManager: merged.length,
        added: actuallyAdded,
        manualQueueSize: updatedQueue.manual.length,
        autoQueueSize: updatedQueue.auto.length,
        hasMore: response.hasMore,
        hasCandidatesToProcess: response.hasCandidatesToProcess,
        temporarilyUnavailable: response.temporarilyUnavailable,
        reason: recs.length === 0 ? response.reason ?? 'no-new-eligible-candidates' : undefined,
      });
      return { status: 'loaded', added: actuallyAdded };
    } catch (err) {
      if (version !== this.currentVersion) {
        console.info('[TrackRadio] request discarded', { requestId, seed: seedKey, reason: 'stale-seed-error' });
        return { status: 'stale', added: 0 };
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        console.info('[TrackRadio] request cancelled', { requestId, seed: seedKey, reason: 'aborted' });
        return { status: 'cancelled', added: 0 };
      }
      if (err instanceof TrackRadioTemporarilyUnavailableError) {
        console.warn('[TrackRadio] provider temporarily unavailable', {
          requestId,
          seed: seedKey,
          retryAfterSeconds: err.retryAfterSeconds ?? undefined,
        });
        this.providerUnavailable = true;
        this.hasMoreBySeed.delete(seedKey);
        this.setUiState('unavailable', seedKey);
        return { status: 'unavailable', added: 0 };
      }
      if (err instanceof TrackRadioSeedNotFoundError) {
        this.hasMoreBySeed.delete(seedKey);
        this.requestedSeeds.add(seedKey);
        this.setUiState('not-found', seedKey);
        return { status: 'not-found', added: 0 };
      }
      console.warn('[TrackRadio] request failed', {
        requestId,
        seed: seedKey,
        errorType: err instanceof Error ? err.name : 'unknown-error',
      });
      const hasPendingSwap = Boolean(this.pendingLoad && this.pendingLoad.version === this.currentVersion);
      if (!hasPendingSwap) {
        this.setUiState('error', seedKey);
      }
      return { status: 'error', added: 0 };
    } finally {
      try {
        if (this.currentVersion === version) {
          if (this.controller === controller) {
            this.controller = null;
            this.inFlightSeedKey = null;
          }
          this.loading = false;
          const pending = this.pendingLoad;
          this.pendingLoad = null;
          if (pending && pending.version === this.currentVersion) {
            const queueSize = pending.manager.snapshot().auto.length;
            if (pending.threshold !== undefined && queueSize > pending.threshold) {
              console.info('[TrackRadio] deferred refill skipped', {
                seed: getTrackKey(pending.track),
                autoQueueSize: queueSize,
                threshold: pending.threshold,
                reason: 'queue-above-threshold-after-inflight-response',
              });
            } else {
              void this.load(pending.track, pending.manager, pending.refill, pending.onQueueChanged, pending.onSeedResolved);
            }
          }
        }
      } finally {
        completeRequest();
        if (this.inFlightCompletion === requestCompletion) {
          this.inFlightCompletion = null;
        }
      }
    }
  }

  async ensureLoaded(
    currentTrack: CatalogTrack | null,
    manager: QueueManager,
    threshold = 5,
    onQueueChanged?: () => void,
    onSeedResolved?: (seed: CatalogTrack) => void,
  ): Promise<TrackRadioLoadResult> {
    if (!currentTrack) return { status: 'skipped', added: 0 };
    if (this.sessionKey === null) {
      this.resetSession(currentTrack);
    }
    const seedKey = getTrackKey(currentTrack);
    if (this.providerUnavailable) {
      console.info('[TrackRadio] refill skipped', { seed: seedKey, reason: 'provider-temporarily-unavailable' });
      return { status: 'skipped', added: 0 };
    }
    const autoQueueSize = manager.snapshot().auto.length;
    if (this.loading) {
      if (autoQueueSize <= threshold && this.inFlightSeedKey !== seedKey) {
        this.pendingLoad = { track: currentTrack, manager, refill: true, threshold, onQueueChanged, onSeedResolved, version: this.currentVersion };
      }
      console.info('[TrackRadio] refill skipped', {
        seed: seedKey,
        autoQueueSize,
        reason: autoQueueSize > threshold ? 'queue-above-threshold' : 'request-in-flight',
      });
      return { status: 'skipped', added: 0 };
    }
      if (this.hasMoreBySeed.get(seedKey) === false) {
      console.info('[TrackRadio] refill skipped', { seed: seedKey, autoQueueSize, reason: 'source-exhausted-for-seed' });
      return { status: 'skipped', added: 0 };
    }
    if (this.requestedSeeds.has(seedKey) && !this.hasMoreBySeed.has(seedKey)) {
      console.info('[TrackRadio] refill skipped', { seed: seedKey, autoQueueSize, reason: 'discovery-not-started-or-seed-unavailable' });
      return { status: 'skipped', added: 0 };
    }
    if (autoQueueSize > threshold) {
      console.info('[TrackRadio] refill skipped', { seed: getTrackKey(currentTrack), autoQueueSize, threshold, reason: 'queue-above-threshold' });
      return { status: 'skipped', added: 0 };
    }
    console.info('[TrackRadio] refill started', { seed: getTrackKey(currentTrack), autoQueueSize, threshold });
    return this.load(currentTrack, manager, true, onQueueChanged, onSeedResolved);
  }

  retry(
    currentTrack: CatalogTrack | null,
    manager: QueueManager,
    onQueueChanged?: () => void,
    onSeedResolved?: (seed: CatalogTrack) => void,
  ): Promise<TrackRadioLoadResult> {
    if (!currentTrack) return Promise.resolve({ status: 'skipped', added: 0 });
    const seedKey = getTrackKey(currentTrack);
    this.providerUnavailable = false;
    this.requestedSeeds.delete(seedKey);
    this.hasMoreBySeed.delete(seedKey);
    return this.load(currentTrack, manager, manager.snapshot().auto.length > 0, onQueueChanged, onSeedResolved);
  }

  cancel(): void {
    this.currentVersion += 1;
    this.pendingLoad = null;
    this.inFlightSeedKey = null;
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
    this.loading = false;
    this.setUiState('idle', null);
  }
}

export async function waitForTrackRadioBeforeNext<T>(
  loader: TrackRadioLoader,
  isCurrentPlayback: () => boolean,
  selectNext: () => T | null,
): Promise<{ waited: boolean; isCurrent: boolean; next: T | null }> {
  if (!loader.hasPendingLoad()) {
    return { waited: false, isCurrent: true, next: null };
  }

  await loader.waitForPendingLoad();
  if (!isCurrentPlayback()) {
    return { waited: true, isCurrent: false, next: null };
  }

  return { waited: true, isCurrent: true, next: selectNext() };
}

export function startTrackRadioForPlayback(
  enabled: boolean,
  track: CatalogTrack,
  loader: TrackRadioLoader,
  manager: QueueManager,
  onQueueChanged?: () => void,
  onSeedResolved?: (seed: CatalogTrack) => void,
): Promise<TrackRadioLoadResult> {
  const reason = !enabled ? 'feature-disabled'
    : track.isLocal ? 'local-track'
    : !track.provider.trim() || !track.externalId.trim() ? 'missing-provider-reference'
    : null;
  console.info('[TrackRadio] playback start', {
    seed: getTrackKey(track),
    enabled,
    eligible: reason === null,
    reason: reason ?? undefined,
  });
  if (reason) return Promise.resolve({ status: 'skipped', added: 0 });
  return loader.load(track, manager, false, onQueueChanged, onSeedResolved);
}
