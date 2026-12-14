import { getTrackRecommendations, getTrackKey } from './listenApi';
import type { CatalogTrack } from './listenApi';
import type { QueueManager } from './queueManager';

export interface TrackRadioLoadResult {
  status: 'loaded' | 'stale' | 'error' | 'skipped' | 'cancelled';
  added: number;
}

export class TrackRadioLoader {
  private currentVersion = 0;
  private controller: AbortController | null = null;
  private loading = false;
  private hasMore = true;
  private sessionKey: string | null = null;
  private delivered: Set<string> = new Set();
  private rejected: Set<string> = new Set();

  beginPlaybackSession(track: CatalogTrack): void {
    this.cancel();
    this.rejected.clear();
    this.resetSession(track);
  }

  rejectTrack(track: CatalogTrack): void {
    this.rejected.add(getTrackKey(track));
  }

  isRejected(track: CatalogTrack): boolean {
    return this.rejected.has(getTrackKey(track));
  }

  private resetSession(track: CatalogTrack): void {
    this.sessionKey = getTrackKey(track);
    this.hasMore = true;
    this.delivered = new Set([getTrackKey(track)]);
  }

  private isSameSession(track: CatalogTrack): boolean {
    return this.sessionKey === getTrackKey(track);
  }

  async load(currentTrack: CatalogTrack | null, manager: QueueManager): Promise<TrackRadioLoadResult> {
    if (!currentTrack) return { status: 'skipped', added: 0 };

    if (!this.isSameSession(currentTrack)) {
      this.cancel();
      this.resetSession(currentTrack);
    }

    const controller = new AbortController();
    this.controller = controller;
    const version = ++this.currentVersion;

    const existingAuto = manager.snapshot().auto;
    const exclude = [
      getTrackKey(currentTrack),
      ...existingAuto.map((t) => getTrackKey(t)),
      ...this.delivered,
      ...this.rejected,
    ];

    this.loading = true;
    try {
      const response = await getTrackRecommendations(currentTrack.provider, currentTrack.externalId, 20, exclude, false, controller.signal);
      if (version !== this.currentVersion) return { status: 'stale', added: 0 };
      const recs = response.recommendations.filter((r) => {
        const key = getTrackKey(r);
        return key !== getTrackKey(currentTrack)
          && !existingAuto.some((e) => getTrackKey(e) === key)
          && !this.delivered.has(key)
          && !this.isRejected(r);
      });
      recs.forEach((r) => this.delivered.add(getTrackKey(r)));
      const merged = [...existingAuto, ...recs];
      manager.setAuto(merged);
      this.hasMore = response.hasMore;
      console.info('[TrackRadio] loaded', { received: response.recommendations.length, added: recs.length, autoSize: merged.length, hasMore: response.hasMore });
      if (this.controller === controller) this.controller = null;
      return { status: 'loaded', added: recs.length };
    } catch (err) {
      if (version !== this.currentVersion) return { status: 'stale', added: 0 };
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled', added: 0 };
      }
      if (this.controller === controller) this.controller = null;
      return { status: 'error', added: 0 };
    } finally {
      if (this.controller === controller) {
        this.loading = false;
      }
    }
  }

  async ensureLoaded(currentTrack: CatalogTrack | null, manager: QueueManager, threshold = 5): Promise<TrackRadioLoadResult> {
    if (!currentTrack) return { status: 'skipped', added: 0 };
    if (!this.isSameSession(currentTrack)) {
      this.cancel();
      this.resetSession(currentTrack);
    }
    if (this.loading) return { status: 'skipped', added: 0 };
    if (!this.hasMore) return { status: 'skipped', added: 0 };
    if (manager.snapshot().auto.length > threshold) return { status: 'skipped', added: 0 };
    return this.load(currentTrack, manager);
  }

  cancel(): void {
    this.currentVersion += 1;
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
    this.loading = false;
  }
}
