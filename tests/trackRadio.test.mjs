import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { QueueManager } = await import('../src/services/queueManager.ts');
const { TrackRadioLoader } = await import('../src/services/trackRadio.ts');
const { TRACK_RADIO_ENABLED, isTrackRadioEnabled } = await import('../src/config/trackRadio.ts');
const { startTrackRadioForPlayback } = await import('../src/services/trackRadio.ts');

function track(provider, externalId, title = 'Title') {
  return { provider, externalId, title, artist: 'Artist', album: 'Album', durationSeconds: 100, artworkUrl: null, streamUrl: 'http://x' };
}

test('loads recommendations into auto queue', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec1');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed, recommendations: [rec], count: 1, hasMore: false }) });
  const res = await loader.load(seed, q);
  assert.equal(res.status, 'loaded');
  assert.equal(q.snapshot().auto.length, 1);
  assert.equal(q.snapshot().manual.length, 0);
});

test('playback start trigger sends a correlated recommendation request and fills auto queue', async () => {
  const q = new QueueManager();
  const seed = track('youtube', 'play-trigger-seed');
  const recommendation = track('youtube', 'play-trigger-recommendation');
  let requestCount = 0;
  const previousWindow = globalThis.window;
  const storage = { getItem: (key) => key === 'listen.auth.token' ? 'unit-test-token' : null };
  globalThis.window = { localStorage: storage, sessionStorage: storage };
  globalThis.fetch = async (_url, options) => {
    requestCount += 1;
    assert.equal(options.headers.Authorization, 'Bearer unit-test-token');
    assert.match(options.headers['X-Correlation-ID'], /^[0-9a-f-]{36}$/i);
    return { ok: true, status: 200, text: async () => JSON.stringify({
      source: 'listenbrainz-lb-radio', seed, recommendations: [recommendation], count: 1, hasMore: false,
    }) };
  };

  try {
    const result = await startTrackRadioForPlayback(true, seed, new TrackRadioLoader(), q);

    assert.equal(result.added, 1);
    assert.equal(requestCount, 1);
    assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['play-trigger-recommendation']);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('production feature flag defaults on and recognizes explicit disable values', () => {
  assert.equal(TRACK_RADIO_ENABLED, true);
  assert.equal(isTrackRadioEnabled(undefined), true);
  assert.equal(isTrackRadioEnabled('true'), true);
  assert.equal(isTrackRadioEnabled(' false '), false);
  assert.equal(isTrackRadioEnabled('0'), false);
});

test('rejects old response without a verified discovery source', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'legacy-cache-seed');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({
    seed, recommendations: [track('youtube', 'text-search-result')], count: 1, hasMore: false,
  }) });

  const result = await loader.load(seed, q);
  assert.equal(result.status, 'loaded');
  assert.equal(result.added, 0);
  assert.deepEqual(q.snapshot().auto, []);
});

test('applies MusicBrainz-verified seed metadata without changing track identity', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'verified-seed', 'Radiohead - Karma Police');
  const correctedSeed = { ...seed, title: 'Karma Police', artist: 'Radiohead' };
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({
    source: 'listenbrainz-lb-radio', seed: correctedSeed, recommendations: [], count: 0, hasMore: false,
  }) });
  let resolved = null;

  const result = await loader.load(seed, q, false, undefined, (trackData) => { resolved = trackData; });

  assert.equal(result.status, 'loaded');
  assert.equal(resolved.artist, 'Radiohead');
  assert.equal(resolved.title, 'Karma Police');
  assert.equal(resolved.externalId, seed.externalId);
});

test('an API response with 11 candidates reaches automatic queue and refreshes the bridge snapshot', async () => {
  const q = new QueueManager();
  q.addManual(track('youtube', 'older-manual-1', 'Old manual track'));
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'eleven-seed', 'Karma Police');
  const recommendations = Array.from({ length: 11 }, (_, index) =>
    track('youtube', `radio-${index + 1}`, `Recommendation ${index + 1}`));
  let refreshed = null;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed, recommendations, count: 11, hasMore: false }),
  });

  const result = await loader.load(seed, q, false, () => { refreshed = q.snapshot(); });

  assert.equal(result.added, 11);
  assert.equal(q.snapshot().auto.length, 11);
  assert.equal(refreshed.auto.length, 11);
  assert.equal(q.snapshot().manual.length, 1);
});

test('excludes current track', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed2');
  const rec = track('yt', 'seed2');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed, recommendations: [rec], count: 1, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().auto.length, 0);
});

test('dedups recommendations', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec1');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed, recommendations: [rec, rec], count: 2, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().auto.length, 1);
});

test('invalid recommendations are discarded with a safe reason', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'invalid-seed');
  const valid = track('youtube', 'valid-after-invalid');
  const invalid = { ...track('youtube', 'bad'), artist: '' };
  const originalInfo = console.info;
  const logs = [];
  console.info = (...args) => logs.push(args);
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed, recommendations: [invalid, valid], count: 2, hasMore: false,
  }) });
  try {
    const result = await loader.load(seed, q);
    assert.equal(result.added, 1);
    assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['valid-after-invalid']);
    assert.ok(logs.some(([event, payload]) => event === '[TrackRadio] candidate discarded'
      && payload.reason === 'invalid-track-reference-or-metadata'));
  } finally {
    console.info = originalInfo;
  }
});

test('api failure does not throw', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seederr');
  globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => 'err' });
  const res = await loader.load(seed, q);
  assert.equal(res.status, 'error');
});

test('request failure releases the loader so a later seed can load', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    if (requests === 1) return { ok: false, status: 500, text: async () => 'failure' };
    const seed = track('youtube', 'after-failure-seed');
    const rec = track('youtube', 'after-failure-rec');
    return { ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
      seed, recommendations: [rec], count: 1, hasMore: false,
    }) };
  };

  assert.equal((await loader.load(track('youtube', 'failed-seed'), q)).status, 'error');
  const recovered = await loader.load(track('youtube', 'after-failure-seed'), q);
  assert.equal(recovered.status, 'loaded');
  assert.equal(recovered.added, 1);
  assert.equal(requests, 2);
});

test('no request when no current track', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  let called = false;
  globalThis.fetch = async () => { called = true; return { ok: true, status: 200, text: async () => '{}' }; };
  const res = await loader.load(null, q);
  assert.equal(res.status, 'skipped');
  assert.equal(called, false);
});

test('track radio is enabled by default in a production build', () => {
  assert.equal(TRACK_RADIO_ENABLED, true);
});

test('a selected search result is the request seed and peers stay out of both queues', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const selected = track('youtube', 'selected-search-result');
  const otherSearchResult = track('youtube', 'another-search-result');
  const recommendation = track('youtube', 'radio-recommendation');
  let requestUrl = '';
  globalThis.fetch = async (url) => {
    requestUrl = String(url);
    return { ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
      seed: selected, recommendations: [recommendation], count: 1, hasMore: false,
    }) };
  };

  await loader.load(selected, q);
  assert.match(requestUrl, /externalId=selected-search-result/);
  assert.deepEqual(q.snapshot().manual, []);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['radio-recommendation']);
  assert.notEqual(otherSearchResult.externalId, q.snapshot().auto[0].externalId);
});

test('search, album, playlist, and prior-radio tracks all retain provider identity as the seed', async () => {
  for (const source of ['album', 'playlist', 'prior-radio']) {
    const q = new QueueManager();
    const loader = new TrackRadioLoader();
    const selected = track('youtube', `${source}-selected-track`);
    let requested = false;
    globalThis.fetch = async (url) => {
      requested = String(url).includes(`externalId=${source}-selected-track`);
      return { ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
        seed: selected, recommendations: [track('youtube', `${source}-radio-item`)], count: 1, hasMore: false,
      }) };
    };
    await loader.load(selected, q);
    assert.equal(requested, true);
    assert.equal(q.snapshot().auto[0].externalId, `${source}-radio-item`);
  }
});

test('late recommendations from a previous seed are discarded', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seedA = track('youtube', 'late-seed-a');
  const seedB = track('youtube', 'late-seed-b');
  const deferred = [];
  globalThis.fetch = () => new Promise((resolve) => deferred.push(resolve));

  const first = loader.load(seedA, q);
  loader.beginPlaybackSession(seedB);
  const second = loader.load(seedB, q);
  deferred[1]({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed: seedB, recommendations: [track('youtube', 'seed-b-rec')], count: 1, hasMore: false,
  }) });
  await second;
  deferred[0]({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed: seedA, recommendations: [track('youtube', 'seed-a-rec')], count: 1, hasMore: false,
  }) });
  assert.equal((await first).status, 'stale');
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['seed-b-rec']);
});

test('automatic queue refills after consuming recommendations', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'refill-seed');
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    const recommendations = requestCount === 1
      ? [track('youtube', 'refill-one'), track('youtube', 'refill-two')]
      : [track('youtube', 'refill-three')];
    return { ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
      seed, recommendations, count: recommendations.length, hasMore: true,
    }) };
  };

  await loader.load(seed, q);
  q.nextExcluding(new Set());
  q.nextExcluding(new Set());
  const result = await loader.ensureLoaded(seed, q, 5);
  assert.equal(result.added, 1);
  assert.equal(requestCount, 2);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['refill-three']);
});

test('Track Radio continues through three progressive recommendation batches', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'three-batch-seed');
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    const recommendations = Array.from({ length: 5 }, (_, index) => {
      const id = `batch-${requestCount}-${index + 1}`;
      return track('youtube', id, id);
    });
    return { ok: true, status: 200, text: async () => JSON.stringify({
      source: 'listenbrainz-lb-radio', seed, recommendations, count: 5, hasMore: true,
    }) };
  };

  loader.beginPlaybackSession(seed);
  await loader.load(seed, q);
  for (let batch = 1; batch <= 3; batch += 1) {
    if (batch > 1) await loader.ensureLoaded(seed, q, 5);
    assert.equal(q.snapshot().auto.length, 5);
    for (let item = 0; item < 5; item += 1) q.consumeAuto();
  }

  assert.equal(requestCount, 3);
  assert.equal(q.snapshot().auto.length, 0);
});

test('normal seed changes defer behind an in-flight request instead of cancelling it', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seedA = track('youtube', 'continuous-seed-a');
  const seedB = track('youtube', 'continuous-seed-b');
  const pending = [];
  const signals = [];
  globalThis.fetch = (_url, options) => {
    signals.push(options.signal);
    return new Promise((resolve) => pending.push(resolve));
  };

  const firstLoad = loader.load(seedA, q);
  const deferredLoad = await loader.load(seedB, q);
  assert.equal(deferredLoad.status, 'skipped');
  assert.equal(signals[0].aborted, false);

  const response = (seed, recommendationId) => ({ ok: true, status: 200,
    text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed,
      recommendations: [track('youtube', recommendationId)], count: 1, hasMore: true,
    }) });
  pending[0](response(seedA, 'continuous-rec-a'));
  await firstLoad;
  for (let attempt = 0; attempt < 20 && pending.length < 2; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.equal(pending.length, 2);
  pending[1](response(seedB, 'continuous-rec-b'));
  for (let attempt = 0; attempt < 20 && q.snapshot().auto.length < 2; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  assert.deepEqual(signals.map((signal) => signal.aborted), [false, false]);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['continuous-rec-a', 'continuous-rec-b']);
});

test('temporary API failure does not mark a seed exhausted and can retry', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'retry-same-seed');
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    if (requestCount === 1) return { ok: false, status: 503, text: async () => 'unavailable' };
    const recommendation = track('youtube', 'retry-result');
    return { ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
      seed, recommendations: [recommendation], count: 1, hasMore: true,
    }) };
  };

  assert.equal((await loader.load(seed, q)).status, 'error');
  assert.equal((await loader.ensureLoaded(seed, q, 5)).added, 1);
  assert.equal(requestCount, 2);
});

test('seed, previously played tracks, and response duplicates are excluded', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'dedupe-seed');
  const played = track('youtube', 'already-played');
  const fresh = track('youtube', 'fresh-track');
  loader.beginPlaybackSession(seed);
  loader.markPlayed(played);
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed, recommendations: [seed, played, fresh, fresh], count: 4, hasMore: false,
  }) });

  const result = await loader.load(seed, q);
  assert.equal(result.added, 1);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['fresh-track']);
});

test('manual queue preserved', async () => {
  const q = new QueueManager();
  q.addManual(track('yt', 'manual'));
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio', seed, recommendations: [rec], count: 1, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().manual.length, 1);
  assert.equal(q.snapshot().auto.length, 1);
});

test('a full old manual queue does not block automatic recommendations', async () => {
  const q = new QueueManager();
  for (let index = 0; index < 15; index += 1) q.addManual(track('youtube', `old-manual-${index}`));
  const loader = new TrackRadioLoader();
  const seed = track('youtube', 'manual-does-not-block-seed');
  const recommendations = Array.from({ length: 11 }, (_, index) => track('youtube', `auto-${index}`));
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed, recommendations, count: 11, hasMore: false,
  }) });

  const result = await loader.load(seed, q);

  assert.equal(result.added, 11);
  assert.equal(q.snapshot().manual.length, 15);
  assert.equal(q.snapshot().auto.length, 11);
});

test('failed candidate is excluded from Track Radio refill after seed changes', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seedA = track('yt', 'recovery-seed-a');
  const seedB = track('yt', 'recovery-seed-b');
  const rejected = track('yt', 'recovery-bad');
  const valid = track('yt', 'recovery-valid');
  loader.beginPlaybackSession(seedA);
  loader.rejectTrack(rejected);
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ source: 'listenbrainz-lb-radio',
    seed: seedB, recommendations: [rejected, valid], count: 2, hasMore: false,
  }) });

  const result = await loader.load(seedB, q);
  assert.equal(result.status, 'loaded');
  assert.equal(result.added, 1);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['recovery-valid']);
});
