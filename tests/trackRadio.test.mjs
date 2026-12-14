import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { QueueManager } = await import('../src/services/queueManager.ts');
const { TrackRadioLoader } = await import('../src/services/trackRadio.ts');
const { TRACK_RADIO_ENABLED } = await import('../src/config/trackRadio.ts');

function track(provider, externalId, title = 'Title') {
  return { provider, externalId, title, artist: 'Artist', album: 'Album', durationSeconds: 100, artworkUrl: null, streamUrl: 'http://x' };
}

test('loads recommendations into auto queue', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec1');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ seed, recommendations: [rec], count: 1, hasMore: false }) });
  const res = await loader.load(seed, q);
  assert.equal(res.status, 'loaded');
  assert.equal(q.snapshot().auto.length, 1);
  assert.equal(q.snapshot().manual.length, 0);
});

test('excludes current track', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed2');
  const rec = track('yt', 'seed2');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ seed, recommendations: [rec], count: 1, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().auto.length, 0);
});

test('dedups recommendations', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec1');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ seed, recommendations: [rec, rec], count: 2, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().auto.length, 1);
});

test('api failure does not throw', async () => {
  const q = new QueueManager();
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seederr');
  globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => 'err' });
  const res = await loader.load(seed, q);
  assert.equal(res.status, 'error');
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

test('track radio disabled by default', () => {
  assert.equal(TRACK_RADIO_ENABLED, false);
});

test('manual queue preserved', async () => {
  const q = new QueueManager();
  q.addManual(track('yt', 'manual'));
  const loader = new TrackRadioLoader();
  const seed = track('yt', 'seed');
  const rec = track('yt', 'rec');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ seed, recommendations: [rec], count: 1, hasMore: false }) });
  await loader.load(seed, q);
  assert.equal(q.snapshot().manual.length, 1);
  assert.equal(q.snapshot().auto.length, 1);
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
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({
    seed: seedB, recommendations: [rejected, valid], count: 2, hasMore: false,
  }) });

  const result = await loader.load(seedB, q);
  assert.equal(result.status, 'loaded');
  assert.equal(result.added, 1);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), ['recovery-valid']);
});
