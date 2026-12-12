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
    this.paused = true;
    this.dispatch('pause');
  }

  load() {}

  async play() {
    this.paused = false;
    this.dispatch('play');
  }

  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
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
  const manager = new PlaybackManager();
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
  window.__TAURI_INTERNALS__ = {
    invoke: async (command) => {
      assert.equal(command, 'read_downloaded_track_bytes');
      return new Array(4096).fill(1);
    },
  };
  try {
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

test('YouTube Embed is reported as unsupported and never reaches Tauri audio download', async () => {
  let downloadCalls = 0;
  const sourceTrack = track('embed-only');
  const result = await runManagerDownload({
    track: sourceTrack,
    availability: {
      provider: sourceTrack.provider,
      externalId: sourceTrack.externalId,
      available: true,
      modality: 'YOUTUBE EMBED',
      fromLocalDisk: false,
      reason: null,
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
    assert.match(result.entry.errorMessage, /YouTube Embed/);
  } finally {
    result.manager.dispose();
    result.browser.restore();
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
    assert.equal(result.entry.errorMessage, 'HTTP 502 do proxy de áudio');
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
