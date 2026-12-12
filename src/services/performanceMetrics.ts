const appStartedAt = typeof performance !== 'undefined' ? performance.now() : 0;
let playbackActive = false;
let playbackBucketStarted = 0;
let playbackCommitCount = 0;
let playbackDurationMs = 0;
let firstCommitRecorded = false;

export function recordRootCommit(actualDuration: number, phase: string): void {
  if (!firstCommitRecorded) {
    firstCommitRecorded = true;
    recordPerformance('app_first_commit', getAppElapsedMs(), { phase });
  }
  recordPlaybackCommit(actualDuration);
}

export function recordPerformance(name: string, durationMs: number, fields: Record<string, number | string | boolean> = {}) {
  if (!Number.isFinite(durationMs)) return;
  console.info('[Perf]', { name, durationMs: Math.round(durationMs * 10) / 10, ...fields });
}

export function getAppElapsedMs(): number {
  return performance.now() - appStartedAt;
}

export function setPlaybackMetricsActive(active: boolean): void {
  if (active === playbackActive) return;
  if (!active && playbackCommitCount > 0) {
    recordPerformance('playback_render_bucket', performance.now() - playbackBucketStarted, {
      commits: playbackCommitCount,
      reactDurationMs: Math.round(playbackDurationMs * 10) / 10,
    });
  }
  playbackActive = active;
  playbackBucketStarted = performance.now();
  playbackCommitCount = 0;
  playbackDurationMs = 0;
}

export function recordPlaybackCommit(actualDuration: number): void {
  if (!playbackActive) return;
  playbackCommitCount += 1;
  playbackDurationMs += actualDuration;
  const elapsed = performance.now() - playbackBucketStarted;
  if (elapsed >= 5000) {
    recordPerformance('playback_render_bucket', elapsed, {
      commits: playbackCommitCount,
      reactDurationMs: Math.round(playbackDurationMs * 10) / 10,
    });
    playbackBucketStarted = performance.now();
    playbackCommitCount = 0;
    playbackDurationMs = 0;
  }
}
