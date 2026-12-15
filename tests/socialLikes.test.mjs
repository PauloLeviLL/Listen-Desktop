import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const listenApi = await import('../src/services/listenApi.ts');
const { NowPlayingPanel } = await import('../src/components/NowPlayingPanel.tsx');
const { PlayerBar } = await import('../src/components/PlayerBar.tsx');

const response = (users, totalCount = users.length) => ({ users, totalCount });
const user = (username, displayName = username) => ({ username, displayName, avatarUrl: null });
const track = { provider: 'youtube', externalId: 'track-1', title: 'Track', artist: 'Artist', album: '', durationSeconds: 120, artworkUrl: null, streamUrl: '' };

test('social like text handles singular, visible names, remaining count, and empty results', () => {
  assert.equal(listenApi.formatFollowedTrackLikers(response([user('ana', 'Ana')])), 'Curtido por Ana');
  assert.equal(listenApi.formatFollowedTrackLikers(response([user('ana', 'Ana'), user('pedro', 'Pedro')])), 'Curtido por Ana e Pedro');
  assert.equal(listenApi.formatFollowedTrackLikers(response([user('ana', 'Ana'), user('pedro', 'Pedro'), user('bia', 'Bia')], 3)), 'Curtido por Ana, Pedro e Bia');
  assert.equal(listenApi.formatFollowedTrackLikers(response([user('ana', 'Ana'), user('pedro', 'Pedro'), user('bia', 'Bia')], 4)), 'Curtido por Ana, Pedro e mais 2');
  assert.equal(listenApi.formatFollowedTrackLikers(response([], 0)), null);
});

test('a response from a previous track or an unmounted request is rejected by the request guard', () => {
  const guard = new listenApi.FollowedTrackLikersRequestGuard();
  const oldRequest = guard.start();
  const currentRequest = guard.start();
  assert.equal(guard.isCurrent(oldRequest), false);
  assert.equal(guard.isCurrent(currentRequest), true);
  guard.cancel(currentRequest);
  assert.equal(guard.isCurrent(currentRequest), false);
});

test('followed likes use canonical track identity, bearer auth, single-flight, and account-scoped cache', async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  listenApi.setStoredToken('social-test-token');
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), authorization: options.headers.Authorization });
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { ok: true, status: 200, text: async () => JSON.stringify({ users: [user('ana', 'Ana')], totalCount: 1 }) };
  };
  try {
    const [first, duplicate] = await Promise.all([
      listenApi.getFollowedTrackLikers('user-a', 'youtube', 'track-1'),
      listenApi.getFollowedTrackLikers('user-a', 'youtube', 'track-1'),
    ]);
    assert.deepEqual(first, duplicate);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/social\/tracks\/youtube\/track-1\/followed-likers$/);
    assert.equal(calls[0].authorization, 'Bearer social-test-token');

    await listenApi.getFollowedTrackLikers('user-b', 'youtube', 'track-1');
    await listenApi.getFollowedTrackLikers('user-a', 'spotify', 'track-1');
    assert.equal(calls.length, 3);

    listenApi.setStoredToken('new-account-token');
    await listenApi.getFollowedTrackLikers('user-a', 'youtube', 'track-1');
    assert.equal(calls.length, 4);
    assert.equal(calls[3].authorization, 'Bearer new-account-token');
  } finally {
    globalThis.fetch = previousFetch;
    listenApi.setStoredToken(null);
  }
});

test('NowPlayingPanel and PlayerBar render the same compact social indicator and hide empty results', () => {
  const basePanelProps = {
    panel: 'nowPlaying', track, currentTime: 0, isLiked: false, queue: [], playlists: [],
    onClose() {}, onToggleLike() {}, onAddTrackToPlaylist() {}, onPlayTrack() {},
    onMoveQueueItem() {}, onRemoveQueueItem() {}, onSelectArtist() {},
  };
  const panelHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...basePanelProps,
    followedTrackLikers: response([user('ana', 'Ana'), user('pedro', 'Pedro')]),
  }));
  assert.match(panelHtml, /Curtido por Ana e Pedro/);
  const emptyPanelHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...basePanelProps, followedTrackLikers: response([], 0),
  }));
  assert.doesNotMatch(emptyPanelHtml, /Curtido por/);

  const playerHtml = renderToStaticMarkup(createElement(PlayerBar, {
    track, isPlaying: false, currentTime: 0, duration: 120, shuffle: false, repeat: 'off',
    isLiked: false, panel: null, volume: 50, muted: false,
    onToggleLike() {}, onToggleShuffle() {}, onPrev() {}, onTogglePlayPause() {},
    onNext() {}, onCycleRepeat() {}, onSeek() {}, onTogglePanel() {},
    onToggleSidebarPanel() {}, onToggleMute() {}, onChangeVolume() {},
    followedTrackLikers: response([user('ana', 'Ana')]),
  }));
  assert.match(playerHtml, /Curtido por Ana/);
});
