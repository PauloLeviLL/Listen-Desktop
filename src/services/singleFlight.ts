export interface InFlightOperation<T> {
  controller: AbortController;
  promise: Promise<T>;
  subscribers: number;
  settled: boolean;
}

/** Shares work by key while keeping each caller's cancellation independent. */
export function singleFlightByKey<T>(
  operations: Map<string, InFlightOperation<T>>,
  key: string,
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T | undefined> {
  if (signal?.aborted) return Promise.resolve(undefined);

  let operation = operations.get(key);
  if (operation?.controller.signal.aborted) {
    operations.delete(key);
    operation = undefined;
  }
  if (!operation) {
    const controller = new AbortController();
    const created: InFlightOperation<T> = {
      controller,
      promise: Promise.resolve(undefined as T),
      subscribers: 0,
      settled: false,
    };
    created.promise = Promise.resolve()
      .then(() => run(controller.signal))
      .finally(() => {
        created.settled = true;
        if (operations.get(key) === created) operations.delete(key);
      });
    operation = created;
    operations.set(key, created);
  }

  operation.subscribers += 1;
  const subscribedOperation = operation;

  return new Promise<T | undefined>((resolve, reject) => {
    let finished = false;
    const finish = (complete: () => void) => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener('abort', onAbort);
      subscribedOperation.subscribers -= 1;
      if (
        subscribedOperation.subscribers === 0 &&
        !subscribedOperation.settled
      ) {
        subscribedOperation.controller.abort();
      }
      complete();
    };

    const onAbort = () => finish(() => resolve(undefined));
    signal?.addEventListener('abort', onAbort, { once: true });

    subscribedOperation.promise.then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );

    if (signal?.aborted) onAbort();
  });
}
