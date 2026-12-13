export const SLEEP_OPTIONS = [15, 30, 60] as const;

export function remainingMs(deadline: number, now: number): number {
  return Math.max(0, deadline - now);
}
