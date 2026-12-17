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

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail('condition did not become true');
}

function installYouTubeHarness({ cueError = null, autoStart = true, stopError = null, destroyError = null } = {}) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const elements = new Map();
  const timers = new Map();
  const intervals = new Map();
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
      this.cueCalls = [];
      this.cueArgs = [];
      this.seekCalls = [];
      this.playCalls = 0;
      this.currentTime = 0;
      this.stopCalls = 0;
      this.destroyCalls = 0;
      this.volumeCalls = 0;
      this.destroyError = null;
      this.cueError = cueError;
      this.stopError = stopError;
      this.destroyError = destroyError;
      this.autoStart = autoStart;
      players.push(this);
      queueMicrotask(() => options.events.onReady?.({ target: this }));
    }

    loadVideoById(value) {
      this.videoId = typeof value === 'string' ? value : value.videoId;
      this.state = PLAYER_STATES.UNSTARTED;
      this.loadCalls.push(this.videoId);
      if (this.autoStart) queueMicrotask(() => this.emitState(PLAYER_STATES.PLAYING));
    }

    cueVideoById(value) {
      this.videoId = typeof value === 'string' ? value : value.videoId;
      this.cueCalls.push(this.videoId);
      this.cueArgs.push(value);
      if (this.cueError) throw this.cueError;
    }

    playVideo() {
      this.playCalls += 1;
      if (this.autoStart) queueMicrotask(() => this.emitState(PLAYER_STATES.PLAYING));
    }
    pauseVideo() {}
    seekTo(seconds) { this.seekCalls.push(seconds); }
    setVolume() { this.volumeCalls += 1; }
    mute() {}
    unMute() {}
    isMuted() { return false; }
    getVolume() { return 80; }
    getCurrentTime() { return this.currentTime; }
    getDuration() { return 120; }
    getPlayerState() { return this.state; }
    getVideoUrl() { return `https://www.youtube.com/watch?v=${this.videoId}`; }
    stopVideo() {
      this.stopCalls += 1;
      if (this.stopError) throw this.stopError;
    }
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

    emitAutoplayBlocked() {
      this.options.events.onAutoplayBlocked?.({ target: this });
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
    setInterval(callback, delay) {
      const id = ++nextTimerId;
      intervals.set(id, { callback, delay });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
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
    fireInterval(delay) {
      const timer = [...intervals.values()].find((item) => item.delay === delay);
      assert.ok(timer, `expected a pending ${delay}ms interval`);
      timer.callback();
    },
    hasTimeout(delay) {
      return [...timers.values()].some((item) => item.delay === delay);
    },
    pendingTimerCount() { return timers.size + intervals.size; },
    restore() {
      globalThis.window = previousWindow;
      globalThis.document = previousDocument;
    },
  };
}

test('paused YouTube load waits for the requested video cue before resolving', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    let settled = false;
    const loading = adapter.loadTrack(target, false, 57).then((result) => {
      settled = true;
      return result;
    });
    await waitFor(() => harness.player?.cueCalls.length === 1);

    assert.deepEqual(harness.player.cueCalls, [target.externalId]);
    assert.deepEqual(harness.player.cueArgs, [{ videoId: target.externalId, startSeconds: 57 }]);
    assert.deepEqual(harness.player.loadCalls, []);
    assert.equal(harness.player.playCalls, 0);
    assert.equal(settled, false);

    harness.player.emitState(PLAYER_STATES.CUED);
    assert.equal(await loading, true);
    assert.equal(settled, true);
    assert.equal(harness.player.getCurrentTime(), 0);
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.CUED);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('YouTube seek resolves only after the player reports the restored position', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, false);
    await waitFor(() => harness.player?.cueCalls.length === 1);
    harness.player.emitState(PLAYER_STATES.CUED);
    assert.equal(await loading, true);
    harness.player.emitState(PLAYER_STATES.PAUSED);

    let settled = false;
    const seeking = adapter.seek(57, target).then(() => { settled = true; });
    await Promise.resolve();
    assert.deepEqual(harness.player.seekCalls, [57]);
    assert.equal(harness.player.playCalls, 0);
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.PAUSED);
    assert.equal(settled, false);

    harness.player.currentTime = 57.4;
    harness.fireInterval(100);
    await seeking;
    assert.equal(settled, true);
    assert.deepEqual(harness.player.loadCalls, []);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('manual seek from CUED re-cues at the target without calling seekTo or playing', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, false, 12);
    await waitFor(() => harness.player?.cueCalls.length === 1);
    harness.player.emitState(PLAYER_STATES.CUED);
    assert.equal(await loading, true);

    const seeking = adapter.seek(44, target);
    await waitFor(() => harness.player?.cueCalls.length === 2);
    assert.deepEqual(harness.player.cueArgs[1], { videoId: target.externalId, startSeconds: 44 });
    assert.deepEqual(harness.player.seekCalls, []);
    assert.equal(harness.player.playCalls, 0);
    harness.player.emitState(PLAYER_STATES.CUED);
    await seeking;
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.CUED);
    assert.equal(harness.player.playCalls, 0);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('rapid CUED seeks serialize and re-cue only the latest requested position', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, false, 5);
    await waitFor(() => harness.player?.cueCalls.length === 1);
    harness.player.emitState(PLAYER_STATES.CUED);
    await loading;

    const olderSeek = adapter.seek(20, target);
    await waitFor(() => harness.player?.cueCalls.length === 2);
    const latestSeek = adapter.seek(83, target);
    assert.equal(harness.player.cueCalls.length, 2, 'a second cue must wait for the first cue confirmation');
    harness.player.emitState(PLAYER_STATES.CUED);
    await waitFor(() => harness.player?.cueCalls.length === 3);
    assert.deepEqual(harness.player.cueArgs[2], { videoId: target.externalId, startSeconds: 83 });
    harness.player.emitState(PLAYER_STATES.CUED);
    await Promise.all([olderSeek, latestSeek]);
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.CUED);
    assert.equal(harness.player.playCalls, 0);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('a superseded CUED seek is consumed by stop and dispose without unhandled rejection', async (t) => {
  for (const action of ['stop', 'dispose']) {
    await t.test(action, async () => {
      const harness = installYouTubeHarness();
      const adapter = new ListenYouTubeEmbedAdapter();
      const target = track('abcdefghijk');
      try {
        const loading = adapter.loadTrack(target, false, 1);
        await waitFor(() => harness.player?.cueCalls.length === 1);
        harness.player.emitState(PLAYER_STATES.CUED);
        await loading;
        const seek = adapter.seek(29, target);
        await waitFor(() => harness.player?.cueCalls.length === 2);
        const ending = action === 'stop' ? adapter.stop() : Promise.resolve();
        if (action === 'dispose') adapter.dispose();
        await Promise.all([seek, ending]);
        assert.equal(harness.hasTimeout(10000), false);
      } finally {
        adapter.dispose();
        harness.restore();
      }
    });
  }
});

test('YouTube autoplay block rejects the pending start instead of reporting success', async () => {
  const harness = installYouTubeHarness({ autoStart: false });
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, true);
    await waitFor(() => harness.player?.loadCalls.length === 1);
    harness.player.emitAutoplayBlocked();
    await assert.rejects(loading, /bloqueou o início/i);
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.UNSTARTED);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('playback start timeout is explicit when the player never enters PLAYING', async () => {
  const harness = installYouTubeHarness({ autoStart: false });
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, true);
    await waitFor(() => harness.player?.loadCalls.length === 1);
    harness.fireTimeout(20000);
    await assert.rejects(loading, /Tempo esgotado aguardando o início/i);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('healthy YouTube resume waits for PLAYING and stays pending through BUFFERING', async () => {
  const harness = installYouTubeHarness({ autoStart: false });
  const adapter = new ListenYouTubeEmbedAdapter();
  const target = track('abcdefghijk');
  try {
    const loading = adapter.loadTrack(target, false);
    await waitFor(() => harness.player?.cueCalls.length === 1);
    harness.player.emitState(PLAYER_STATES.CUED);
    await loading;
    const resumed = adapter.play();
    assert.equal(harness.player.playCalls, 1);
    harness.player.emitState(PLAYER_STATES.BUFFERING);
    let settled = false;
    void resumed.then(() => { settled = true; });
    await Promise.resolve();
    assert.equal(settled, false);
    harness.player.emitState(PLAYER_STATES.PLAYING);
    assert.equal(await resumed, true);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('stopVideo synchronous failure invalidates the player and quarantines failed destruction', async () => {
  const harness = installYouTubeHarness({ stopError: new Error('stop threw'), destroyError: new Error('destroy threw') });
  const adapter = new ListenYouTubeEmbedAdapter();
  const current = track('abcdefghijk');
  const next = track('lmnopqrstuv');
  try {
    assert.equal(await adapter.loadTrack(current, true), true);
    const player = harness.player;
    await assert.rejects(adapter.stop(), /invalidada, mas não pôde ser destruída/i);
    assert.equal(player.destroyCalls, 1);
    assert.equal(await adapter.loadTrack(next, true), false);
    assert.equal(harness.players.length, 1);
    player.destroyError = null;
    adapter.dispose();
    assert.equal(player.destroyCalls, 2);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('a stopVideo exception with successful destroy permits a fresh player on retry', async () => {
  const harness = installYouTubeHarness({ stopError: new Error('stop threw') });
  const adapter = new ListenYouTubeEmbedAdapter();
  const current = track('abcdefghijk');
  const next = track('lmnopqrstuv');
  try {
    assert.equal(await adapter.loadTrack(current, true), true);
    const previousPlayer = harness.player;
    await assert.rejects(adapter.stop(), /a instância foi invalidada/i);
    assert.equal(previousPlayer.destroyCalls, 1);
    assert.equal(await adapter.loadTrack(next, true), true);
    assert.notEqual(harness.player, previousPlayer);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('a synchronous cueVideoById exception clears its waiter and timeout', async () => {
  const harness = installYouTubeHarness({ cueError: new Error('cue failed synchronously') });
  const unavailable = [];
  const adapter = new ListenYouTubeEmbedAdapter({
    onUnavailable: (message) => unavailable.push(message),
  });
  try {
    const loading = adapter.loadTrack(track('abcdefghijk'), false, 52);
    await waitFor(() => harness.player !== null);

    assert.equal(await loading, false);
    assert.equal(harness.hasTimeout(10000), false);
    assert.equal(unavailable.length, 1);
    assert.match(unavailable[0], /cue failed synchronously/);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

test('stop and dispose cancel pending cue waiters without reporting unavailability', async (t) => {
  for (const action of ['stop', 'dispose']) {
    await t.test(action, async () => {
      const harness = installYouTubeHarness();
      const unavailable = [];
      const adapter = new ListenYouTubeEmbedAdapter({
        onUnavailable: (message) => unavailable.push(message),
      });
      try {
        const loading = adapter.loadTrack(track('abcdefghijk'), false, 38);
        await waitFor(() => harness.player?.cueCalls.length === 1);
        assert.equal(harness.hasTimeout(10000), true);

        if (action === 'stop') {
          const stopping = adapter.stop();
          assert.equal(await loading, false);
          await stopping;
        } else {
          adapter.dispose();
          assert.equal(await loading, false);
        }

        assert.equal(harness.hasTimeout(10000), false);
        assert.deepEqual(unavailable, []);
      } finally {
        adapter.dispose();
        harness.restore();
      }
    });
  }
});

test('YouTube cue and seek timeouts fail explicitly', async (t) => {
  await t.test('video preparation timeout', async () => {
    const harness = installYouTubeHarness();
    const unavailable = [];
    const adapter = new ListenYouTubeEmbedAdapter({ onUnavailable: (message) => unavailable.push(message) });
    try {
      const loading = adapter.loadTrack(track('abcdefghijk'), false);
      await waitFor(() => harness.player?.cueCalls.length === 1);
      harness.fireTimeout(10000);
      assert.equal(await loading, false);
      assert.match(unavailable[0], /preparação do vídeo/i);
    } finally {
      adapter.dispose();
      harness.restore();
    }
  });

  await t.test('position confirmation timeout', async () => {
    const harness = installYouTubeHarness();
    const adapter = new ListenYouTubeEmbedAdapter();
    const target = track('abcdefghijk');
    try {
      const loading = adapter.loadTrack(target, false);
      await waitFor(() => harness.player?.cueCalls.length === 1);
      harness.player.emitState(PLAYER_STATES.CUED);
      assert.equal(await loading, true);
      harness.player.emitState(PLAYER_STATES.PAUSED);

      const seeking = assert.rejects(adapter.seek(57, target), /Tempo esgotado aguardando a posição/i);
      harness.fireTimeout(5000);
      await seeking;
    } finally {
      adapter.dispose();
      harness.restore();
    }
  });
});

test('a late cue event from a superseded track cannot complete the newer cue', async () => {
  const harness = installYouTubeHarness();
  const adapter = new ListenYouTubeEmbedAdapter();
  const previous = track('abcdefghijk');
  const current = track('lmnopqrstuv');
  try {
    let previousSettled = false;
    const previousLoad = adapter.loadTrack(previous, false).then((result) => {
      previousSettled = true;
      return result;
    });
    await waitFor(() => harness.player?.cueCalls.length === 1);
    const previousPlayer = harness.player;

    let currentSettled = false;
    const currentLoad = adapter.loadTrack(current, false).then((result) => {
      currentSettled = true;
      return result;
    });
    await waitFor(() => harness.player?.cueCalls.length === 2);
    assert.equal(await previousLoad, false);
    assert.equal(previousSettled, true);
    assert.deepEqual(previousPlayer.cueCalls, [previous.externalId, current.externalId]);
    assert.deepEqual(previousPlayer.loadCalls, []);

    previousPlayer.emitState(PLAYER_STATES.CUED, { updateState: false });
    assert.equal(harness.player.getPlayerState(), PLAYER_STATES.UNSTARTED);
    assert.equal(currentSettled, false);
    harness.player.emitState(PLAYER_STATES.CUED);
    assert.equal(await currentLoad, true);
  } finally {
    adapter.dispose();
    harness.restore();
  }
});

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
    assert.deepEqual(received, ['play:abcdefghijk', 'play:lmnopqrstuv']);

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
    assert.deepEqual(received, ['play:abcdefghijk', 'play:lmnopqrstuv']);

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
