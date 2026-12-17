import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const mediaStorage = await import('../src/services/mediaStorage.ts');
const { getPlaybackAudioObjectUrl, cacheAudioFromStream } = mediaStorage;
const { PlaybackManager } = await import('../src/services/playbackManager.ts');
const listenApi = await import('../src/services/listenApi.ts');
const { OfflineDownloadManager } = await import('../src/services/offlineDownloads.ts');
const { createSearchPerformanceTracker } = await import('../src/services/searchPerformance.ts');
const { buildAlbumsFromCandidates } = await import('../src/services/albumCatalog.ts');

const track = (id) => ({
  provider: 'youtube',
  externalId: id,
  title: `Track ${id}`,
  artist: 'Artist',
  album: 'Album',
  durationSeconds: 180,
  artworkUrl: null,
  streamUrl: `https://api.listen.test/api/catalog/stream/${id}`,
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('search completion is recorded once at the done event and visual timing is separate', () => {
  let now = 100;
  const events = [];
  const tracker = createSearchPerformanceTracker('test-correlation', 100, () => now, (name, durationMs, fields) => {
    events.push({ name, durationMs, fields });
  });

  now = 140;
  tracker.response('tracks', 4);
  now = 220;
  tracker.response('artists', 1);
  now = 225;
  tracker.firstVisualUpdate();
  tracker.firstVisualUpdate();
  now = 270;
  tracker.response('albums', 2);
  now = 450;
  tracker.complete();
  tracker.complete();
  now = 475;
  tracker.flowEnded();
  tracker.flowEnded();

  assert.deepEqual(events.map((event) => event.name), [
    'search_first_response',
    'search_artists_response',
    'search_first_visual_update',
    'search_albums_response',
    'search_done',
    'search_complete',
    'search_total',
  ]);
  assert.equal(events[0].durationMs, 40);
  assert.equal(events[2].durationMs, 125);
  assert.equal(events.at(-2).durationMs, 350);
  assert.equal(events.at(-1).durationMs, 375);
  assert.equal(events.at(-1).fields.correlationId, 'test-correlation');
});

function installBrowserMocks(fetchImpl) {
  const cacheItems = new Map();
  const storage = new Map();
  const fetchCalls = [];
  const createdObjectUrls = [];
  const revokedObjectUrls = [];
  const cache = {
    async match(key) {
      return cacheItems.get(key)?.clone();
    },
    async put(key, response) {
      cacheItems.set(key, response.clone());
    },
    async delete(key) {
      return cacheItems.delete(key);
    },
  };
  const previous = {
    window: globalThis.window,
    fetch: globalThis.fetch,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };

  globalThis.window = {
    caches: { open: async () => cache },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
    },
  };
  globalThis.fetch = async (...args) => {
    fetchCalls.push(args);
    return fetchImpl(...args);
  };
  URL.createObjectURL = (blob) => {
    const url = `blob:test-${createdObjectUrls.length + 1}`;
    createdObjectUrls.push({ url, blob });
    return url;
  };
  URL.revokeObjectURL = (url) => revokedObjectUrls.push(url);

  return {
    cacheItems,
    storage,
    fetchCalls,
    createdObjectUrls,
    revokedObjectUrls,
    restore() {
      globalThis.window = previous.window;
      globalThis.fetch = previous.fetch;
      URL.createObjectURL = previous.createObjectURL;
      URL.revokeObjectURL = previous.revokeObjectURL;
    },
  };
}

class FakeAudio {
  listeners = new Map();
  src = '';
  currentTime = 0;
  duration = 0;
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  error = null;
  pauseEventGate = null;
  playHandler = null;
  playedSources = [];
  loadedSources = [];

  addEventListener(name, listener) {
    const listeners = this.listeners.get(name) ?? new Set();
    listeners.add(listener);
    this.listeners.set(name, listeners);
  }

  removeEventListener(name, listener) {
    this.listeners.get(name)?.delete(listener);
  }

  dispatch(name) {
    for (const listener of this.listeners.get(name) ?? []) listener();
  }

  pause() {
    const wasPaused = this.paused;
    this.paused = true;
    if (!wasPaused) {
      const gate = this.pauseEventGate;
      this.pauseEventGate = null;
      if (gate) {
        void gate.promise.then(() => this.dispatch('pause'));
      } else {
        this.dispatch('pause');
      }
    }
  }

  load() {
    this.loadedSources.push(this.src);
    this.error = null;
  }

  async play() {
    this.paused = false;
    this.playedSources.push(this.src);
    if (this.playHandler) {
      await this.playHandler(this);
      return;
    }
    this.dispatch('play');
  }

  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
}

function createControlledEmbedAdapter(stopGate, onStopRequested = () => {}) {
  let activeTrack = null;
  let pendingStop = null;
  const loadedTracks = [];
  const adapter = {
    loadTrack(targetTrack) {
      activeTrack = targetTrack;
      loadedTracks.push(targetTrack);
      return true;
    },
    play() {},
    pause() {},
    seek() {},
    stop() {
      if (pendingStop) return pendingStop;
      if (!activeTrack) return Promise.resolve();
      activeTrack = null;
      if (!stopGate) return Promise.resolve();
      onStopRequested();
      pendingStop = stopGate.promise.finally(() => {
        pendingStop = null;
      });
      return pendingStop;
    },
    setVolume() {},
  };
  return { adapter, loadedTracks };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForEntry(manager, key) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const entry = manager.getSnapshot().trackEntries[key];
    if (entry && ['completed', 'error', 'cancelled'].includes(entry.status)) return entry;
    await delay(2);
  }
  throw new Error(`Download entry ${key} did not reach a terminal state`);
}

async function runManagerDownload({ track: targetTrack, availability, invoke, fetchImpl }) {
  const browser = installBrowserMocks(
    fetchImpl ?? (async () => Response.json(availability, { status: 200 })),
  );
  const manager = new OfflineDownloadManager();
  try {
    await manager.initialize();
    window.__TAURI_INTERNALS__ = { invoke };
    manager.enqueueStandaloneTrack(targetTrack, true);
    const key = listenApi.getTrackKey(targetTrack);
    return { manager, browser, key, entry: await waitForEntry(manager, key) };
  } catch (error) {
    manager.dispose();
    browser.restore();
    throw error;
  }
}

const audioResponse = () => new Response(new Blob([new Uint8Array(4096)], { type: 'audio/mpeg' }));

test('coalesces two simultaneous cache requests for the same track', async () => {
  const gate = deferred();
  const browser = installBrowserMocks(() => gate.promise);
  try {
    const first = cacheAudioFromStream(track('same'));
    const second = cacheAudioFromStream(track('same'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(browser.fetchCalls.length, 1);
    gate.resolve(audioResponse());
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.equal(browser.cacheItems.size, 1);
    assert.equal(browser.createdObjectUrls.length, 0);
  } finally {
    browser.restore();
  }
});

test('runs cache requests for different tracks concurrently and preserves both metadata entries', async () => {
  const gates = new Map();
  const browser = installBrowserMocks((url) => {
    const id = new URL(url).pathname.split('/').at(-1);
    const gate = deferred();
    gates.set(id, gate);
    return gate.promise;
  });
  try {
    const first = cacheAudioFromStream(track('one'));
    const second = cacheAudioFromStream(track('two'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(browser.fetchCalls.length, 2);
    gates.get('one').resolve(audioResponse());
    gates.get('two').resolve(audioResponse());
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.equal(browser.cacheItems.size, 2);
    const metadata = JSON.parse(browser.storage.get('listen.audio.cache.meta.v1'));
    assert.ok(metadata['youtube:one']);
    assert.ok(metadata['youtube:two']);
  } finally {
    browser.restore();
  }
});

test('cache network failure resolves as a miss and does not create an object URL', async () => {
  const browser = installBrowserMocks(async () => {
    throw new TypeError('network offline');
  });
  try {
    assert.equal(await cacheAudioFromStream(track('offline-network')), false);
    assert.equal(browser.cacheItems.size, 0);
    assert.equal(browser.createdObjectUrls.length, 0);
  } finally {
    browser.restore();
  }
});

test('aborting one track cache does not block caching the replacement track', async () => {
  const oldGate = deferred();
  const browser = installBrowserMocks((url, options) => {
    if (new URL(url).pathname.endsWith('/old')) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        oldGate.promise.then(resolve, reject);
      });
    }
    return Promise.resolve(audioResponse());
  });
  try {
    const controller = new AbortController();
    const oldCache = cacheAudioFromStream(track('old'), undefined, controller.signal);
    await new Promise((resolve) => setImmediate(resolve));
    const replacementCache = cacheAudioFromStream(track('replacement'));
    controller.abort();
    assert.equal(await oldCache, false);
    assert.equal(await replacementCache, true);
    assert.equal(browser.cacheItems.size, 1);
  } finally {
    browser.restore();
  }
});

test('cancelling one deduplicated caller leaves the other caller in flight', async () => {
  const gate = deferred();
  const browser = installBrowserMocks(() => gate.promise);
  try {
    const controller = new AbortController();
    const cancelledCaller = cacheAudioFromStream(track('shared-cancel'), undefined, controller.signal);
    const remainingCaller = cacheAudioFromStream(track('shared-cancel'));
    await new Promise((resolve) => setImmediate(resolve));
    controller.abort();
    assert.equal(await cancelledCaller, false);
    assert.equal(browser.fetchCalls.length, 1);

    gate.resolve(audioResponse());
    assert.equal(await remainingCaller, true);
    assert.equal(browser.cacheItems.size, 1);
  } finally {
    browser.restore();
  }
});

test('remote playback remains uncached until the non-blocking cache operation completes', async () => {
  const gate = deferred();
  const browser = installBrowserMocks(() => gate.promise);
  try {
    const remoteTrack = track('remote');
    assert.equal(await getPlaybackAudioObjectUrl(remoteTrack), null);
    const backgroundCache = cacheAudioFromStream(remoteTrack);
    await new Promise((resolve) => setImmediate(resolve));
    gate.resolve(audioResponse());
    assert.equal(await backgroundCache, true);
    assert.equal(await cacheAudioFromStream(remoteTrack), true);
    assert.equal(browser.fetchCalls.length, 1);
    const playbackSource = await getPlaybackAudioObjectUrl(remoteTrack);
    assert.equal(playbackSource?.fromLocalDisk, false);
    assert.equal(playbackSource?.url, 'blob:test-1');
  } finally {
    browser.restore();
  }
});

test('offline local blob playback reuses its owned URL without revoking it', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('local playback must not fetch');
  });
  try {
    const localTrack = { ...track('local'), isLocal: true, streamUrl: 'blob:owned-by-playback' };
    const playbackSource = await getPlaybackAudioObjectUrl(localTrack);
    assert.deepEqual(playbackSource, { url: 'blob:owned-by-playback', fromLocalDisk: true });
    assert.equal(browser.fetchCalls.length, 0);
    assert.equal(browser.revokedObjectUrls.length, 0);
  } finally {
    browser.restore();
  }
});

test('downloaded Tauri audio still resolves to an offline playback object URL', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('downloaded offline playback must not fetch');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const offlineTrack = track('downloaded-offline');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      available: true,
      modality: 'LICENSED STREAM',
      streamUrl: 'https://licensed.listen.test/playing-before-offline',
    }),
  });
  const playingBeforeOffline = track('playing-before-offline');
  browser.storage.set('listen.audio.downloads.v1', JSON.stringify({
    'youtube:downloaded-offline': {
      key: 'youtube:downloaded-offline',
      provider: offlineTrack.provider,
      externalId: offlineTrack.externalId,
      title: offlineTrack.title,
      artist: offlineTrack.artist,
      album: offlineTrack.album,
      durationSeconds: offlineTrack.durationSeconds,
      fileName: 'offline.mp3',
      localPath: 'C:/Listen/downloads/offline.mp3',
      sizeBytes: 4096,
      downloadedAt: 1,
      validated: true,
    },
  }));
  try {
    await manager.playTrack(playingBeforeOffline);
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getAudioElement().paused, false);

    window.__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        assert.equal(command, 'read_downloaded_track_bytes');
        return new Array(4096).fill(1);
      },
    };
    await manager.playTrack(offlineTrack);
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getSnapshot().modality, 'LOCAL');
    assert.equal(manager.getSnapshot().fromLocalDisk, true);
    assert.equal(manager.getAudioElement().src, 'blob:test-1');
    assert.equal(browser.fetchCalls.length, 0);
  } finally {
    manager.dispose();
    await delay(300);
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('remote playback starts from its stream without waiting for a cache download', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('remote playback must use the audio stream directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('direct-stream');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async () => ({
      provider: remoteTrack.provider,
      externalId: remoteTrack.externalId,
      modality: 'LICENSED STREAM',
      streamUrl: 'https://cdn.listen.test/audio/direct-stream',
    }),
  });
  try {
    await manager.playTrack(remoteTrack);
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getAudioElement().src, 'https://cdn.listen.test/audio/direct-stream');
    assert.equal(browser.fetchCalls.length, 0);
  } finally {
    manager.dispose();
    await delay(300);
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('session restoration keeps local audio available without a remote resolver', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('local session restoration must not fetch remote audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const localTrack = { ...track('session-local'), isLocal: true, streamUrl: 'blob:session-local' };
  const manager = new PlaybackManager();
  try {
    await manager.prepareSessionTrack(localTrack, 23);

    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(manager.getSnapshot().modality, 'LOCAL');
    assert.equal(manager.getAudioElement().src, 'blob:session-local');
    assert.equal(manager.getAudioElement().currentTime, 23);
    assert.deepEqual(manager.getAudioElement().playedSources, []);
  } finally {
    manager.dispose();
    await delay(300);
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('session restoration publishes a new track only after the previous embed confirms stop', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('session preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const restoredTrack = track('session-restored');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(stopGate, () => stopRequested.resolve());
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => target.externalId === firstTrack.externalId
      ? { provider: target.provider, externalId: target.externalId, modality: 'YOUTUBE EMBED', embedVideoId: target.externalId }
      : {
          provider: target.provider,
          externalId: target.externalId,
          available: true,
          modality: 'LICENSED STREAM',
          streamUrl: `https://licensed.listen.test/${target.externalId}`,
        },
  });
  manager.setYouTubeEmbedAdapter(adapter);
  const snapshots = [];
  manager.subscribe((snapshot) => snapshots.push(snapshot));
  try {
    await manager.playTrack(firstTrack);
    const restoration = manager.prepareSessionTrack(restoredTrack, 32);
    await stopRequested.promise;

    assert.equal(manager.getSnapshot().track.externalId, firstTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'resolving');
    assert.equal(snapshots.some((snapshot) => snapshot.track?.externalId === restoredTrack.externalId), false);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);

    stopGate.resolve();
    await restoration;
    assert.equal(manager.getSnapshot().track.externalId, restoredTrack.externalId);
    assert.equal(manager.getSnapshot().currentTime, 32);
    assert.equal(manager.getSnapshot().state, 'paused');
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('failed session stop preserves the previous snapshot and never starts the requested restoration', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('session preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const restoredTrack = track('session-stop-failed');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(stopGate, () => stopRequested.resolve());
  const errors = [];
  const manager = new PlaybackManager({
    onError: (message, target) => errors.push({ message, target }),
    resolveRemotePlayback: async (target) => target.externalId === firstTrack.externalId
      ? { provider: target.provider, externalId: target.externalId, modality: 'YOUTUBE EMBED', embedVideoId: target.externalId }
      : {
          provider: target.provider,
          externalId: target.externalId,
          available: true,
          modality: 'LICENSED STREAM',
          streamUrl: `https://licensed.listen.test/${target.externalId}`,
        },
  });
  manager.setYouTubeEmbedAdapter(adapter);
  try {
    await manager.playTrack(firstTrack);
    const restoration = manager.prepareSessionTrack(restoredTrack, 44);
    await stopRequested.promise;
    stopGate.reject(new Error('stop confirmation timed out'));
    await restoration;

    assert.equal(manager.getSnapshot().track.externalId, firstTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /confirmar a parada/i);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);
    assert.equal(errors.at(-1).target.externalId, restoredTrack.externalId);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('resume after failed session stop ends in error when the adapter has no active player', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('resume must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const previousTrack = track('abcdefghijk');
  const restoreTrack = track('session-after-stop-failure');
  let manager;
  let activeEmbedTrack = null;
  let playCalls = 0;
  const loadedTracks = [];
  const adapter = {
    loadTrack: async (target, autoplay) => {
      activeEmbedTrack = target;
      loadedTracks.push({ target, autoplay });
      if (autoplay) manager.notifyEmbedPlay(target);
      return true;
    },
    play: () => {
      playCalls += 1;
      if (!activeEmbedTrack) return false;
      manager.notifyEmbedPlay(activeEmbedTrack);
      return true;
    },
    pause() {},
    seek() {},
    stop: () => {
      if (!activeEmbedTrack) return Promise.resolve();
      activeEmbedTrack = null;
      return Promise.reject(new Error('stop confirmation timed out'));
    },
    setVolume() {},
  };
  manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  try {
    await manager.playTrack(previousTrack);
    const restored = manager.prepareSessionTrack(restoreTrack, 46);
    await restored;

    assert.equal(manager.getSnapshot().track.externalId, previousTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.equal(manager.getSnapshot().modality, 'YOUTUBE EMBED');
    assert.deepEqual(loadedTracks.map(({ target }) => target.externalId), [previousTrack.externalId]);

    await manager.togglePlayPause();
    assert.equal(playCalls, 1);
    assert.equal(manager.getSnapshot().track.externalId, previousTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /não está disponível para retomar/i);
    assert.equal(loadedTracks.length, 1);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('YouTube adapter resumes normally when the active embed remains healthy', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('embed resume must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const currentTrack = track('abcdefghijk');
  let manager;
  let activeEmbedTrack = null;
  let playCalls = 0;
  const adapter = {
    loadTrack: async (target, autoplay) => {
      activeEmbedTrack = target;
      if (autoplay) manager.notifyEmbedPlay(target);
      return true;
    },
    play: () => {
      if (!activeEmbedTrack) return false;
      playCalls += 1;
      manager.notifyEmbedPlay(activeEmbedTrack);
      return true;
    },
    pause: () => manager.notifyEmbedPause(14, activeEmbedTrack),
    seek() {},
    stop: () => {
      activeEmbedTrack = null;
    },
    setVolume() {},
  };
  manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  try {
    await manager.playTrack(currentTrack);
    assert.equal(manager.getSnapshot().state, 'playing');

    await manager.togglePlayPause();
    assert.equal(manager.getSnapshot().state, 'paused');
    await manager.togglePlayPause();

    assert.equal(playCalls, 1);
    assert.equal(manager.getSnapshot().track.externalId, currentTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'playing');
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a blocked YouTube resume leaves PlaybackManager in a concrete error state', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('YouTube playback must not request a direct stream');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const currentTrack = track('abcdefghijk');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter({
    loadTrack: async () => true,
    play: async () => { throw new Error('O navegador bloqueou o início da reprodução do YouTube.'); },
    pause() {}, seek() {}, stop() {}, setVolume() {},
  });
  try {
    await manager.playTrack(currentTrack);
    assert.equal(manager.getSnapshot().state, 'loading');
    await manager.togglePlayPause();
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /bloqueou o início/i);
    assert.equal(manager.getSnapshot().track.externalId, currentTrack.externalId);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a newer session restoration supersedes an older one while both wait for the embed stop', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('session preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const olderRestore = track('session-older');
  const newerRestore = track('session-newer');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(stopGate, () => stopRequested.resolve());
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => target.externalId === firstTrack.externalId
      ? { provider: target.provider, externalId: target.externalId, modality: 'YOUTUBE EMBED', embedVideoId: target.externalId }
      : {
          provider: target.provider,
          externalId: target.externalId,
          available: true,
          modality: 'LICENSED STREAM',
          streamUrl: `https://licensed.listen.test/${target.externalId}`,
        },
  });
  manager.setYouTubeEmbedAdapter(adapter);
  const snapshots = [];
  manager.subscribe((snapshot) => snapshots.push(snapshot));
  try {
    await manager.playTrack(firstTrack);
    const oldOperation = manager.prepareSessionTrack(olderRestore, 18);
    await stopRequested.promise;
    const newOperation = manager.prepareSessionTrack(newerRestore, 39);
    stopGate.resolve();
    await Promise.all([oldOperation, newOperation]);

    assert.equal(manager.getSnapshot().track.externalId, newerRestore.externalId);
    assert.equal(manager.getSnapshot().currentTime, 39);
    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(snapshots.some((snapshot) => snapshot.track?.externalId === olderRestore.externalId), false);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('session restoration loads only the resolved licensed URL and remains paused', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('session source preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('session-licensed');
  const resolvedUrl = 'https://licensed.listen.test/session-audio';
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      available: true,
      modality: 'LICENSED STREAM',
      streamUrl: resolvedUrl,
    }),
  });
  try {
    await manager.prepareSessionTrack(remoteTrack, 41);

    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(manager.getSnapshot().modality, 'LICENSED STREAM');
    assert.equal(manager.getSnapshot().currentTime, 41);
    assert.equal(manager.getAudioElement().src, resolvedUrl);
    assert.deepEqual(manager.getAudioElement().loadedSources, [resolvedUrl]);
    assert.deepEqual(manager.getAudioElement().playedSources, []);
  } finally {
    manager.dispose();
    await delay(300);
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('session restoration cues YouTube Embed without autoplay and preserves its position', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('Embed session preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('abcdefghijk');
  const loads = [];
  const plays = [];
  const seeks = [];
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter({
    loadTrack: async (target, autoplay, startSeconds) => { loads.push({ target, autoplay, startSeconds }); return true; },
    play: () => plays.push(true),
    pause() {},
    seek: (seconds) => seeks.push(seconds),
    stop() {},
    setVolume() {},
  });
  try {
    await manager.prepareSessionTrack(remoteTrack, 57);

    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(manager.getSnapshot().modality, 'YOUTUBE EMBED');
    assert.equal(manager.getSnapshot().sourceUrl, 'https://www.youtube-nocookie.com/embed/abcdefghijk');
    assert.equal(manager.getSnapshot().currentTime, 57);
    assert.deepEqual(loads.map(({ autoplay }) => autoplay), [false]);
    assert.deepEqual(loads.map(({ startSeconds }) => startSeconds), [57]);
    assert.deepEqual(plays, []);
    assert.deepEqual(seeks, []);
    assert.deepEqual(manager.getAudioElement().playedSources, []);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('session restoration does not load a URL when resolution is unavailable, null, or fails', async (t) => {
  for (const outcome of ['unavailable', 'null', 'error']) {
    await t.test(outcome, async () => {
      const browser = installBrowserMocks(async () => {
        throw new Error('session restoration must not fetch audio');
      });
      const previousAudio = globalThis.Audio;
      globalThis.Audio = FakeAudio;
      const remoteTrack = {
        ...track(`session-${outcome}`),
        streamUrl: `https://untrusted.example/${outcome}`,
      };
      const manager = new PlaybackManager({
        resolveRemotePlayback: async () => {
          if (outcome === 'null') return null;
          if (outcome === 'error') throw new Error('resolver failed');
          return {
            provider: remoteTrack.provider,
            externalId: remoteTrack.externalId,
            available: false,
            modality: 'UNAVAILABLE',
            streamUrl: 'https://untrusted.example/resolution-payload',
            reason: 'Fonte indisponível',
          };
        },
      });
      try {
        await manager.prepareSessionTrack(remoteTrack, 18);

        assert.equal(manager.getAudioElement().src, '');
        assert.equal(manager.getAudioElement().playedSources.includes(remoteTrack.streamUrl), false);
        assert.equal(manager.getSnapshot().state, outcome === 'error' ? 'error' : 'unavailable');
        assert.notEqual(manager.getSnapshot().modality, 'LICENSED STREAM');
      } finally {
        manager.dispose();
        globalThis.Audio = previousAudio;
        browser.restore();
      }
    });
  }
});

test('session restoration without a resolver rejects internal and external stream URLs', async (t) => {
  for (const [label, streamUrl] of [
    ['internal catalog URL', 'https://api.listen.test/api/catalog/stream/abcdefghijk'],
    ['external URL', 'https://untrusted.example/audio.mp3'],
  ]) {
    await t.test(label, async () => {
      const browser = installBrowserMocks(async () => {
        throw new Error('unresolved session source must not fetch');
      });
      const previousAudio = globalThis.Audio;
      globalThis.Audio = FakeAudio;
      const manager = new PlaybackManager();
      try {
        await manager.prepareSessionTrack({ ...track('abcdefghijk'), streamUrl });

        assert.equal(manager.getAudioElement().src, '');
        assert.deepEqual(manager.getAudioElement().playedSources, []);
        assert.equal(manager.getSnapshot().state, 'unavailable');
        assert.equal(manager.getSnapshot().modality, 'UNAVAILABLE');
      } finally {
        manager.dispose();
        globalThis.Audio = previousAudio;
        browser.restore();
      }
    });
  }
});

test('late session resolution cannot replace a newer prepared session', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('session source preparation must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('session-stale-first');
  const nextTrack = track('session-stale-next');
  const firstResolution = deferred();
  const firstStarted = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: (target) => {
      if (target.externalId === firstTrack.externalId) {
        firstStarted.resolve();
        return firstResolution.promise;
      }
      return Promise.resolve({
        provider: target.provider,
        externalId: target.externalId,
        available: true,
        modality: 'LICENSED STREAM',
        streamUrl: 'https://licensed.listen.test/new-session',
      });
    },
  });
  try {
    const firstPreparing = manager.prepareSessionTrack(firstTrack, 12);
    await firstStarted.promise;
    await manager.prepareSessionTrack(nextTrack, 34);
    firstResolution.resolve({
      provider: firstTrack.provider,
      externalId: firstTrack.externalId,
      available: true,
      modality: 'LICENSED STREAM',
      streamUrl: 'https://licensed.listen.test/stale-session',
    });
    await firstPreparing;

    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(manager.getSnapshot().currentTime, 34);
    assert.equal(manager.getAudioElement().src, 'https://licensed.listen.test/new-session');
    assert.equal(manager.getAudioElement().loadedSources.includes('https://licensed.listen.test/stale-session'), false);
  } finally {
    firstResolution.resolve(null);
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('playTrack without a resolver rejects internal and external URLs while local files still play', async (t) => {
  for (const [label, streamUrl] of [
    ['internal catalog URL', 'https://api.listen.test/api/catalog/stream/abcdefghijk'],
    ['external URL', 'https://untrusted.example/audio.mp3'],
  ]) {
    await t.test(label, async () => {
      const browser = installBrowserMocks(async () => {
        throw new Error('unresolved remote playback must not fetch audio');
      });
      const previousAudio = globalThis.Audio;
      globalThis.Audio = FakeAudio;
      const manager = new PlaybackManager();
      try {
        await manager.playTrack({ ...track('abcdefghijk'), streamUrl });

        assert.equal(manager.getSnapshot().state, 'unavailable');
        assert.equal(manager.getSnapshot().modality, 'UNAVAILABLE');
        assert.equal(manager.getAudioElement().src, '');
        assert.deepEqual(manager.getAudioElement().playedSources, []);
      } finally {
        manager.dispose();
        globalThis.Audio = previousAudio;
        browser.restore();
      }
    });
  }

  await t.test('local blob remains playable', async () => {
    const browser = installBrowserMocks(async () => {
      throw new Error('local playback must not fetch');
    });
    const previousAudio = globalThis.Audio;
    globalThis.Audio = FakeAudio;
    const manager = new PlaybackManager();
    try {
      await manager.playTrack({ ...track('local-without-resolver'), isLocal: true, streamUrl: 'blob:local-track' });

      assert.equal(manager.getSnapshot().state, 'playing');
      assert.equal(manager.getSnapshot().modality, 'LOCAL');
      assert.deepEqual(manager.getAudioElement().playedSources, ['blob:local-track']);
    } finally {
      manager.dispose();
      await delay(300);
      globalThis.Audio = previousAudio;
      browser.restore();
    }
  });
});

test('playTrack with UNAVAILABLE resolution does not fall back to the track URL', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('unavailable resolution must not fetch audio');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('unavailable-with-url');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      available: false,
      modality: 'UNAVAILABLE',
      reason: 'Fonte indisponível',
    }),
  });
  try {
    await manager.playTrack(remoteTrack);

    assert.equal(manager.getSnapshot().state, 'unavailable');
    assert.equal(manager.getAudioElement().src, '');
    assert.deepEqual(manager.getAudioElement().playedSources, []);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('checkAvailability requires remote confirmation instead of trusting streamUrl', async (t) => {
  const browser = installBrowserMocks(async () => {
    throw new Error('availability checks must not fetch track.streamUrl');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  try {
    const remoteTrack = track('availability-no-resolver');
    const managerWithoutResolver = new PlaybackManager();
    const unavailable = await managerWithoutResolver.checkAvailability(remoteTrack);
    assert.equal(unavailable.available, false);
    assert.equal(unavailable.modality, 'UNAVAILABLE');

    const apiUnavailable = new PlaybackManager({
      checkRemoteAvailability: async (target) => ({
        provider: target.provider,
        externalId: target.externalId,
        available: false,
        modality: 'UNAVAILABLE',
        reason: 'A API recusou a fonte',
      }),
    });
    const apiResult = await apiUnavailable.checkAvailability(remoteTrack);
    assert.equal(apiResult.available, false);
    assert.equal(apiResult.modality, 'UNAVAILABLE');
    assert.equal(apiResult.reason, 'A API recusou a fonte');

    for (const modality of ['LICENSED STREAM', 'YOUTUBE EMBED', 'UNAVAILABLE']) {
      const manager = new PlaybackManager({
        checkRemoteAvailability: async (target) => ({
          provider: target.provider,
          externalId: target.externalId,
          available: modality !== 'UNAVAILABLE',
          modality,
        }),
      });
      const result = await manager.checkAvailability(remoteTrack);
      assert.equal(result.modality, modality);
      assert.equal(result.available, modality !== 'UNAVAILABLE');
      manager.dispose();
    }
    managerWithoutResolver.dispose();
    apiUnavailable.dispose();
  } finally {
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('licensed stream retry reports the missing authorized renewal path without replaying a stale URL', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = {
    ...track('manual-refresh'),
    streamUrl: 'https://cdn.listen.test/stale-track-url',
  };
  const resolverCalls = [];
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target, signal) => {
      resolverCalls.push({ target, signal });
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: resolverCalls.length === 1
          ? 'https://cdn.listen.test/initial-resolved-url'
          : 'https://cdn.listen.test/should-not-be-used',
      };
    },
  });
  const audio = manager.getAudioElement();
  try {
    await manager.playTrack(remoteTrack);
    audio.currentTime = 37;
    audio.error = { code: 2 };
    await manager.togglePlayPause();

    assert.equal(resolverCalls.length, 1);
    assert.equal(resolverCalls[0].signal.aborted, false);
    assert.deepEqual(audio.playedSources, ['https://cdn.listen.test/initial-resolved-url']);
    assert.equal(audio.playedSources.includes(remoteTrack.streamUrl), false);
    assert.equal(audio.src, 'https://cdn.listen.test/initial-resolved-url');
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /mecanismo autorizado para renovar/i);
    assert.equal(manager.getSnapshot().currentTime, 37);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('playback resolver cache reuses the resolution without changing the source URL contract', async () => {
  listenApi.clearApiCache();
  const requests = [];
  const browser = installBrowserMocks(async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json({
      provider: 'youtube',
      externalId: 'resolver-force-refresh',
      available: true,
      modality: 'LICENSED STREAM',
      streamUrl: `https://cdn.listen.test/resolved-${requests.length}`,
      expiresAtUtc: null,
    });
  });
  const remoteTrack = {
    ...track('resolver-force-refresh'),
    streamUrl: 'https://cdn.listen.test/stale-input-url',
  };
  try {
    const initial = await listenApi.resolveTrackPlayback(remoteTrack);
    const cached = await listenApi.resolveTrackPlayback(remoteTrack);

    assert.equal(requests.length, 1);
    assert.equal(requests[0].streamUrl, remoteTrack.streamUrl);
    assert.equal(initial.streamUrl, 'https://cdn.listen.test/resolved-1');
    assert.equal(cached.streamUrl, 'https://cdn.listen.test/resolved-1');
  } finally {
    listenApi.clearApiCache();
    browser.restore();
  }
});

test('expired playback resolution is not returned from the resolver cache', async () => {
  listenApi.clearApiCache();
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  let requests = 0;
  const browser = installBrowserMocks(async () => {
    requests += 1;
    return Response.json(requests === 1
      ? {
          provider: 'youtube',
          externalId: 'expires-in-cache',
          available: true,
          modality: 'LICENSED STREAM',
          streamUrl: 'https://cdn.listen.test/expired',
          expiresAtUtc: new Date(now + 1000).toISOString(),
        }
      : {
          provider: 'youtube',
          externalId: 'expires-in-cache',
          available: true,
          modality: 'LICENSED STREAM',
          streamUrl: 'https://cdn.listen.test/refreshed-after-expiry',
          expiresAtUtc: new Date(now + 60_000).toISOString(),
        });
  });
  const remoteTrack = track('expires-in-cache');
  try {
    const initial = await listenApi.resolveTrackPlayback(remoteTrack);
    now += 1500;
    const refreshed = await listenApi.resolveTrackPlayback(remoteTrack);

    assert.equal(initial.streamUrl, 'https://cdn.listen.test/expired');
    assert.equal(requests, 2);
    assert.equal(refreshed.streamUrl, 'https://cdn.listen.test/refreshed-after-expiry');
  } finally {
    Date.now = realNow;
    listenApi.clearApiCache();
    browser.restore();
  }
});

test('licensed-stream retry does not change modality to YouTube Embed or resolve again', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('abcdefghijk');
  const loadedTracks = [];
  const embedAdapter = {
    loadTrack: async (target) => { loadedTracks.push(target); return true; },
    play() {}, pause() {}, seek() {}, stop() {}, setVolume() {},
  };
  let resolverCalls = 0;
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      resolverCalls += 1;
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: 'https://cdn.listen.test/first-attempt',
      };
    },
  });
  manager.setYouTubeEmbedAdapter(embedAdapter);
  try {
    await manager.playTrack(remoteTrack);
    manager.getAudioElement().error = { code: 2 };
    await manager.togglePlayPause();

    assert.equal(resolverCalls, 1);
    assert.equal(manager.getSnapshot().modality, 'LICENSED STREAM');
    assert.match(manager.getSnapshot().errorMessage, /mecanismo autorizado para renovar/i);
    assert.deepEqual(loadedTracks, []);
    assert.equal(manager.getAudioElement().playedSources.length, 1);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('YouTube Embed retry stays on the embed adapter without resolving an audio stream', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('Embed playback should not fetch an audio stream');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('abcdefghijk');
  let resolverCalls = 0;
  let embedPlayCalls = 0;
  let manager;
  const embedAdapter = {
    loadTrack: async () => true,
    play: async () => {
      embedPlayCalls += 1;
      manager.notifyEmbedPlay(remoteTrack);
    },
    pause() {}, seek() {}, stop() {}, setVolume() {},
  };
  manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      resolverCalls += 1;
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'YOUTUBE EMBED',
        embedVideoId: target.externalId,
      };
    },
  });
  manager.setYouTubeEmbedAdapter(embedAdapter);
  try {
    await manager.playTrack(remoteTrack);
    manager.notifyEmbedFailure('Embed playback failed', remoteTrack, 'error');
    await manager.togglePlayPause();

    assert.equal(resolverCalls, 1);
    assert.equal(embedPlayCalls, 1);
    assert.equal(manager.getSnapshot().modality, 'YOUTUBE EMBED');
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.deepEqual(manager.getAudioElement().playedSources, []);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a delayed toggle play rejection cannot mark a newer track as failed', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('toggle-race-first');
  const nextTrack = track('toggle-race-next');
  const playStarted = deferred();
  const delayedPlay = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'LICENSED STREAM',
      streamUrl: `https://cdn.listen.test/${target.externalId}`,
    }),
  });
  const audio = manager.getAudioElement();
  let togglePlayCalls = 0;
  try {
    await manager.playTrack(firstTrack);
    await manager.togglePlayPause();
    audio.playHandler = (target) => {
      togglePlayCalls += 1;
      if (togglePlayCalls === 1) {
        playStarted.resolve();
        return delayedPlay.promise;
      }
      target.dispatch('play');
      return Promise.resolve();
    };
    const toggling = manager.togglePlayPause();
    await playStarted.promise;

    await manager.playTrack(nextTrack);
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'playing');

    delayedPlay.reject(new Error('late aborted play'));
    await toggling;
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getSnapshot().errorMessage, null);
  } finally {
    delayedPlay.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a licensed stream manual retry does not start a stale resolver operation', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const retriedTrack = track('pending-manual-retry');
  const nextTrack = track('selected-after-renewal-rejection');
  let resolverCalls = 0;
  const manager = new PlaybackManager({
    resolveRemotePlayback: (target) => {
      resolverCalls += 1;
      return Promise.resolve({
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}`,
      });
    },
  });
  try {
    await manager.playTrack(retriedTrack);
    manager.getAudioElement().error = { code: 2 };
    await manager.togglePlayPause();
    assert.equal(resolverCalls, 1);

    await manager.playTrack(nextTrack);
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getAudioElement().src, `https://cdn.listen.test/${nextTrack.externalId}`);
    assert.equal(manager.getSnapshot().state, 'playing');

    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getAudioElement().src, `https://cdn.listen.test/${nextTrack.externalId}`);
    assert.equal(manager.getSnapshot().state, 'playing');
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('licensed stream playback failure does not automatically re-resolve an expired URL', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('retry-does-not-loop');
  let resolverCalls = 0;
  let playCalls = 0;
  const firstPlay = deferred();
  const firstPlayStarted = deferred();
  const failureReported = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      resolverCalls += 1;
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}?attempt=${resolverCalls}`,
      };
    },
  });
  manager.subscribe((snapshot) => { if (snapshot.state === 'error') failureReported.resolve(); });
  const audio = manager.getAudioElement();
  audio.playHandler = () => {
    playCalls += 1;
    if (playCalls === 1) {
      firstPlayStarted.resolve();
      return firstPlay.promise;
    }
    return Promise.reject(new Error('second stream failed'));
  };
  try {
    const initial = manager.playTrack(remoteTrack);
    await firstPlayStarted.promise;
    firstPlay.reject(new Error('first stream failed'));
    await initial;
    await failureReported.promise;

    assert.equal(resolverCalls, 1);
    assert.equal(playCalls, 1);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /mecanismo autorizado para renovar/i);
  } finally {
    firstPlay.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('normal play and pause continue to use the loaded source without re-resolving', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('normal-toggle');
  let resolverCalls = 0;
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      resolverCalls += 1;
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}`,
      };
    },
  });
  try {
    await manager.playTrack(remoteTrack);
    const audio = manager.getAudioElement();
    await manager.togglePlayPause();
    assert.equal(manager.getSnapshot().state, 'paused');
    await manager.togglePlayPause();

    assert.equal(resolverCalls, 1);
    assert.equal(audio.src, `https://cdn.listen.test/${remoteTrack.externalId}`);
    assert.equal(manager.getSnapshot().state, 'playing');
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('audio error event and play rejection report one renewal failure without re-resolution', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const remoteTrack = track('automatic-retry-once');
  const firstPlay = deferred();
  const initialPlayStarted = deferred();
  let resolverCalls = 0;
  let playCalls = 0;
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      resolverCalls += 1;
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}?attempt=${resolverCalls}`,
      };
    },
  });
  const audio = manager.getAudioElement();
  audio.playHandler = () => {
    playCalls += 1;
    if (playCalls === 1) {
      initialPlayStarted.resolve();
      return firstPlay.promise;
    }
    throw new Error('audio start rejected');
  };
  try {
    const initial = manager.playTrack(remoteTrack);
    await initialPlayStarted.promise;
    audio.error = { code: 2 };
    audio.dispatch('error');
    assert.equal(resolverCalls, 1);

    firstPlay.reject(new Error('stream failed'));
    await initial;
    assert.equal(resolverCalls, 1);
    assert.equal(playCalls, 1);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /mecanismo autorizado para renovar/i);
  } finally {
    firstPlay.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('switching tracks pauses the previous audio before the new remote resolution completes', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('switch-first');
  const nextTrack = track('switch-next');
  const resolutionStarted = deferred();
  const pendingResolution = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: (target) => {
      if (target.externalId === nextTrack.externalId) {
        resolutionStarted.resolve();
        return pendingResolution.promise;
      }
      return Promise.resolve({
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}`,
      });
    },
  });
  try {
    await manager.playTrack(firstTrack);
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getAudioElement().paused, false);

    const nextPlayback = manager.playTrack(nextTrack);
    await resolutionStarted.promise;

    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'resolving');
    assert.equal(manager.getAudioElement().paused, true);

    pendingResolution.resolve({
      provider: nextTrack.provider,
      externalId: nextTrack.externalId,
      modality: 'LICENSED STREAM',
      streamUrl: 'https://cdn.listen.test/switch-next',
    });
    await nextPlayback;
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getAudioElement().src, 'https://cdn.listen.test/switch-next');
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a delayed pause event from the previous source cannot pause the newly playing track', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('delayed-pause-first');
  const nextTrack = track('delayed-pause-next');
  const releasePauseEvent = deferred();
  const pauseEventQueued = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'LICENSED STREAM',
      streamUrl: `https://cdn.listen.test/${target.externalId}`,
    }),
  });
  const audio = manager.getAudioElement();
  audio.pauseEventGate = {
    promise: releasePauseEvent.promise,
  };
  audio.addEventListener('pause', () => pauseEventQueued.resolve());
  try {
    await manager.playTrack(firstTrack);
    const nextPlayback = manager.playTrack(nextTrack);
    await nextPlayback;

    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(audio.paused, false);

    releasePauseEvent.resolve();
    await pauseEventQueued.promise;

    assert.equal(manager.getSnapshot().state, 'playing');
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(audio.paused, false);
  } finally {
    releasePauseEvent.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a late resolution for B cannot replace C after a newer playback request', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const trackB = track('late-resolution-b');
  const trackC = track('late-resolution-c');
  const bResolutionStarted = deferred();
  const bResolution = deferred();
  const manager = new PlaybackManager({
    resolveRemotePlayback: (target) => {
      if (target.externalId === trackB.externalId) {
        bResolutionStarted.resolve();
        return bResolution.promise;
      }
      return Promise.resolve({
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}`,
      });
    },
  });
  try {
    const playbackB = manager.playTrack(trackB);
    await bResolutionStarted.promise;

    await manager.playTrack(trackC);
    assert.equal(manager.getSnapshot().track.externalId, trackC.externalId);
    assert.equal(manager.getAudioElement().src, 'https://cdn.listen.test/late-resolution-c');
    assert.equal(manager.getSnapshot().state, 'playing');

    bResolution.resolve({
      provider: trackB.provider,
      externalId: trackB.externalId,
      modality: 'LICENSED STREAM',
      streamUrl: 'https://cdn.listen.test/late-resolution-b',
    });
    await playbackB;

    assert.equal(manager.getSnapshot().track.externalId, trackC.externalId);
    assert.equal(manager.getAudioElement().src, 'https://cdn.listen.test/late-resolution-c');
    assert.equal(manager.getSnapshot().state, 'playing');
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a failed next-track resolution leaves the previous source paused and reports the failed track', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('failure-first');
  const failedTrack = track('failure-next');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => {
      if (target.externalId === failedTrack.externalId) {
        throw new Error('resolver unavailable');
      }
      return {
        provider: target.provider,
        externalId: target.externalId,
        modality: 'LICENSED STREAM',
        streamUrl: `https://cdn.listen.test/${target.externalId}`,
      };
    },
  });
  try {
    await manager.playTrack(firstTrack);
    await manager.playTrack(failedTrack);

    const snapshot = manager.getSnapshot();
    assert.equal(snapshot.track.externalId, failedTrack.externalId);
    assert.equal(snapshot.state, 'error');
    assert.equal(manager.getAudioElement().paused, true);
    assert.equal(snapshot.sourceUrl, null);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a new YouTube track is not published or loaded until the previous embed confirms stop', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const nextTrack = track('lmnopqrstuv');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(
    stopGate,
    () => stopRequested.resolve(),
  );
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  const snapshots = [];
  manager.subscribe((snapshot) => snapshots.push(snapshot));
  try {
    await manager.playTrack(firstTrack);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);

    const nextPlayback = manager.playTrack(nextTrack);
    await stopRequested.promise;

    assert.equal(manager.getSnapshot().track.externalId, firstTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'resolving');
    assert.equal(snapshots.some((item) => item.track?.externalId === nextTrack.externalId), false);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);

    stopGate.resolve();
    await nextPlayback;
    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().modality, 'YOUTUBE EMBED');
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [
      firstTrack.externalId,
      nextTrack.externalId,
    ]);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a newer C request supersedes B while both wait for the same YouTube stop', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const trackB = track('lmnopqrstuv');
  const trackC = track('mnopqrstuvw');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(
    stopGate,
    () => stopRequested.resolve(),
  );
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  const snapshots = [];
  manager.subscribe((snapshot) => snapshots.push(snapshot));
  try {
    await manager.playTrack(firstTrack);
    const playbackB = manager.playTrack(trackB);
    await stopRequested.promise;
    const playbackC = manager.playTrack(trackC);

    stopGate.resolve();
    await Promise.all([playbackB, playbackC]);

    assert.equal(manager.getSnapshot().track.externalId, trackC.externalId);
    assert.equal(loadedTracks.some((item) => item.externalId === trackB.externalId), false);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [
      firstTrack.externalId,
      trackC.externalId,
    ]);
    assert.equal(snapshots.some((item) => item.track?.externalId === trackB.externalId), false);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('a rejected YouTube stop confirmation reports an error and never loads the requested track', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const nextTrack = track('lmnopqrstuv');
  const stopGate = deferred();
  const stopRequested = deferred();
  const { adapter, loadedTracks } = createControlledEmbedAdapter(
    stopGate,
    () => stopRequested.resolve(),
  );
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  try {
    await manager.playTrack(firstTrack);
    const nextPlayback = manager.playTrack(nextTrack);
    await stopRequested.promise;
    stopGate.reject(new Error('stop confirmation timed out'));
    await nextPlayback;

    assert.equal(manager.getSnapshot().track.externalId, nextTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'error');
    assert.match(manager.getSnapshot().errorMessage, /confirmar a parada/i);
    assert.deepEqual(loadedTracks.map((item) => item.externalId), [firstTrack.externalId]);
  } finally {
    stopGate.resolve();
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('callbacks carrying the previous YouTube track cannot pause or end the new track', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const firstTrack = track('abcdefghijk');
  const currentTrack = track('lmnopqrstuv');
  const callbackEvents = [];
  const { adapter } = createControlledEmbedAdapter(null);
  const manager = new PlaybackManager({
    onPause: (_position, target) => callbackEvents.push(`pause:${target?.externalId}`),
    onEnded: (target) => callbackEvents.push(`ended:${target.externalId}`),
    resolveRemotePlayback: async (target) => ({
      provider: target.provider,
      externalId: target.externalId,
      modality: 'YOUTUBE EMBED',
      embedVideoId: target.externalId,
    }),
  });
  manager.setYouTubeEmbedAdapter(adapter);
  try {
    await manager.playTrack(firstTrack);
    await manager.playTrack(currentTrack);
    assert.equal(manager.getSnapshot().track.externalId, currentTrack.externalId);
    assert.equal(manager.getSnapshot().state, 'loading');

    manager.notifyEmbedPause(45, firstTrack);
    manager.notifyEmbedEnded(firstTrack);
    assert.equal(manager.getSnapshot().track.externalId, currentTrack.externalId);
    assert.equal(manager.getSnapshot().currentTime, 0);
    assert.equal(manager.getSnapshot().state, 'loading');
    assert.deepEqual(callbackEvents, []);

    manager.notifyEmbedPlay(currentTrack);
    manager.notifyEmbedPause(12, currentTrack);
    assert.equal(manager.getSnapshot().state, 'paused');
    assert.equal(manager.getSnapshot().currentTime, 12);
    assert.deepEqual(callbackEvents, [`pause:${currentTrack.externalId}`]);

    manager.notifyEmbedEnded(firstTrack);
    assert.equal(manager.getSnapshot().track.externalId, currentTrack.externalId);
    assert.equal(manager.getSnapshot().currentTime, 12);
    assert.deepEqual(callbackEvents, [`pause:${currentTrack.externalId}`]);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('switching between licensed audio and YouTube embed keeps the active modality and source aligned', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('playback should not fetch audio directly');
  });
  const previousAudio = globalThis.Audio;
  globalThis.Audio = FakeAudio;
  const licensedTrack = track('licensed-before-embed');
  const youtubeTrack = track('abcdefghijk');
  const manager = new PlaybackManager({
    resolveRemotePlayback: async (target) => target.externalId === youtubeTrack.externalId
      ? {
          provider: target.provider,
          externalId: target.externalId,
          modality: 'YOUTUBE EMBED',
          embedVideoId: 'abcdefghijk',
        }
      : {
          provider: target.provider,
          externalId: target.externalId,
          modality: 'LICENSED STREAM',
          streamUrl: `https://cdn.listen.test/${target.externalId}`,
        },
  });
  let stopped = 0;
  manager.setYouTubeEmbedAdapter({
    loadTrack: async () => true,
    play() {},
    pause() {},
    seek() {},
    stop() { stopped += 1; },
    setVolume() {},
  });
  try {
    await manager.playTrack(licensedTrack);
    await manager.playTrack(youtubeTrack);
    assert.equal(manager.getAudioElement().paused, true);
    assert.equal(manager.getSnapshot().track.externalId, youtubeTrack.externalId);
    assert.equal(manager.getSnapshot().modality, 'YOUTUBE EMBED');
    assert.equal(manager.getSnapshot().sourceUrl, 'https://www.youtube-nocookie.com/embed/abcdefghijk');

    await manager.playTrack(licensedTrack);
    assert.equal(manager.getSnapshot().track.externalId, licensedTrack.externalId);
    assert.equal(manager.getSnapshot().modality, 'LICENSED STREAM');
    assert.equal(manager.getAudioElement().src, 'https://cdn.listen.test/licensed-before-embed');
    assert.equal(manager.getSnapshot().state, 'playing');
    assert.ok(stopped >= 2);
  } finally {
    manager.dispose();
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('active playback object URL is revoked only after switching its audio source', async () => {
  const browser = installBrowserMocks(async () => {
    throw new Error('local blob playback must not fetch');
  });
  const previousAudio = globalThis.Audio;
  const sourceAtRevocation = [];
  globalThis.Audio = FakeAudio;
  URL.revokeObjectURL = (url) => {
    browser.revokedObjectUrls.push(url);
    sourceAtRevocation.push(manager.getAudioElement().src);
  };
  const manager = new PlaybackManager();
  try {
    await manager.playTrack({ ...track('active-blob'), isLocal: true, streamUrl: 'blob:active' });
    assert.equal(manager.getAudioElement().src, 'blob:active');
    assert.deepEqual(browser.revokedObjectUrls, []);

    await manager.playTrack({ ...track('next-blob'), isLocal: true, streamUrl: 'blob:next' });
    assert.equal(manager.getAudioElement().src, 'blob:next');
    assert.deepEqual(browser.revokedObjectUrls, []);

    await delay(300);
    assert.deepEqual(browser.revokedObjectUrls, ['blob:active']);
    assert.deepEqual(sourceAtRevocation, ['blob:next']);
    assert.equal(manager.getSnapshot().state, 'playing');
  } finally {
    manager.dispose();
    await delay(300);
    globalThis.Audio = previousAudio;
    browser.restore();
  }
});

test('authorized direct source reaches Tauri and only completes with a validated record', async () => {
  let downloadCalls = 0;
  const sourceTrack = { ...track('licensed'), streamUrl: 'https://licensed.example/audio.mp3' };
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'LICENSED STREAM',
      fromLocalDisk: false,
      reason: null,
    },
    invoke: async (command, args) => {
      if (command === 'download_track_audio') {
        downloadCalls += 1;
        assert.equal(args.track.streamUrl, 'https://licensed.example/audio.mp3');
        return {
          key: 'youtube:licensed',
          provider: sourceTrack.provider,
          externalId: sourceTrack.externalId,
          title: sourceTrack.title,
          artist: sourceTrack.artist,
          album: sourceTrack.album,
          durationSeconds: sourceTrack.durationSeconds,
          artworkUrl: null,
          fileName: 'licensed.mp3',
          localPath: 'C:/Listen/downloads/licensed.mp3',
          sizeBytes: 4096,
          downloadedAt: 1,
          validated: true,
        };
      }
      return false;
    },
  });
  try {
    assert.equal(downloadCalls, 1);
    assert.equal(result.entry.status, 'completed', result.entry.errorMessage ?? 'no error message');
    assert.equal(result.entry.record?.sizeBytes, 4096);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('YOUTUBE EMBED with downloadAvailable=true reaches Tauri audio download', async () => {
  let downloadCalls = 0;
  const sourceTrack = track('embed-eligible');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      fromLocalDisk: false,
      reason: null,
      downloadAvailable: true,
      downloadReason: null,
    },
    invoke: async (command, args) => {
      if (command === 'download_track_audio') {
        downloadCalls += 1;
        assert.match(args.track.streamUrl, /download=1$/);
        return {
          key: 'youtube:embed-eligible',
          provider: sourceTrack.provider,
          externalId: sourceTrack.externalId,
          title: sourceTrack.title,
          artist: sourceTrack.artist,
          album: sourceTrack.album,
          durationSeconds: sourceTrack.durationSeconds,
          artworkUrl: null,
          fileName: 'embed-eligible.mp3',
          localPath: 'C:/Listen/downloads/embed-eligible.mp3',
          sizeBytes: 4096,
          downloadedAt: 1,
          validated: true,
        };
      }
      return false;
    },
  });
  try {
    assert.equal(downloadCalls, 1);
    assert.equal(result.entry.status, 'completed', result.entry.errorMessage ?? 'no error message');
    assert.equal(result.entry.record?.sizeBytes, 4096);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('downloadAvailable=false blocks download with API downloadReason', async () => {
  let downloadCalls = 0;
  const sourceTrack = track('download-blocked');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: false,
      modality: 'UNAVAILABLE',
      fromLocalDisk: false,
      reason: 'A fonte atual não possui autorização offline confirmada.',
      downloadAvailable: false,
      downloadReason: 'A fonte atual não possui autorização offline confirmada.',
    },
    invoke: async (command) => {
      if (command === 'download_track_audio') downloadCalls += 1;
      return false;
    },
  });
  try {
    assert.equal(downloadCalls, 0);
    assert.equal(result.entry.status, 'error');
    assert.equal(result.entry.errorKind, 'unsupported');
    assert.match(result.entry.errorMessage, /autorização offline/);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('local yt-dlp download is preferred and skips the API audio command', async () => {
  const sourceTrack = track('local-ok');
  let apiDownloadCalls = 0;
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      fromLocalDisk: false,
      reason: null,
      downloadAvailable: true,
      downloadReason: null,
    },
    invoke: async (command, args) => {
      if (command === 'download_track_audio_local') {
        assert.equal(args.subfolder, null);
        return {
          key: listenApi.getTrackKey(sourceTrack),
          provider: sourceTrack.provider,
          externalId: sourceTrack.externalId,
          title: sourceTrack.title,
          artist: sourceTrack.artist,
          album: sourceTrack.album,
          durationSeconds: sourceTrack.durationSeconds,
          artworkUrl: null,
          fileName: 'local-ok.mp3',
          localPath: 'C:/Listen/downloads/local-ok.mp3',
          sizeBytes: 4096,
          downloadedAt: 1,
          validated: true,
        };
      }
      if (command === 'download_track_audio') apiDownloadCalls += 1;
      return false;
    },
  });
  try {
    assert.equal(apiDownloadCalls, 0);
    assert.equal(result.entry.status, 'completed', result.entry.errorMessage ?? 'no error message');
    assert.equal(result.entry.record?.sizeBytes, 4096);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('missing local yt-dlp falls back to the API audio download command', async () => {
  const sourceTrack = track('local-fallback');
  let apiDownloadCalls = 0;
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      fromLocalDisk: false,
      reason: null,
      downloadAvailable: true,
      downloadReason: null,
    },
    invoke: async (command) => {
      if (command === 'download_track_audio_local') {
        throw new Error('yt-dlp não encontrado nesta máquina.');
      }
      if (command === 'download_track_audio') {
        apiDownloadCalls += 1;
        return {
          key: listenApi.getTrackKey(sourceTrack),
          provider: sourceTrack.provider,
          externalId: sourceTrack.externalId,
          title: sourceTrack.title,
          artist: sourceTrack.artist,
          album: sourceTrack.album,
          durationSeconds: sourceTrack.durationSeconds,
          artworkUrl: null,
          fileName: 'local-fallback.mp3',
          localPath: 'C:/Listen/downloads/local-fallback.mp3',
          sizeBytes: 4096,
          downloadedAt: 1,
          validated: true,
        };
      }
      return false;
    },
  });
  try {
    assert.equal(apiDownloadCalls, 1);
    assert.equal(result.entry.status, 'completed', result.entry.errorMessage ?? 'no error message');
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('user-cancelled local download does not fall back to the API command', async () => {
  const sourceTrack = track('local-cancelled');
  let apiDownloadCalls = 0;
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      fromLocalDisk: false,
      reason: null,
      downloadAvailable: true,
      downloadReason: null,
    },
    invoke: async (command) => {
      if (command === 'download_track_audio_local') {
        throw new Error('Download cancelado pelo usuário.');
      }
      if (command === 'download_track_audio') apiDownloadCalls += 1;
      return false;
    },
  });
  try {
    assert.equal(apiDownloadCalls, 0);
    assert.equal(result.entry.status, 'error');
    assert.match(result.entry.errorMessage ?? '', /cancelado/i);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('a failing track does not abort the rest of the download queue', async () => {
  const badTrack = track('lote-falha');
  const goodTrack = track('lote-ok');
  const browser = installBrowserMocks(async (url, init) => {
    const body = JSON.parse(init?.body ?? '{}');
    if (body.externalId === badTrack.externalId) {
      return Response.json(
        { message: 'Stream bloqueado (403) ou indisponível no servidor Render.' },
        { status: 502 },
      );
    }
    return Response.json(
      {
        provider: body.provider,
        externalId: body.externalId,
        available: true,
        modality: 'YOUTUBE EMBED',
        fromLocalDisk: false,
        reason: null,
        downloadAvailable: true,
        downloadReason: null,
      },
      { status: 200 },
    );
  });
  const manager = new OfflineDownloadManager();
  try {
    await manager.initialize();
    let downloadCalls = 0;
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        if (command === 'download_track_audio') {
          downloadCalls += 1;
          const downloaded = args.track;
          return {
            key: `youtube:${downloaded.externalId}`,
            provider: downloaded.provider,
            externalId: downloaded.externalId,
            title: downloaded.title,
            artist: downloaded.artist,
            album: downloaded.album,
            durationSeconds: downloaded.durationSeconds,
            artworkUrl: null,
            fileName: 'ok.mp3',
            localPath: 'C:/Listen/downloads/ok.mp3',
            sizeBytes: 4096,
            downloadedAt: 1,
            validated: true,
          };
        }
        return false;
      },
    };
    manager.enqueueStandaloneTrack(badTrack, true);
    manager.enqueueStandaloneTrack(goodTrack, true);
    const [badEntry, goodEntry] = await Promise.all([
      waitForEntry(manager, listenApi.getTrackKey(badTrack)),
      waitForEntry(manager, listenApi.getTrackKey(goodTrack)),
    ]);
    assert.equal(badEntry.status, 'error');
    assert.match(badEntry.errorMessage ?? '', /bloqueado|502/);
    assert.equal(goodEntry.status, 'completed', goodEntry.errorMessage ?? 'no error message');
    assert.equal(downloadCalls, 1);
  } finally {
    manager.dispose();
    browser.restore();
  }
});

test('availability API failure is surfaced as a technical error without invoking Tauri', async () => {
  let downloadCalls = 0;
  const sourceTrack = track('api-down');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: null,
    fetchImpl: async () => { throw new TypeError('API indisponível'); },
    invoke: async (command) => {
      if (command === 'download_track_audio') downloadCalls += 1;
      return false;
    },
  });
  try {
    assert.equal(downloadCalls, 0);
    assert.equal(result.entry.status, 'error');
    assert.equal(result.entry.errorKind, 'technical');
    assert.match(result.entry.errorMessage, /conectar à API|API indisponível/i);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('invalid availability payload is rejected and cannot authorize a download', async () => {
  let downloadCalls = 0;
  const sourceTrack = track('invalid-availability');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: null,
    fetchImpl: async () => Response.json({ available: true, modality: 'LICENSED STREAM' }),
    invoke: async (command) => {
      if (command === 'download_track_audio') downloadCalls += 1;
      return false;
    },
  });
  try {
    assert.equal(downloadCalls, 0);
    assert.equal(result.entry.status, 'error');
    assert.equal(result.entry.errorKind, 'technical');
    assert.match(result.entry.errorMessage, /resposta inválida/i);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('Tauri transfer failure is reported as technical and not as completed', async () => {
  const sourceTrack = track('transfer-fail');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'LICENSED STREAM',
    },
    invoke: async (command) => {
      if (command === 'download_track_audio') throw new Error('HTTP 502 do proxy de áudio');
      return false;
    },
  });
  try {
    assert.equal(result.entry.status, 'error');
    assert.equal(result.entry.errorKind, 'technical');
    assert.match(result.entry.errorMessage, /via API também falhou: HTTP 502 do proxy de áudio/);
    assert.equal(result.entry.percent, null);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('invalid Tauri download record is surfaced as a technical failure', async () => {
  const sourceTrack = track('invalid-record');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'LICENSED STREAM',
      fromLocalDisk: false,
      reason: null,
    },
    invoke: async (command) => command === 'download_track_audio'
      ? {
          key: 'wrong-track',
          provider: sourceTrack.provider,
          externalId: sourceTrack.externalId,
          fileName: 'invalid.mp3',
          localPath: 'C:/Listen/downloads/invalid.mp3',
          sizeBytes: 4096,
          validated: true,
        }
      : false,
  });
  try {
    assert.equal(result.entry.status, 'error');
    assert.equal(result.entry.errorKind, 'technical');
    assert.match(result.entry.errorMessage, /inválido ou incompleto/i);
    assert.equal(result.manager.getSnapshot().downloadedRecords['youtube:invalid-record'], undefined);
  } finally {
    result.manager.dispose();
    result.browser.restore();
  }
});

test('cancelling an active Tauri download remains cancelled and is not recorded offline', async () => {
  const browser = installBrowserMocks(async () => Response.json({
    provider: 'youtube',
    externalId: 'cancel-download',
    available: true,
    modality: 'LICENSED STREAM',
    fromLocalDisk: false,
    reason: null,
  }));
  const sourceTrack = track('cancel-download');
  const manager = new OfflineDownloadManager();
  let rejectDownload;
  let downloadStarted = false;
  try {
    await manager.initialize();
    window.__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        if (command === 'download_track_audio') {
          downloadStarted = true;
          return await new Promise((_resolve, reject) => { rejectDownload = reject; });
        }
        if (command === 'cancel_track_download') {
          rejectDownload(new Error('Download cancelado.'));
          return true;
        }
        return false;
      },
    };
    manager.enqueueStandaloneTrack(sourceTrack, true);
    for (let attempt = 0; attempt < 100 && !downloadStarted; attempt += 1) await delay(2);
    assert.equal(downloadStarted, true);
    const key = listenApi.getTrackKey(sourceTrack);
    await manager.cancelTrackDownload(key);
    await delay(5);
    assert.equal(manager.getSnapshot().trackEntries[key].status, 'cancelled');
    assert.equal(manager.getSnapshot().downloadedRecords[key], undefined);
  } finally {
    manager.dispose();
    browser.restore();
  }
});

test('album tracklist requests use the stable provider id and share an in-flight request', async () => {
  listenApi.clearApiCache();
  const previousFetch = globalThis.fetch;
  let calls = 0;
  let resolveFetch;
  globalThis.fetch = (url, options) => {
    calls += 1;
    assert.match(String(url), /\/api\/catalog\/albums\/deezer\/12345\/tracks\?/);
    assert.equal(options.headers.Authorization, undefined);
    return new Promise((resolve) => { resolveFetch = resolve; });
  };

  try {
    const album = {
      sourceProvider: 'deezer',
      sourceAlbumId: '12345',
      artist: 'Test Artist',
      title: 'Test Album',
    };
    const first = listenApi.getAlbumTracklist(album);
    const second = listenApi.getAlbumTracklist(album);
    await Promise.resolve();
    assert.equal(calls, 1);
    resolveFetch(new Response(JSON.stringify({ status: 'loaded', expectedTracks: 1, tracks: [track('track-1')] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    const [firstResult, secondResult] = await Promise.all([first, second]);
    assert.deepEqual(firstResult, secondResult);
    assert.equal(firstResult.tracks.length, 1);
  } finally {
    globalThis.fetch = previousFetch;
    listenApi.clearApiCache();
  }
});

test('failed album tracklist requests are not cached as successful results', async () => {
  listenApi.clearApiCache();
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('network unavailable');
    return new Response(JSON.stringify({ status: 'empty', expectedTracks: 0, tracks: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const album = {
      sourceProvider: 'youtube-playlist',
      sourceAlbumId: 'PL1234567890',
      artist: 'Test Artist',
      title: 'Test Album',
    };
    await assert.rejects(listenApi.getAlbumTracklist(album), /network unavailable/);
    const result = await listenApi.getAlbumTracklist(album);
    assert.equal(result.status, 'empty');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = previousFetch;
    listenApi.clearApiCache();
  }
});

test('home album cards are built locally from recommendation and trending tracks', () => {
  const candidate = (id, album, title = `Track ${id}`) => ({
    provider: 'youtube',
    externalId: id,
    title,
    artist: 'Artist',
    album,
    durationSeconds: 180,
    artworkUrl: `https://covers.test/${album}.jpg`,
    streamUrl: `https://api.listen.test/api/catalog/stream/${id}`,
  });
  const recommendationTracks = [candidate('one', 'Record A'), candidate('two', 'Record A')];
  const trendingTracks = [candidate('two', 'Record A'), candidate('three', 'Record B')];
  const albums = buildAlbumsFromCandidates(trendingTracks, [], recommendationTracks);

  assert.deepEqual(albums.map((album) => album.title), ['Record A', 'Record B']);
  assert.equal(albums[0].tracks.length, 2);
  assert.equal(albums[1].tracks.length, 1);
  assert.equal(albums[0].tracksLoaded, true);
  assert.equal(albums[0].artworkUrl, 'https://covers.test/Record A.jpg');
});

test('loaded album tracklist is cached while partial and unavailable responses are not cached', async () => {
  listenApi.clearApiCache();
  const previousFetch = globalThis.fetch;
  let calls = 0;
  let nextPayload = { status: 'partial', expectedTracks: 4, tracks: [track('t1')] };
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify(nextPayload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const album = {
      sourceProvider: 'deezer',
      sourceAlbumId: '99999',
      artist: 'Artist',
      title: 'Album',
    };
    const first = await listenApi.getAlbumTracklist(album);
    assert.equal(first.status, 'partial');
    assert.equal(calls, 1);

    nextPayload = { status: 'unavailable', expectedTracks: 4, tracks: [] };
    const second = await listenApi.getAlbumTracklist(album);
    assert.equal(second.status, 'unavailable');
    assert.equal(calls, 2);

    nextPayload = { status: 'loaded', expectedTracks: 1, tracks: [track('t1')] };
    const third = await listenApi.getAlbumTracklist(album);
    const fourth = await listenApi.getAlbumTracklist(album);
    assert.equal(third.status, 'loaded');
    assert.equal(fourth.status, 'loaded');
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = previousFetch;
    listenApi.clearApiCache();
  }
});

test('artist albums and recommendations cache non-empty payloads and skip caching empty ones', async () => {
  listenApi.clearApiCache();
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  globalThis.window = globalThis;
  let artistCalls = 0;
  let recsCalls = 0;
  let returnNonEmptyArtist = false;
  let returnNonEmptyRecs = false;

  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes('/api/catalog/artist/')) {
      artistCalls += 1;
      const body = returnNonEmptyArtist
        ? [{ id: 'a1', title: 'Album 1', artist: 'Artist', artworkUrl: '', trackCount: 10, tracks: [], sourceProvider: 'deezer', sourceAlbumId: '1', tracksLoaded: false }]
        : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    recsCalls += 1;
    const body = returnNonEmptyRecs
      ? { shelves: [], albums: [{ id: 'r1', title: 'Rec 1', artist: 'Artist', artworkUrl: '', trackCount: 2, tracks: [track('1'), track('2')], tracksLoaded: true }] }
      : { shelves: [], albums: [] };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    assert.equal((await listenApi.getArtistAlbums('Artist')).length, 0);
    returnNonEmptyArtist = true;
    assert.equal((await listenApi.getArtistAlbums('Artist')).length, 1);
    assert.equal((await listenApi.getArtistAlbums('Artist')).length, 1);
    assert.equal(artistCalls, 2);

    assert.equal((await listenApi.getRecommendations()).albums.length, 0);
    returnNonEmptyRecs = true;
    assert.equal((await listenApi.getRecommendations()).albums.length, 1);
    assert.equal((await listenApi.getRecommendations()).albums.length, 1);
    assert.equal(recsCalls, 2);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
    listenApi.clearApiCache();
  }
});

test('older in-flight forceRefresh response does not overwrite newer response in cache', async () => {
  listenApi.clearApiCache();
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  globalThis.window = globalThis;
  const resolvers = [];
  globalThis.fetch = () => new Promise((resolve) => {
    resolvers.push(resolve);
  });

  try {
    const firstPromise = listenApi.getArtistAlbums('Artist', true);
    const secondPromise = listenApi.getArtistAlbums('Artist', true);
    assert.equal(resolvers.length, 2);

    const newerAlbums = [{ id: 'new', title: 'Newer', artist: 'Artist', artworkUrl: '', trackCount: 5, tracks: [] }];
    const olderAlbums = [{ id: 'old', title: 'Older', artist: 'Artist', artworkUrl: '', trackCount: 5, tracks: [] }];

    resolvers[1](new Response(JSON.stringify(newerAlbums), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    assert.deepEqual((await secondPromise).map((a) => a.id), ['new']);

    resolvers[0](new Response(JSON.stringify(olderAlbums), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    assert.deepEqual((await firstPromise).map((a) => a.id), ['old']);

    const cached = await listenApi.getArtistAlbums('Artist', false);
    assert.deepEqual(cached.map((a) => a.id), ['new']);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
    listenApi.clearApiCache();
  }
});
