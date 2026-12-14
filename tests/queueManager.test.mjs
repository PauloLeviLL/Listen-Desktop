import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { QueueManager, createQueueManager } = await import('../src/services/queueManager.ts');

function track(provider, externalId, title = 'Title') {
  return {
    provider,
    externalId,
    title,
    artist: 'Artist',
    album: 'Album',
    durationSeconds: 100,
    artworkUrl: null,
    streamUrl: 'http://x',
  };
}

test('manual add to end', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  q.addManual(track('yt', 'b'));
  const snap = q.snapshot();
  assert.equal(snap.manual[0].externalId, 'a');
  assert.equal(snap.manual[1].externalId, 'b');
});

test('addManualNext preserves A before B', () => {
  const q = createQueueManager();
  q.addManualNext(track('yt', 'a'));
  q.addManualNext(track('yt', 'b'));
  const snap = q.snapshot();
  assert.equal(snap.manual[0].externalId, 'a');
  assert.equal(snap.manual[1].externalId, 'b');
});

test('remove manual', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  q.addManual(track('yt', 'b'));
  q.removeManual(0);
  assert.equal(q.snapshot().manual.length, 1);
  assert.equal(q.snapshot().manual[0].externalId, 'b');
});

test('reorder manual', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  q.addManual(track('yt', 'b'));
  q.reorderManual(1, 0);
  const snap = q.snapshot();
  assert.equal(snap.manual[0].externalId, 'b');
  assert.equal(snap.manual[1].externalId, 'a');
});

test('invalid indices ignored', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  q.removeManual(5);
  q.reorderManual(0, 5);
  assert.equal(q.snapshot().manual.length, 1);
});

test('clear manual keeps auto', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  q.setAuto([track('yt', 'z')]);
  q.clearManual();
  assert.equal(q.snapshot().manual.length, 0);
  assert.equal(q.snapshot().auto.length, 1);
});

test('clear auto keeps manual queue intact', () => {
  const q = new QueueManager();
  q.addManual(track('youtube', 'manual'));
  q.setAuto([track('youtube', 'auto')]);
  q.clearAuto();
  assert.deepEqual(q.snapshot().manual.map((item) => item.externalId), ['manual']);
  assert.deepEqual(q.snapshot().auto, []);
});

test('manual priority over auto', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'm'));
  q.setAuto([track('yt', 'a')]);
  const next = q.next();
  assert.equal(next.externalId, 'm');
  assert.equal(q.snapshot().auto.length, 1);
});

test('auto consumed when manual empty', () => {
  const q = createQueueManager();
  q.setAuto([track('yt', 'a'), track('yt', 'b')]);
  assert.equal(q.next().externalId, 'a');
  assert.equal(q.next().externalId, 'b');
});

test('Track Radio recommendations are consumed one at a time after the first is selected', () => {
  const q = createQueueManager();
  const original = track('youtube', 'original', 'Creep');
  const recommendations = Array.from({ length: 5 }, (_, index) =>
    track('youtube', `radio-${index + 1}`, `Recommendation ${index + 1}`));
  q.setCurrentTrack(original);
  q.setAuto(recommendations);

  const first = recommendations[0];
  assert.equal(q.removeAutoTrack(first), true);
  q.setCurrentTrack(first);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), [
    'radio-2', 'radio-3', 'radio-4', 'radio-5',
  ]);

  const second = q.consumeAuto();
  assert.equal(second.externalId, 'radio-2');
  q.setCurrentTrack(second);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), [
    'radio-3', 'radio-4', 'radio-5',
  ]);

  const third = q.consumeAuto();
  assert.equal(third.externalId, 'radio-3');
  q.setCurrentTrack(third);
  assert.deepEqual(q.snapshot().auto.map((item) => item.externalId), [
    'radio-4', 'radio-5',
  ]);
});

test('auto consumption skips rejected recommendations without consuming manual priority', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'manual'));
  q.setAuto([track('yt', 'rejected'), track('yt', 'available')]);
  const next = q.consumeAutoExcluding(new Set(['yt:rejected']));
  assert.equal(next.externalId, 'available');
  assert.equal(q.snapshot().manual[0].externalId, 'manual');
});

test('next null when both empty', () => {
  const q = createQueueManager();
  assert.equal(q.next(), null);
});

test('auto dedup and current exclusion', () => {
  const q = createQueueManager();
  q.setCurrentTrack(track('yt', 'cur'));
  q.setAuto([track('yt', 'cur'), track('yt', 'a'), track('yt', 'a'), track('yt', 'b')]);
  const snap = q.snapshot();
  assert.equal(snap.auto.length, 2);
  assert.equal(snap.auto[0].externalId, 'a');
  assert.equal(snap.auto[1].externalId, 'b');
});

test('auto update preserves manual', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'm'));
  q.setAuto([track('yt', 'a')]);
  q.setAuto([track('yt', 'b')]);
  assert.equal(q.snapshot().manual.length, 1);
  assert.equal(q.snapshot().auto[0].externalId, 'b');
});

test('providers do not collide', () => {
  const q = createQueueManager();
  q.setAuto([track('yt', 'x'), track('sp', 'x')]);
  assert.equal(q.snapshot().auto.length, 2);
});

test('same provider+externalId dedups even if versions differ', () => {
  const q = createQueueManager();
  q.setAuto([track('yt', 'x', 'Original'), track('yt', 'x', 'Remix')]);
  assert.equal(q.snapshot().auto.length, 1);
});

test('snapshot arrays independent', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  const snap = q.snapshot();
  snap.manual.push(track('yt', 'z'));
  assert.equal(q.snapshot().manual.length, 1);
});

test('snapshot objects independent', () => {
  const q = createQueueManager();
  q.addManual(track('yt', 'a'));
  const snap = q.snapshot();
  snap.manual[0].title = 'Changed';
  assert.equal(q.snapshot().manual[0].title, 'Title');
});

test('consumed object independent', () => {
  const q = createQueueManager();
  q.setAuto([track('yt', 'a')]);
  const item = q.next();
  item.title = 'Changed';
  assert.equal(q.snapshot().auto.length, 0);
});
