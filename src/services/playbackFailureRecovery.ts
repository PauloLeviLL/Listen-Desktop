export interface FailureDecision {
  duplicate: boolean;
  canAdvance: boolean;
  consecutiveFailures: number;
}

/** Session guard for failed tracks; playback state remains owned by PlaybackManager. */
export class PlaybackFailureRecovery {
  private readonly rejected = new Set<string>();
  private consecutiveFailures = 0;
  private readonly maxConsecutiveFailures: number;

  public constructor(maxConsecutiveFailures = 8) {
    this.maxConsecutiveFailures = maxConsecutiveFailures;
  }

  public beginSession(): void {
    this.rejected.clear();
    this.consecutiveFailures = 0;
  }

  public reject(trackKey: string): FailureDecision {
    if (this.rejected.has(trackKey)) {
      return { duplicate: true, canAdvance: false, consecutiveFailures: this.consecutiveFailures };
    }
    this.rejected.add(trackKey);
    this.consecutiveFailures += 1;
    return {
      duplicate: false,
      canAdvance: this.consecutiveFailures <= this.maxConsecutiveFailures,
      consecutiveFailures: this.consecutiveFailures,
    };
  }

  public rejectIfCurrent(
    failedTrackKey: string,
    currentTrackKey: string | null,
    cancelled = false,
  ): FailureDecision | null {
    if (cancelled || !currentTrackKey || failedTrackKey !== currentTrackKey) return null;
    return this.reject(failedTrackKey);
  }

  public markPlaying(): void {
    this.consecutiveFailures = 0;
  }

  public isRejected(trackKey: string): boolean {
    return this.rejected.has(trackKey);
  }

  public rejectedKeys(): ReadonlySet<string> {
    return this.rejected;
  }
}
