import { recordPerformance } from './performanceMetrics';

export interface SearchPerformanceTracker {
  response(kind: string, count?: number): void;
  firstVisualUpdate(): void;
  complete(): void;
  flowEnded(): void;
}

export function createSearchPerformanceTracker(
  correlationId: string,
  startedAt: number,
  now: () => number = () => performance.now(),
  emit = recordPerformance,
): SearchPerformanceTracker {
  let firstResponseRecorded = false;
  let firstVisualRecorded = false;
  let completeRecorded = false;
  let flowEndRecorded = false;
  const elapsed = () => now() - startedAt;
  const fields = (count?: number) => ({
    correlationId,
    ...(count === undefined ? {} : { count }),
  });

  return {
    response(kind, count) {
      if (!firstResponseRecorded) {
        firstResponseRecorded = true;
        emit('search_first_response', elapsed(), { ...fields(), kind });
      }
      if (kind === 'artists' || kind === 'albums') {
        emit(`search_${kind}_response`, elapsed(), fields(count));
      }
    },
    firstVisualUpdate() {
      if (firstVisualRecorded) return;
      firstVisualRecorded = true;
      emit('search_first_visual_update', elapsed(), fields());
    },
    complete() {
      if (completeRecorded) return;
      completeRecorded = true;
      emit('search_done', elapsed(), fields());
      emit('search_complete', elapsed(), fields());
    },
    flowEnded() {
      if (flowEndRecorded) return;
      flowEndRecorded = true;
      emit('search_total', elapsed(), fields());
    },
  };
}
