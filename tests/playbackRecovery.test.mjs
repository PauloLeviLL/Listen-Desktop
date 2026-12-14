import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { PlaybackFailureRecovery } = await import('../src/services/playbackFailureRecovery.ts');
const { isDefinitiveYouTubePlaybackError } = await import('../src/services/youtubeEmbedAdapter.ts');
const { QueueManager } = await import('../src/services/queueManager.ts');
const { TrackRadioLoader } = await import('../src/services/trackRadio.ts');

function track(id) {
  return {
    provider: 'youtube', externalId: id, title: `Title ${id}`, artist: 'Artist',
    album: 'Album', durationSeconds: 100, artworkUrl: null, streamUrl: null,
  };
}

test('definitive failure permits one advance to an available next track', () => {
  const recovery = new PlaybackFailureRecovery();
  const queue = new QueueManager();
  queue.setManual([track('bad'), track('next')]);
  queue.setCurrentTrack(track('bad'));

  const failure = recovery.reject('youtube:bad');
  const next = queue.nextManualAfterCurrentExcluding(recovery.rejectedKeys());
  assert.equal(failure.canAdvance, true);
  assert.equal(next.externalId, 'next');
});

test('transient YouTube errors do not qualify for automatic recovery', () => {
  for (const code of [5, 153, 999]) assert.equal(isDefinitiveYouTubePlaybackError(code), false);
  for (const code of [2, 100, 101, 150]) assert.equal(isDefinitiveYouTubePlaybackError(code), true);
});

test('a repeated failure is ignored and an intentional new session permits retry', () => {
  const recovery = new PlaybackFailureRecovery();
  assert.equal(recovery.rejectIfCurrent('youtube:a', 'youtube:a').canAdvance, true);
  assert.equal(recovery.rejectIfCurrent('youtube:a', 'youtube:a').duplicate, true);
  assert.equal(recovery.rejectIfCurrent('youtube:old', 'youtube:new'), null);
  assert.equal(recovery.rejectIfCurrent('youtube:new', 'youtube:new', true), null);
  recovery.beginSession();
  assert.equal(recovery.rejectIfCurrent('youtube:a', 'youtube:a').duplicate, false);
});

test('manual next queue retains priority over automatic recommendations', () => {
  const queue = new QueueManager();
  queue.addManualNext(track('manual'));
  queue.setAuto([track('automatic')]);
  assert.equal(queue.nextExcluding(new Set()).externalId, 'manual');
});

test('no eligible track returns no selection and leaves failure rejected', () => {
  const recovery = new PlaybackFailureRecovery();
  const queue = new QueueManager();
  queue.setManual([track('bad')]);
  queue.setCurrentTrack(track('bad'));
  recovery.reject('youtube:bad');
  assert.equal(queue.nextManualAfterCurrentExcluding(recovery.rejectedKeys()), null);
  assert.equal(recovery.isRejected('youtube:bad'), true);
});

test('failure recovery respects repeat-off and repeat-all queue boundaries', () => {
  const queue = new QueueManager();
  queue.setManual([track('first'), track('last')]);
  queue.setCurrentTrack(track('last'));
  assert.equal(queue.nextManualAfterCurrentExcluding(new Set(), false, false), null);
  assert.equal(queue.nextManualAfterCurrentExcluding(new Set(), false, true).externalId, 'first');
});

test('consecutive unavailable tracks stop advancing at the configured limit', () => {
  const recovery = new PlaybackFailureRecovery(3);
  assert.equal(recovery.reject('youtube:1').canAdvance, true);
  assert.equal(recovery.reject('youtube:2').canAdvance, true);
  assert.equal(recovery.reject('youtube:3').canAdvance, true);
  assert.equal(recovery.reject('youtube:4').canAdvance, false);
  recovery.markPlaying();
  assert.equal(recovery.reject('youtube:5').canAdvance, true);
});

test('normal completion is outside the definitive failure classifier', () => {
  // IFrame ENDED is a state event (not one of the API error codes); the existing
  // ended callback remains the sole path that invokes normal next-track handling.
  assert.equal(isDefinitiveYouTubePlaybackError(0), false);
});

test('rejected tracks remain excluded when Track Radio moves to another seed', () => {
  const loader = new TrackRadioLoader();
  const rejected = track('unavailable');
  loader.beginPlaybackSession(track('seed'));
  loader.rejectTrack(rejected);
  // Session-key changes reset delivered candidates, but only explicit user start
  // begins a new playback session and clears rejected tracks.
  assert.equal(loader.isRejected(rejected), true);
  loader.beginPlaybackSession(track('new-user-seed'));
  assert.equal(loader.isRejected(rejected), false);
});
