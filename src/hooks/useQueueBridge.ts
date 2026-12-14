import { useCallback, useRef, useState } from 'react';
import { createQueueManager } from '../services/queueManager';
import { getTrackKey, type CatalogTrack } from '../services/listenApi';

export function useQueueBridge(initialManual: CatalogTrack[] = []) {
  const [manager] = useState(() => {
    const instance = createQueueManager();
    if (initialManual.length > 0) instance.setManual(initialManual);
    return instance;
  });
  const [snapshot, setSnapshot] = useState(() => manager.snapshot());
  const currentTrackKeyRef = useRef<string | null>(null);
  const currentTrackOriginRef = useRef<'manual' | 'automatic' | 'direct' | 'unknown'>('unknown');

  const refresh = useCallback(() => {
    setSnapshot(manager.snapshot());
  }, [manager]);

  const logAutoMutation = useCallback((operation: string, reason: string, before: CatalogTrack[], after: CatalogTrack[]) => {
    const beforeKeys = new Set(before.map(getTrackKey));
    const afterKeys = new Set(after.map(getTrackKey));
    const affectedIds = [...new Set([...beforeKeys, ...afterKeys])]
      .filter((key) => beforeKeys.has(key) !== afterKeys.has(key));
    console.info('[Queue.auto] mutation', {
      operation,
      reason,
      beforeCount: before.length,
      afterCount: after.length,
      affectedIds,
      currentTrack: currentTrackKeyRef.current,
      currentTrackOrigin: currentTrackOriginRef.current,
    });
  }, []);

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
    const before = manager.snapshot().auto;
    manager.setAuto(tracks);
    logAutoMutation('setAuto', 'explicit-auto-queue-update', before, manager.snapshot().auto);
    refresh();
  }, [logAutoMutation, manager, refresh]);

  const clearAuto = useCallback((reason = 'explicit-clear') => {
    const before = manager.snapshot().auto;
    manager.clearAuto();
    logAutoMutation('clearAuto', reason, before, manager.snapshot().auto);
    refresh();
  }, [logAutoMutation, manager, refresh]);

  const removeAutoTrack = useCallback((track: CatalogTrack, reason = 'selected-automatic-track') => {
    const before = manager.snapshot().auto;
    const removed = manager.removeAutoTrack(track);
    const after = manager.snapshot().auto;
    logAutoMutation('removeAutoTrack', reason, before, after);
    refresh();
    return removed;
  }, [logAutoMutation, manager, refresh]);

  const consumeAuto = useCallback(() => {
    const before = manager.snapshot().auto;
    const item = manager.consumeAuto();
    logAutoMutation('consumeAuto', 'queue-consumption', before, manager.snapshot().auto);
    refresh();
    return item;
  }, [logAutoMutation, manager, refresh]);

  const consumeAutoExcluding = useCallback((excluded: ReadonlySet<string>) => {
    const before = manager.snapshot().auto;
    const item = manager.consumeAutoExcluding(excluded);
    logAutoMutation('consumeAutoExcluding', 'queue-consumption-with-exclusions', before, manager.snapshot().auto);
    refresh();
    return item;
  }, [logAutoMutation, manager, refresh]);

  const next = useCallback(() => {
    const before = manager.snapshot().auto;
    const item = manager.next();
    logAutoMutation('next', 'priority-queue-consumption', before, manager.snapshot().auto);
    refresh();
    return item;
  }, [logAutoMutation, manager, refresh]);

  const nextExcluding = useCallback((excluded: ReadonlySet<string>) => {
    const before = manager.snapshot().auto;
    const item = manager.nextExcluding(excluded);
    logAutoMutation('nextExcluding', 'priority-queue-consumption-with-exclusions', before, manager.snapshot().auto);
    refresh();
    return item;
  }, [logAutoMutation, manager, refresh]);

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
    currentTrackKeyRef.current = track ? getTrackKey(track) : null;
    manager.setCurrentTrack(track);
    refresh();
  }, [manager, refresh]);

  const setCurrentTrackOrigin = useCallback((origin: 'manual' | 'automatic' | 'direct') => {
    currentTrackOriginRef.current = origin;
  }, []);

  return {
    manager,
    manual: snapshot.manual,
    auto: snapshot.auto,
    refresh,
    setManual,
    addManual,
    addManualNext,
    removeManual,
    reorderManual,
    clearManual,
    setAuto,
    clearAuto,
    consumeAuto,
    consumeAutoExcluding,
    next,
    nextExcluding,
    nextManualExcluding,
    nextManualAfterCurrentExcluding,
    setCurrentTrack,
    setCurrentTrackOrigin,
    removeAutoTrack,
  };
}
