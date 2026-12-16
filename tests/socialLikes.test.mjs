import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const listenApi = await import('../src/services/listenApi.ts');
const { NowPlayingPanel } = await import('../src/components/NowPlayingPanel.tsx');
const { PlayerBar } = await import('../src/components/PlayerBar.tsx');
const { AvatarGroup } = await import('../src/components/ui/avatar-group.tsx');
const albumTheme = await import('../src/utils/albumArtworkTheme.ts');
const { LibraryDock } = await import('../src/components/LibraryDock.tsx');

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
    onMoveQueueItem() {}, onRemoveQueueItem() {}, onSelectArtist() {}, onOpenUser() {},
  };
  const panelHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...basePanelProps,
    followedTrackLikers: response([user('ana', 'Ana'), user('pedro', 'Pedro')]),
  }));
  assert.match(panelHtml, /Curtido por/);
  assert.match(panelHtml, /aria-label="Curtido por Ana e Pedro"/);
  assert.match(panelHtml, /Abrir perfil público de @ana/);
  const emptyPanelHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...basePanelProps, followedTrackLikers: response([], 0),
  }));
  assert.doesNotMatch(emptyPanelHtml, /Curtido por/);

  const playerHtml = renderToStaticMarkup(createElement(PlayerBar, {
    track, isPlaying: false, currentTime: 0, duration: 120, shuffle: false, repeat: 'off',
    isLiked: false, panel: null, volume: 50, muted: false,
    onToggleLike() {}, onToggleShuffle() {}, onPrev() {}, onTogglePlayPause() {},
    onNext() {}, onCycleRepeat() {}, onSeek() {}, onTogglePanel() {},
    onToggleSidebarPanel() {}, onToggleMute() {}, onChangeVolume() {}, onOpenUser() {},
    followedTrackLikers: response([user('ana', 'Ana')]),
  }));
  assert.match(playerHtml, /Curtido por/);
  assert.match(playerHtml, /Abrir perfil público de @ana/);
  assert.match(playerHtml, /aria-label="Curtido por Ana"/);

  const emptyPlayerHtml = renderToStaticMarkup(createElement(PlayerBar, {
    track, isPlaying: false, currentTime: 0, duration: 120, shuffle: false, repeat: 'off',
    isLiked: false, panel: null, volume: 50, muted: false,
    onToggleLike() {}, onToggleShuffle() {}, onPrev() {}, onTogglePlayPause() {},
    onNext() {}, onCycleRepeat() {}, onSeek() {}, onTogglePanel() {},
    onToggleSidebarPanel() {}, onToggleMute() {}, onChangeVolume() {}, onOpenUser() {},
    followedTrackLikers: response([], 0),
  }));
  assert.doesNotMatch(emptyPlayerHtml, /Curtido por/);
});

test('NowPlayingPanel places the three-stop gradient on the outer playback screen only', () => {
  const props = {
    panel: 'nowPlaying', track, currentTime: 0, isLiked: false, queue: [], playlists: [],
    onClose() {}, onToggleLike() {}, onAddTrackToPlaylist() {}, onPlayTrack() {},
    onMoveQueueItem() {}, onRemoveQueueItem() {}, onSelectArtist() {}, onOpenUser() {},
  };
  const playbackHtml = renderToStaticMarkup(createElement(NowPlayingPanel, props));

  assert.match(
    playbackHtml,
    /<aside[^>]*style="background-image:linear-gradient\(to bottom, #1f2933 0%, #12171d 50%, #000000 100%\)"/,
  );
  assert.match(playbackHtml, /<aside[^>]*class="[^"]*rounded-xl border-0 outline-none ring-0 shadow-none bg-panel/);
  assert.doesNotMatch(playbackHtml.match(/<aside[^>]*>/)?.[0] ?? '', /border-white|ring-white|outline-white|shadow-(?!none)/);
  assert.match(playbackHtml, /class="no-scrollbar flex-1 space-y-5 overflow-y-auto p-4\.5"/);
  assert.match(playbackHtml, /class="max-h-88[^\"]*rounded-xl border border-white\/10/);
  assert.equal((playbackHtml.match(/linear-gradient\(to bottom/g) ?? []).length, 1);
  assert.match(playbackHtml, /style="background-color:#26323e;color:#ffffff" class="max-h-88/);
  assert.doesNotMatch(playbackHtml, /background-color:#000000|bg-\[#0d0d10\]/);
  assert.match(playbackHtml, /text-white/);

  const queueHtml = renderToStaticMarkup(createElement(NowPlayingPanel, { ...props, panel: 'queue' }));
  assert.doesNotMatch(queueHtml, /linear-gradient\(to bottom/);
});

test('LibraryDock keeps its centered fixed position and sits 24px above the original offset', () => {
  const dockHtml = renderToStaticMarkup(createElement(LibraryDock, {
    expanded: false,
    likedTracks: [],
    trendingTracks: [],
    localTracks: [],
    downloadEntries: {},
    offlineCollections: {},
    downloadedRecords: {},
    playlists: [],
    selectedPlaylistId: null,
    activeFilter: null,
    currentTrackKey: null,
    isPlaying: false,
    onToggleExpanded() {},
    onSelectFilter() {},
    onOpenLikesTab() {},
    onSelectPlaylist() {},
    onOpenCreatePlaylistPage() {},
    onCreatePlaylist: async () => {},
    onFocusSearch() {},
    onImportLocalFiles() {},
    onPlayTrack() {},
    onRetryTrackDownload() {},
    onCancelTrackDownload() {},
    onRetryCollectionFailed() {},
    onNotify() {},
  }));

  assert.match(dockHtml, /class="pointer-events-none fixed bottom-29 left-1\/2/);
});

test('PlayerBar uses the lyrics card accent, preserves progress tint, and keeps fallback without a track', () => {
  const baseProps = {
    track, isPlaying: false, currentTime: 30, duration: 120, shuffle: false, repeat: 'off',
    isLiked: false, panel: null, volume: 50, muted: false,
    onToggleLike() {}, onToggleShuffle() {}, onPrev() {}, onTogglePlayPause() {},
    onNext() {}, onCycleRepeat() {}, onSeek() {}, onTogglePanel() {},
    onToggleSidebarPanel() {}, onToggleMute() {}, onChangeVolume() {}, onOpenUser() {},
  };
  const redTheme = albumTheme.createAlbumArtworkTheme('#5f2020');
  const blueTheme = albumTheme.createAlbumArtworkTheme('#0040d0');
  const redHtml = renderToStaticMarkup(createElement(PlayerBar, {
    ...baseProps,
    artworkTheme: redTheme,
    followedTrackLikers: response([user('ana', 'Ana')]),
  }));
  const blueHtml = renderToStaticMarkup(createElement(PlayerBar, { ...baseProps, artworkTheme: blueTheme }));

  const playerBackground = redHtml.match(/<div style="background-color:(#[0-9a-f]{6})"/)?.[1];
  assert.equal(playerBackground, redTheme.lyricsAccent);
  assert.match(redHtml, /--player-progress-color:color-mix\(in srgb, #5f2020 48%, white\)/);
  assert.match(redHtml, /style="--fill:25%;--player-progress-color:/);
  assert.match(redHtml, /text-sm font-semibold text-white">Track/);
  assert.match(redHtml, /text-xs text-white">Artist/);
  assert.match(redHtml, /text-right text-xs tabular-nums text-white">0:30/);
  assert.match(redHtml, /text-2xs text-white/);
  assert.notEqual(redTheme.middle, blueTheme.middle);
  assert.notEqual(redHtml.match(/--player-progress-color:[^\"]+/)[0], blueHtml.match(/--player-progress-color:[^\"]+/)[0]);
  assert.match(redHtml, /aria-label="Progresso da faixa"/);
  assert.match(redHtml, /aria-label="Reproduzir"/);
  assert.match(redHtml, /aria-label="Próxima"/);

  const lyricsPanelHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    panel: 'nowPlaying', track, artworkTheme: redTheme, currentTime: 0, isLiked: false,
    queue: [], playlists: [], onClose() {}, onToggleLike() {}, onAddTrackToPlaylist() {},
    onPlayTrack() {}, onMoveQueueItem() {}, onRemoveQueueItem() {}, onSelectArtist() {}, onOpenUser() {},
  }));
  const lyricsCardBackground = lyricsPanelHtml.match(/style="background-color:(#[0-9a-f]{6});color:[^"]+" class="max-h-88/)?.[1];
  assert.equal(lyricsCardBackground, playerBackground);

  const fallbackHtml = renderToStaticMarkup(createElement(PlayerBar, { ...baseProps, track: null }));
  assert.match(fallbackHtml, /class="grid h-22[^\"]*bg-\[#0d0d10\]/);
  assert.doesNotMatch(fallbackHtml, /--player-progress-color/);
});

test('AvatarGroup preserves order, limits visible users, and reports remaining followed likers', () => {
  const users = ['ana', 'pedro', 'bia', 'leo', 'lu'].map((username) => ({
    id: username,
    username,
    src: `https://images.example.test/${username}.jpg`,
    alt: username,
    label: username,
  }));
  const html = renderToStaticMarkup(createElement(AvatarGroup, {
    avatars: users,
    totalCount: 5,
    maxVisible: 3,
    onAvatarClick() {},
  }));

  assert.equal((html.match(/<button/g) ?? []).length, 3);
  assert.match(html, /src="https:\/\/images\.example\.test\/ana\.jpg"/);
  assert.ok(html.indexOf('Abrir perfil público de @ana') < html.indexOf('Abrir perfil público de @pedro'));
  assert.ok(html.indexOf('Abrir perfil público de @pedro') < html.indexOf('Abrir perfil público de @bia'));
  assert.match(html, />\+2<\/span>/);
  assert.doesNotMatch(html, /Abrir perfil público de @leo/);
});

test('AvatarGroup removes duplicate usernames and renders initials when no photo exists', () => {
  const html = renderToStaticMarkup(createElement(AvatarGroup, {
    avatars: [
      { id: 'ana', username: 'ana', src: null, alt: 'Ana Souza', label: 'Ana Souza' },
      { id: 'ana-duplicate', username: 'ANA', src: null, alt: 'Ana duplicada', label: 'Ana duplicada' },
    ],
    onAvatarClick() {},
  }));

  assert.equal((html.match(/<button/g) ?? []).length, 1);
  assert.match(html, />AS<\/span>/);
});

test('AvatarGroup uses the shared Google avatar URL normalizer', () => {
  const html = renderToStaticMarkup(createElement(AvatarGroup, {
    avatars: [{
      id: 'ana',
      username: 'ana',
      src: 'https://lh3.googleusercontent.com/a/profile=s96-c',
      alt: 'Ana',
    }],
    onAvatarClick() {},
  }));

  assert.match(html, /src="https:\/\/lh3\.googleusercontent\.com\/a\/profile=s512-c"/);
  assert.match(html, /object-cover/);
});
