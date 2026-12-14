import { getTrackKey } from './listenApi';
import type { CatalogTrack } from './listenApi';

export interface QueueSnapshot {
  manual: CatalogTrack[];
  auto: CatalogTrack[];
}

export class QueueManager {
  private manualNext: CatalogTrack[] = [];
  private manualRest: CatalogTrack[] = [];
  private auto: CatalogTrack[] = [];
  private currentKey: string | null = null;

  private get manual(): CatalogTrack[] {
    return [...this.manualNext, ...this.manualRest];
  }

  setCurrentTrack(track: CatalogTrack | null): void {
    this.currentKey = track ? getTrackKey(track) : null;
  }

  addManual(track: CatalogTrack): void {
    if (this.manual.some((t) => getTrackKey(t) === getTrackKey(track))) return;
    this.manualRest = [...this.manualRest, track];
  }

  addManualNext(track: CatalogTrack): void {
    if (this.manual.some((t) => getTrackKey(t) === getTrackKey(track))) return;
    this.manualNext = [...this.manualNext, track];
  }

  removeManual(index: number): void {
    const all = this.manual;
    if (index < 0 || index >= all.length) return;
    if (index < this.manualNext.length) {
      this.manualNext = this.manualNext.filter((_, i) => i !== index);
    } else {
      const restIndex = index - this.manualNext.length;
      this.manualRest = this.manualRest.filter((_, i) => i !== restIndex);
    }
  }

  reorderManual(from: number, to: number): void {
    const all = this.manual;
    if (from < 0 || from >= all.length || to < 0 || to >= all.length) return;
    const next = [...all];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    this.manualNext = next.slice(0, this.manualNext.length);
    this.manualRest = next.slice(this.manualNext.length);
  }

  setManual(tracks: CatalogTrack[]): void {
    const seen = new Set<string>();
    const result: CatalogTrack[] = [];
    for (const track of tracks) {
      const key = getTrackKey(track);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(track);
    }
    this.manualNext = [];
    this.manualRest = result;
  }

  clearManual(): void {
    this.manualNext = [];
    this.manualRest = [];
  }

  setAuto(tracks: CatalogTrack[]): void {
    const seen = new Set<string>();
    const result: CatalogTrack[] = [];
    for (const track of tracks) {
      const key = getTrackKey(track);
      if (key === this.currentKey) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(track);
    }
    this.auto = result;
  }

  clearAuto(): void {
    this.auto = [];
  }

  removeAutoTrack(track: CatalogTrack): boolean {
    const key = getTrackKey(track);
    const index = this.auto.findIndex((item) => getTrackKey(item) === key);
    if (index < 0) return false;
    this.auto = this.auto.filter((_, itemIndex) => itemIndex !== index);
    return true;
  }

  consumeAuto(): CatalogTrack | null {
    if (this.auto.length === 0) return null;
    const [first, ...rest] = this.auto;
    this.auto = rest;
    return structuredClone(first);
  }

  consumeAutoExcluding(excluded: ReadonlySet<string>): CatalogTrack | null {
    while (this.auto.length > 0) {
      const [first, ...rest] = this.auto;
      this.auto = rest;
      if (!excluded.has(getTrackKey(first))) return structuredClone(first);
    }
    return null;
  }

  next(): CatalogTrack | null {
    if (this.manualNext.length > 0) {
      const [first, ...rest] = this.manualNext;
      this.manualNext = rest;
      return structuredClone(first);
    }
    if (this.manualRest.length > 0) {
      const [first, ...rest] = this.manualRest;
      this.manualRest = rest;
      return structuredClone(first);
    }
    return this.consumeAuto();
  }

  nextExcluding(excluded: ReadonlySet<string>): CatalogTrack | null {
    const take = (items: CatalogTrack[]): CatalogTrack | null => {
      const index = items.findIndex((track) => !excluded.has(getTrackKey(track)));
      if (index < 0) {
        items.splice(0, items.length);
        return null;
      }
      const [selected] = items.splice(index, 1);
      return selected ? structuredClone(selected) : null;
    };
    return take(this.manualNext) ?? take(this.manualRest) ?? take(this.auto);
  }

  nextManualExcluding(excluded: ReadonlySet<string>): CatalogTrack | null {
    const take = (items: CatalogTrack[]): CatalogTrack | null => {
      const index = items.findIndex((track) => !excluded.has(getTrackKey(track)));
      if (index < 0) {
        items.splice(0, items.length);
        return null;
      }
      const [selected] = items.splice(index, 1);
      return selected ? structuredClone(selected) : null;
    };
    return take(this.manualNext) ?? take(this.manualRest);
  }

  nextManualAfterCurrentExcluding(
    excluded: ReadonlySet<string>,
    shuffle = false,
    repeatAll = false,
  ): CatalogTrack | null {
    while (this.manualNext.length > 0 && excluded.has(getTrackKey(this.manualNext[0]))) {
      this.manualNext.shift();
    }
    if (this.manualNext.length > 0) {
      return structuredClone(this.manualNext.shift()!);
    }
    if (shuffle) {
      const candidates = this.manualRest.filter((track) =>
        !excluded.has(getTrackKey(track)) && getTrackKey(track) !== this.currentKey,
      );
      if (candidates.length === 0) return null;
      return structuredClone(candidates[Math.floor(Math.random() * candidates.length)]!);
    }
    const currentIndex = this.manualRest.findIndex((track) => getTrackKey(track) === this.currentKey);
    const start = currentIndex >= 0 ? currentIndex + 1 : 0;
    const available = currentIndex >= 0 && !repeatAll
      ? this.manualRest.length - start
      : this.manualRest.length;
    for (let offset = 0; offset < available; offset += 1) {
      const track = this.manualRest[(start + offset) % this.manualRest.length];
      if (track && !excluded.has(getTrackKey(track))) return structuredClone(track);
    }
    return null;
  }

  snapshot(): QueueSnapshot {
    return {
      manual: structuredClone(this.manual),
      auto: structuredClone(this.auto),
    };
  }
}

export function createQueueManager(): QueueManager {
  return new QueueManager();
}
