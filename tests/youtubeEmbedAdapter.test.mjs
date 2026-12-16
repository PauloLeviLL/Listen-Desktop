import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

await register('./ts-loader.mjs', import.meta.url);
const { ListenYouTubeEmbedAdapter } = await import('../src/services/youtubeEmbedAdapter.ts');

const PLAYER_STATES = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
};

function track(externalId) {
  return {
    provider: 'youtube',
    externalId,
    title: externalId,
    artist: 'Artist',
    album: 'Album',
    durationSeconds: 120,
    artworkUrl: null,
    streamUrl: null,
  };
}

function installYouTubeHarness() {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const elements = new Map();
  const timers = new Map();
  let nextTimerId = 0;
  const players = [];

  const makeElement = () => ({
    id: '',
    style: {},
    setAttribute() {},
    appendChild(child) {
      if (child.id) elements.set(child.id, child);
    },
  });

  class FakePlayer {
    constructor(_elementId, options) {
      this.options = options;
      this.videoId = options.videoId;
      this.state = PLAYER_STATES.UNSTARTED;
      this.loadCalls = [];
      this.stopCalls = 0;
      this.destroyCalls = 0;
      this.volumeCalls = 0;
      this.destroyError = null;
      players.push(this);
      queueMicrotask(() => options.events.onReady?.({ target: this }));
    }

    loadVideoById(value) {
      this.videoId = typeof value === 'string' ? value : value.videoId;
      this.state = PLAYER_STATES.UNSTARTED;
      this.loadCalls.push(this.videoId);
    }

    cueVideoById(value) {
      this.videoId = typeof value === 'string' ? value : value.videoId;
      this.state = PLAYER_STATES.CUED;
    }

    playVideo() {}
    pauseVideo() {}
    seekTo() {}
    setVolume() { this.volumeCalls += 1; }
    mute() {}
    unMute() {}
    isMuted() { return false; }
    getVolume() { return 80; }
    getCurrentTime() { return 0; }
    getDuration() { return 120; }
    getPlayerState() { return this.state; }
    getVideoUrl() { return `https://www.youtube.com/watch?v=${this.videoId}`; }
    stopVideo() { this.stopCalls += 1; }
    destroy() {
      this.destroyCalls += 1;
      if (this.destroyError) throw this.destroyError;
    }

    emitState(data, { updateState = true } = {}) {
      if (updateState) this.state = data;
      this.options.events.onStateChange?.({ target: this, data });
    }

    emitError(code) {
      this.options.events.onError?.({ target: this, data: code });
    }
  }

  const fakeWindow = {
    YT: { Player: FakePlayer, PlayerState: PLAYER_STATES },
    setTimeout(callback, delay) {
      const id = ++nextTimerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    setInterval() { return ++nextTimerId; },
    clearInterval() {},
  };
  const fakeDocument = {
    getElementById: (id) => elements.get(id) ?? null,
    createElement: makeElement,
    body: { appendChild(element) { if (element.id) elements.set(element.id, element); } },
  };

  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;

  return {
    get player() { return players.at(-1) ?? null; },
    get players() { return players; },
    fireTimeout(delay) {
      const timer = [...timers.entries()].find(([, item]) => item.delay === delay);
      assert.ok(timer, `expected a pending ${delay}ms timer`);
      timers.delete(timer[0]);
      timer[1].callback();
    },
    restore() {
      globalThis.window = previousWindow;
      globalThis.document = previousDocument;
    },
  };
}

test('YouTube stop waits for a confirmed non-playing state after stopVideo', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const current = track('abcdefghijk');
  try {
    assert.equal(await adapter.loadTrack(current, true), true);
    harness.player.emitState(PLAYER_STATES.PLAYING);

    let stopped = false;
    const stopPromise = adapter.stop().then(() => { stopped = true; });
    assert.equal(harness.player.stopCalls, 1);
    assert.equal(stopped, false);

    harness.player.emitState(PLAYER_STATES.CUED);
    await stopPromise;
    assert.equal(stopped, true);
    assert.equal(harness.player.destroyCalls, 0);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('YouTube stop rejects on timeout instead of treating stopVideo as confirmation', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  try {
    assert.equal(await adapter.loadTrack(track('abcdefghijk'), true), true);
    harness.player.emitState(PLAYER_STATES.PLAYING);

    const assertion = assert.rejects(adapter.stop(), /Tempo esgotado ao confirmar a parada/);
    assert.equal(harness.player.stopCalls, 1);
    harness.fireTimeout(5000);
    await assertion;
    assert.equal(harness.player.destroyCalls, 1);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('a stop timeout destroys and replaces the YouTube player before loading another track', async () => {
  const harness = installYouTubeHarness();
  const received = [];
  const adapter = new ListenYouTubeEmbedAdapter({
    onPlay: (current) => received.push(`play:${current.externalId}`),
    onPause: (_position, current) => received.push(`pause:${current?.externalId}`),
    onEnded: (current) => received.push(`ended:${current.externalId}`),
  });
  const previousTrack = track('abcdefghijk');
  const nextTrack = track('lmnopqrstuv');
  try {
    assert.equal(await adapter.loadTrack(previousTrack, true), true);
    const previousPlayer = harness.player;
    previousPlayer.emitState(PLAYER_STATES.PLAYING);

    const stopped = assert.rejects(adapter.stop(), /Tempo esgotado ao confirmar a parada/);
    harness.fireTimeout(5000);
    await stopped;
    assert.equal(previousPlayer.destroyCalls, 1);
    const previousVolumeCalls = previousPlayer.volumeCalls;
    adapter.setVolume(35, false);
    assert.equal(previousPlayer.volumeCalls, previousVolumeCalls);

    assert.equal(await adapter.loadTrack(nextTrack, true), true);
    const replacementPlayer = harness.player;
    assert.notEqual(replacementPlayer, previousPlayer);
    assert.deepEqual(previousPlayer.loadCalls, [previousTrack.externalId]);
    assert.deepEqual(replacementPlayer.loadCalls, [nextTrack.externalId]);

    previousPlayer.emitState(PLAYER_STATES.PAUSED, { videoId: previousTrack.externalId });
    previousPlayer.emitState(PLAYER_STATES.ENDED, { videoId: previousTrack.externalId });
    assert.deepEqual(received, ['play:abcdefghijk']);

    replacementPlayer.emitState(PLAYER_STATES.PLAYING);
    assert.deepEqual(received, ['play:abcdefghijk', 'play:lmnopqrstuv']);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('a player that cannot be destroyed is quarantined and never reused', async () => {
  const harness = installYouTubeHarness();
  const unavailable = [];
  const adapter = new ListenYouTubeEmbedAdapter({
    onUnavailable: (message, current) => unavailable.push({ message, track: current }),
  });
  const previousTrack = track('abcdefghijk');
  const nextTrack = track('lmnopqrstuv');
  try {
    assert.equal(await adapter.loadTrack(previousTrack, true), true);
    const previousPlayer = harness.player;
    previousPlayer.emitState(PLAYER_STATES.PLAYING);
    previousPlayer.destroyError = new Error('destroy bloqueado');

    const stopped = assert.rejects(adapter.stop(), /não pôde ser destruída/);
    harness.fireTimeout(5000);
    await stopped;

    assert.equal(await adapter.loadTrack(nextTrack, true), false);
    assert.equal(harness.players.length, 1);
    assert.deepEqual(previousPlayer.loadCalls, [previousTrack.externalId]);
    assert.equal(unavailable.length, 1);
    assert.match(unavailable[0].message, /bloqueada por segurança/);
    assert.equal(unavailable[0].track, nextTrack);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('dispose retries a quarantined player and permanently prevents new loads', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const previousTrack = track('abcdefghijk');
  try {
    assert.equal(await adapter.loadTrack(previousTrack, true), true);
    const previousPlayer = harness.player;
    previousPlayer.emitState(PLAYER_STATES.PLAYING);
    previousPlayer.destroyError = new Error('destroy bloqueado');

    const stopped = assert.rejects(adapter.stop(), /não pôde ser destruída/);
    harness.fireTimeout(5000);
    await stopped;

    adapter.dispose();
    assert.equal(previousPlayer.destroyCalls, 2);
    adapter.dispose();
    assert.equal(previousPlayer.destroyCalls, 3);
    assert.equal(await adapter.loadTrack(track('lmnopqrstuv'), true), false);
    assert.equal(harness.players.length, 1);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('dispose rejects a pending stop safely and prevents later player creation', async () => {
  const harness = installYouTubeHarness();
  const unavailable = [];
  const adapter = new ListenYouTubeEmbedAdapter({
    onUnavailable: (message) => unavailable.push(message),
  });
  try {
    assert.equal(await adapter.loadTrack(track('abcdefghijk'), true), true);
    harness.player.emitState(PLAYER_STATES.PLAYING);
    const stopped = assert.rejects(adapter.stop(), /descartado durante a parada/);

    adapter.dispose();
    await stopped;
    assert.equal(await adapter.loadTrack(track('lmnopqrstuv'), true), false);
    assert.equal(harness.players.length, 1);
    assert.equal(unavailable.length, 1);
    assert.match(unavailable[0], /já foi descartado/);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('dispose during initialization prevents the pending load from creating a player', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  try {
    const loading = adapter.loadTrack(track('abcdefghijk'), true);
    adapter.dispose();

    assert.equal(await loading, false);
    assert.equal(harness.players.length, 0);
    assert.equal(await adapter.loadTrack(track('lmnopqrstuv'), true), false);
    assert.equal(harness.players.length, 0);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

// O evento do IFrame API não traz um ID histórico do vídeo. Este teste garante apenas
// o descarte de callbacks de uma instância substituída; um evento atrasado da mesma
// instância não pode ser correlacionado ao vídeo anterior somente pelos dados da API.
test('events from a replaced player instance cannot affect the current YouTube track', async () => {
  const harness = installYouTubeHarness();
  const received = [];
  const adapter = new ListenYouTubeEmbedAdapter({
    onPlay: (current) => received.push(`play:${current.externalId}`),
    onPause: (_position, current) => received.push(`pause:${current?.externalId}`),
    onEnded: (current) => received.push(`ended:${current.externalId}`),
    onError: (_message, current) => received.push(`error:${current?.externalId}`),
  });
  const firstTrack = track('abcdefghijk');
  const nextTrack = track('lmnopqrstuv');
  try {
    await adapter.loadTrack(firstTrack, true);
    const previousPlayer = harness.player;
    previousPlayer.emitState(PLAYER_STATES.PLAYING);
    const stopping = adapter.stop();
    const stopRejected = assert.rejects(stopping, /Tempo esgotado ao confirmar a parada/);
    harness.fireTimeout(5000);
    await stopRejected;

    assert.equal(await adapter.loadTrack(nextTrack, true), true);
    const currentPlayer = harness.player;
    assert.notEqual(currentPlayer, previousPlayer);
    assert.deepEqual(previousPlayer.loadCalls, [firstTrack.externalId]);
    assert.deepEqual(currentPlayer.loadCalls, [nextTrack.externalId]);

    previousPlayer.emitState(PLAYER_STATES.PAUSED);
    previousPlayer.emitState(PLAYER_STATES.ENDED);
    previousPlayer.emitError(101);
    assert.deepEqual(received, ['play:abcdefghijk']);

    currentPlayer.emitState(PLAYER_STATES.PLAYING);
    currentPlayer.emitState(PLAYER_STATES.ENDED);
    assert.deepEqual(received, [
      'play:abcdefghijk',
      'play:lmnopqrstuv',
      'ended:lmnopqrstuv',
    ]);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});
