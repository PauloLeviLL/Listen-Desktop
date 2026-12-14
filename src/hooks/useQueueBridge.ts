import { useCallback, useState } from 'react';
import { createQueueManager } from '../services/queueManager';
import type { CatalogTrack } from '../services/listenApi';

export function useQueueBridge(initialManual: CatalogTrack[] = []) {
  const [manager] = useState(() => {
    const instance = createQueueManager();
    if (initialManual.length > 0) instance.setManual(initialManual);
    return instance;
  });
  const [snapshot, setSnapshot] = useState(() => manager.snapshot());

  const refresh = useCallback(() => {
    setSnapshot(manager.snapshot());
  }, [manager]);

  const setManual = useCallback((tracks: CatalogTrack[]) => {
    manager.setManual(tracks);
    refresh();
  }, [manager, refresh]);

  const addManual = useCallback((track: CatalogTrack) => {
    manager.addManual(track);
    refresh();
  }, [manager, refresh]);

  const addManualNext = useCallback((track: CatalogTrack) => {
    manager.addManualNext(track);
    refresh();
  }, [manager, refresh]);

  const removeManual = useCallback((index: number) => {
    manager.removeManual(index);
    refresh();
  }, [manager, refresh]);

  const reorderManual = useCallback((from: number, to: number) => {
    manager.reorderManual(from, to);
    refresh();
  }, [manager, refresh]);

  const clearManual = useCallback(() => {
    manager.clearManual();
    refresh();
  }, [manager, refresh]);

  const setAuto = useCallback((tracks: CatalogTrack[]) => {
    manager.setAuto(tracks);
    refresh();
  }, [manager, refresh]);

  const consumeAuto = useCallback(() => {
    const item = manager.consumeAuto();
    refresh();
    return item;
  }, [manager, refresh]);

  const next = useCallback(() => {
    const item = manager.next();
    refresh();
    return item;
  }, [manager, refresh]);

  const nextExcluding = useCallback((excluded: ReadonlySet<string>) => {
    const item = manager.nextExcluding(excluded);
    refresh();
    return item;
  }, [manager, refresh]);

  const nextManualExcluding = useCallback((excluded: ReadonlySet<string>) => {
    const item = manager.nextManualExcluding(excluded);
    refresh();
    return item;
  }, [manager, refresh]);

  const nextManualAfterCurrentExcluding = useCallback((excluded: ReadonlySet<string>, shuffle = false, repeatAll = false) => {
    const item = manager.nextManualAfterCurrentExcluding(excluded, shuffle, repeatAll);
    refresh();
    return item;
  }, [manager, refresh]);

  const setCurrentTrack = useCallback((track: CatalogTrack | null) => {
    manager.setCurrentTrack(track);
    refresh();
  }, [manager, refresh]);

  return {
    manager,
    manual: snapshot.manual,
    auto: snapshot.auto,
    setManual,
    addManual,
    addManualNext,
    removeManual,
    reorderManual,
    clearManual,
    setAuto,
    consumeAuto,
    next,
    nextExcluding,
    nextManualExcluding,
    nextManualAfterCurrentExcluding,
    setCurrentTrack,
  };
}
