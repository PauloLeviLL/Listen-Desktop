const NAVIGATION_STATE_KEY = '__listenDesktopNavigation';

export interface NavigationAvailability {
  canGoBack: boolean;
  canGoForward: boolean;
}

interface NavigationEntry<TLocation> {
  version: 1;
  index: number;
  maxIndex: number;
  location: TLocation;
}

type HistoryState = Record<string, unknown> | null;

export class NavigationHistory<TLocation> {
  private entry: NavigationEntry<TLocation> | null = null;
  private onLocationChange: ((location: TLocation) => void) | null = null;
  private onAvailabilityChange: ((availability: NavigationAvailability) => void) | null = null;
  private initialized = false;
  private maxIndex = 0;
  private readonly history: Pick<History, 'state' | 'pushState' | 'replaceState' | 'go'>;
  private readonly eventTarget: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  private readonly getLocationKey: (location: TLocation) => string;

  private readonly handlePopState = (event: PopStateEvent) => {
    const entry = this.readEntry(event.state);
    if (!entry) {
      this.entry = null;
      this.maxIndex = 0;
      this.initialized = false;
      this.publishAvailability();
      return;
    }

    this.maxIndex = Math.max(this.maxIndex, entry.maxIndex);
    this.entry = { ...entry, maxIndex: this.maxIndex };
    this.initialized = true;
    this.replaceCurrentEntry(this.entry);
    this.publishAvailability();
    this.onLocationChange?.(entry.location);
  };

  constructor(
    history: Pick<History, 'state' | 'pushState' | 'replaceState' | 'go'>,
    eventTarget: Pick<Window, 'addEventListener' | 'removeEventListener'>,
    getLocationKey: (location: TLocation) => string,
  ) {
    this.history = history;
    this.eventTarget = eventTarget;
    this.getLocationKey = getLocationKey;
  }

  initialize(
    initialLocation: TLocation,
    onLocationChange: (location: TLocation) => void,
    onAvailabilityChange: (availability: NavigationAvailability) => void,
  ): void {
    this.onLocationChange = onLocationChange;
    this.onAvailabilityChange = onAvailabilityChange;
    this.eventTarget.removeEventListener('popstate', this.handlePopState);
    this.eventTarget.addEventListener('popstate', this.handlePopState);

    const existingEntry = this.readEntry(this.history.state);
    this.entry = existingEntry ?? {
      version: 1,
      index: 0,
      maxIndex: 0,
      location: initialLocation,
    };
    this.maxIndex = this.entry.maxIndex;
    this.initialized = true;
    this.replaceCurrentEntry(this.entry);
    this.publishAvailability();
  }

  dispose(): void {
    this.eventTarget.removeEventListener('popstate', this.handlePopState);
    this.onLocationChange = null;
    this.onAvailabilityChange = null;
  }

  navigate(location: TLocation): void {
    if (!this.initialized || !this.entry) return;

    if (this.getLocationKey(location) === this.getLocationKey(this.entry.location)) {
      this.entry = { ...this.entry, location };
      this.replaceCurrentEntry(this.entry);
      return;
    }

    const nextIndex = this.entry.index + 1;
    this.entry = { ...this.entry, maxIndex: this.entry.index };
    this.replaceCurrentEntry(this.entry);

    this.entry = {
      version: 1,
      index: nextIndex,
      maxIndex: nextIndex,
      location,
    };
    this.maxIndex = nextIndex;
    this.history.pushState(this.withEntry(this.history.state, this.entry), '');
    this.publishAvailability();
  }

  back(): void {
    if (this.snapshot().canGoBack) this.history.go(-1);
  }

  forward(): void {
    if (this.snapshot().canGoForward) this.history.go(1);
  }

  snapshot(): NavigationAvailability {
    return {
      canGoBack: Boolean(this.entry && this.entry.index > 0),
      canGoForward: Boolean(this.entry && this.entry.index < this.maxIndex),
    };
  }

  private publishAvailability(): void {
    this.onAvailabilityChange?.(this.snapshot());
  }

  private replaceCurrentEntry(entry: NavigationEntry<TLocation>): void {
    this.history.replaceState(this.withEntry(this.history.state, entry), '');
  }

  private withEntry(state: HistoryState, entry: NavigationEntry<TLocation>): Record<string, unknown> {
    const base = state && typeof state === 'object' && !Array.isArray(state) ? state : {};
    return { ...base, [NAVIGATION_STATE_KEY]: entry };
  }

  private readEntry(state: unknown): NavigationEntry<TLocation> | null {
    if (!state || typeof state !== 'object') return null;
    const value = (state as Record<string, unknown>)[NAVIGATION_STATE_KEY];
    if (!value || typeof value !== 'object') return null;

    const candidate = value as Partial<NavigationEntry<TLocation>>;
    if (candidate.version !== 1
      || !Number.isInteger(candidate.index)
      || !Number.isInteger(candidate.maxIndex)
      || candidate.index! < 0
      || candidate.maxIndex! < candidate.index!
      || candidate.location === undefined) {
      return null;
    }

    return candidate as NavigationEntry<TLocation>;
  }
}
