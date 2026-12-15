import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const listenApi = await import('../src/services/listenApi.ts');
const { CatalogFeed } = await import('../src/components/CatalogFeed.tsx');
const { PublicListenUserPage, PublicProfileSectionFrame } = await import('../src/components/PublicListenUserPage.tsx');

const TOKEN_STORAGE_KEY = 'listen.auth.token';

function captureFetch() {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  return {
    replace(fetchImplementation) {
      globalThis.fetch = fetchImplementation;
    },
    restore() {
      if (descriptor) Object.defineProperty(globalThis, 'fetch', descriptor);
      else delete globalThis.fetch;
    },
  };
}

function captureStoredToken() {
  const localToken = globalThis.window?.localStorage?.getItem(TOKEN_STORAGE_KEY) ?? null;
  const sessionToken = globalThis.window?.sessionStorage?.getItem(TOKEN_STORAGE_KEY) ?? null;
  const token = listenApi.getStoredToken();
  return () => {
    listenApi.setStoredToken(token, localToken !== null);
    if (globalThis.window?.localStorage && globalThis.window?.sessionStorage) {
      globalThis.window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      globalThis.window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      if (localToken !== null) globalThis.window.localStorage.setItem(TOKEN_STORAGE_KEY, localToken);
      if (sessionToken !== null) globalThis.window.sessionStorage.setItem(TOKEN_STORAGE_KEY, sessionToken);
    }
  };
}

const publicUser = (username, displayName) => ({
  username,
  displayName,
  avatarUrl: null,
  followersCount: 3,
  followingCount: 2,
});
const track = {
  provider: 'youtube',
  externalId: 'same-name-track',
  title: 'Ana Song',
  artist: 'Ana',
  album: 'Album',
  durationSeconds: 180,
  artworkUrl: null,
  streamUrl: '',
};

test('user search sends username and display-name queries through the central service with JWT', async () => {
  const fetchState = captureFetch();
  const restoreToken = captureStoredToken();
  const requests = [];
  listenApi.setStoredToken('user-search-token');
  fetchState.replace(async (url, options) => {
    const parsed = new URL(String(url));
    requests.push({ url: parsed, authorization: options.headers.Authorization });
    const query = parsed.searchParams.get('q');
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        users: query === 'ana_01' ? [publicUser('ana_01', 'Ana Souza')] : [publicUser('anapaula', 'Ana Paula')],
        offset: 0,
        limit: 20,
      }),
    };
  });

  try {
    const byUsername = await listenApi.searchListenUsers('ana_01');
    const byDisplayName = await listenApi.searchListenUsers('Ana Paula');
    assert.equal(byUsername[0].username, 'ana_01');
    assert.equal(byDisplayName[0].displayName, 'Ana Paula');
    assert.deepEqual(requests.map(({ url }) => url.searchParams.get('q')), ['ana_01', 'Ana Paula']);
    assert.equal(requests[0].url.searchParams.get('limit'), '20');
    assert.equal(requests[0].authorization, 'Bearer user-search-token');
  } finally {
    fetchState.restore();
    restoreToken();
  }
});

test('user search enforces the two-character minimum, accepts empty results, and surfaces HTTP errors', async () => {
  const fetchState = captureFetch();
  let calls = 0;
  fetchState.replace(async (_url) => {
    calls += 1;
    if (calls === 1) return { ok: true, status: 200, text: async () => JSON.stringify({ users: [], offset: 0, limit: 20 }) };
    return { ok: false, status: 503, text: async () => JSON.stringify({ title: 'Unavailable' }) };
  });
  try {
    assert.deepEqual(await listenApi.searchListenUsers(' a '), []);
    assert.equal(calls, 0);
    assert.deepEqual(await listenApi.searchListenUsers('nobody-unique'), []);
    await assert.rejects(listenApi.searchListenUsers('failure-unique'), /Unavailable/);
    assert.equal(calls, 2);
  } finally {
    fetchState.restore();
  }
});

test('late results from an older real user search cannot replace the newest results', async () => {
  const fetchState = captureFetch();
  const pending = new Map();
  fetchState.replace((url) => new Promise((resolve) => {
    const query = new URL(String(url)).searchParams.get('q');
    pending.set(query, () => resolve({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ users: [publicUser(query, query)], offset: 0, limit: 20 }),
    }));
  }));

  const results = [];
  let currentRequestId = 0;
  const oldController = new AbortController();
  const oldRequestId = ++currentRequestId;
  const oldRequest = listenApi.searchListenUsers('old-query-unique', oldController.signal)
    .then((users) => {
      if (listenApi.isCurrentSearchRequest(oldRequestId, currentRequestId, oldController.signal)) results.splice(0, results.length, ...users);
    });

  const latestController = new AbortController();
  oldController.abort();
  const latestRequestId = ++currentRequestId;
  const latestRequest = listenApi.searchListenUsers('latest-query-unique', latestController.signal)
    .then((users) => {
      if (listenApi.isCurrentSearchRequest(latestRequestId, currentRequestId, latestController.signal)) results.splice(0, results.length, ...users);
    });

  try {
    pending.get('latest-query-unique')();
    await latestRequest;
    pending.get('old-query-unique')();
    await oldRequest;
    assert.deepEqual(results.map((user) => user.username), ['latest-query-unique']);
  } finally {
    latestController.abort();
    fetchState.restore();
  }
});

test('aborting a user search cancels the fetch request with its AbortSignal', async () => {
  const fetchState = captureFetch();
  const controller = new AbortController();
  let observedSignal;
  let abortObserved = false;
  fetchState.replace((_url, options) => new Promise((_resolve, reject) => {
    observedSignal = options.signal;
    options.signal.addEventListener('abort', () => {
      abortObserved = true;
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    }, { once: true });
  }));

  try {
    const request = listenApi.searchListenUsers('abort-query-unique', controller.signal);
    controller.abort();
    await assert.rejects(request, { name: 'AbortError' });
    assert.equal(observedSignal.aborted, true);
    assert.equal(abortObserved, true);
  } finally {
    fetchState.restore();
  }
});

test('Listen users stay separate from same-name YouTube artists and music, including user API errors', () => {
  const html = renderToStaticMarkup(createElement(CatalogFeed, {
    section: 'Tudo',
    searchQuery: 'Ana',
    trendingTracks: [],
    recommendationShelves: [],
    recommendedAlbums: [],
    searchOverview: {
      query: 'Ana',
      artists: [{ id: 'youtube-artist-ana', name: 'Ana', subtitle: 'Canal do YouTube', avatarUrl: '' }],
      albums: [],
      tracks: [track],
    },
    searchUsers: [publicUser('ana_listen', 'Ana')],
    likedTracks: [],
    historyTracks: [],
    queueTracks: [],
    playlists: [],
    currentTrackKey: null,
    isPlaying: false,
    isLoading: false,
    error: null,
    likedIds: new Set(),
    onSelectSection() {},
    onPlayTrack() {},
    onDownloadTrack() {},
    onOpenAlbum() {},
    onPlayAlbum() {},
    onQueueTrack() {},
    onQueueShelf() {},
    onSelectArtist() {},
    onOpenUser() {},
    onToggleLike() {},
    onClearHistory() {},
    onAddTrackToPlaylist() {},
    onQuickCreatePlaylistAndAdd() {},
  }));

  assert.match(html, /Usuários da Listen/);
  assert.match(html, /@ana_listen/);
  assert.match(html, /Canal do YouTube/);
  assert.match(html, /Ana Song/);

  const failedUsersHtml = renderToStaticMarkup(createElement(CatalogFeed, {
    section: 'Tudo',
    searchQuery: 'Ana',
    trendingTracks: [],
    recommendationShelves: [],
    recommendedAlbums: [],
    searchOverview: {
      query: 'Ana',
      artists: [{ id: 'youtube-artist-ana', name: 'Ana', subtitle: 'Canal do YouTube', avatarUrl: '' }],
      albums: [],
      tracks: [track],
    },
    searchUsers: [],
    searchUsersError: 'Falha independente da busca musical',
    likedTracks: [],
    historyTracks: [],
    queueTracks: [],
    playlists: [],
    currentTrackKey: null,
    isPlaying: false,
    isLoading: false,
    error: null,
    likedIds: new Set(),
    onSelectSection() {}, onPlayTrack() {}, onDownloadTrack() {}, onOpenAlbum() {},
    onPlayAlbum() {}, onQueueTrack() {}, onQueueShelf() {}, onSelectArtist() {},
    onOpenUser() {}, onToggleLike() {}, onClearHistory() {},
    onAddTrackToPlaylist() {}, onQuickCreatePlaylistAndAdd() {},
  }));
  assert.match(failedUsersHtml, /Não foi possível carregar usuários da Listen/);
  assert.match(failedUsersHtml, /Ana Song/);
});

test('public user navigation displays and identifies the profile by username', () => {
  const html = renderToStaticMarkup(createElement(PublicListenUserPage, {
    username: 'ana_listen',
    profile: publicUser('ana_listen', 'Ana Souza'),
    isLoading: false,
    error: null,
    currentTrackKey: null,
    isPlaying: false,
    likedIds: new Set(),
    onBack() {},
    onRetry() {},
    onPlayTrack() {},
    onQueueTrack() {},
    onToggleLike() {},
  }));
  assert.match(html, /Perfil público/);
  assert.match(html, /Ana Souza/);
  assert.match(html, /@ana_listen/);
  assert.doesNotMatch(html, /youtube-artist-ana/);
});

test('public profile sections render independent empty and retry states', () => {
  const empty = renderToStaticMarkup(createElement(PublicProfileSectionFrame, {
    title: 'Músicas curtidas',
    state: { status: 'loaded', items: [] },
    emptyMessage: 'Nenhuma curtida pública.',
    onRetry() {},
    children: () => null,
  }));
  const failed = renderToStaticMarkup(createElement(PublicProfileSectionFrame, {
    title: 'Playlists públicas',
    state: { status: 'error', items: [] },
    emptyMessage: 'Nenhuma playlist pública.',
    onRetry() {},
    children: () => null,
  }));
  assert.match(empty, /Nenhuma curtida pública/);
  assert.doesNotMatch(empty, /Tentar novamente/);
  assert.match(failed, /Não foi possível carregar esta seção/);
  assert.match(failed, /Tentar novamente/);
  assert.doesNotMatch(failed, /Nenhuma playlist pública/);
});

test('public profile content services use the three public endpoints and preserve API ordering', async () => {
  const fetchState = captureFetch();
  const requests = [];
  const responseData = {
    'top-tracks': [
      { provider: 'youtube', externalId: 'top-first', title: 'First', artist: 'Artist', album: '', durationSeconds: 180, artworkUrl: null },
      { provider: 'youtube', externalId: 'top-second', title: 'Second', artist: 'Artist', album: '', durationSeconds: 200, artworkUrl: null },
    ],
    likes: [{ provider: 'youtube', externalId: 'liked-first', title: 'Liked', artist: 'Artist', album: '', durationSeconds: 190, artworkUrl: null }],
    playlists: [{ id: 'public-playlist', name: 'Public Mix', description: 'Visible list', trackCount: 4, coverUrl: 'https://img.test/cover.jpg', updatedAtUtc: '2026-11-01T00:00:00Z' }],
  };
  fetchState.replace(async (url) => {
    const parsed = new URL(String(url));
    requests.push(parsed);
    const section = parsed.pathname.split('/').at(-1);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ items: responseData[section], offset: 0, limit: 50, totalCount: responseData[section].length }),
    };
  });

  try {
    const [topTracks, likes, playlists] = await Promise.all([
      listenApi.getPublicProfileTopTracks('public-content-user'),
      listenApi.getPublicProfileLikes('public-content-user'),
      listenApi.getPublicProfilePlaylists('public-content-user'),
    ]);
    assert.deepEqual(topTracks.items.map((track) => track.externalId), ['top-first', 'top-second']);
    assert.equal(likes.items[0].title, 'Liked');
    assert.equal(playlists.items[0].coverUrl, 'https://img.test/cover.jpg');
    assert.deepEqual(requests.map((url) => url.pathname.split('/').at(-1)).sort(), ['likes', 'playlists', 'top-tracks']);
    assert.ok(requests.every((url) => url.pathname.startsWith('/api/users/public-content-user/')));
    assert.ok(requests.every((url) => url.searchParams.get('offset') === '0' && url.searchParams.get('limit') === '50'));
    assert.ok(requests.every((url) => !url.pathname.includes('/api/playlists/')));
  } finally {
    fetchState.restore();
  }
});

test('a failed public profile section does not prevent other sections from loading', async () => {
  const fetchState = captureFetch();
  fetchState.replace(async (url) => {
    const section = new URL(String(url)).pathname.split('/').at(-1);
    if (section === 'top-tracks') {
      return { ok: false, status: 503, text: async () => JSON.stringify({ title: 'Top tracks unavailable' }) };
    }
    const items = section === 'likes'
      ? [{ provider: 'youtube', externalId: 'independent-like', title: 'Independent', artist: 'Artist', album: '', durationSeconds: 180, artworkUrl: null }]
      : [];
    return { ok: true, status: 200, text: async () => JSON.stringify({ items, offset: 0, limit: 50, totalCount: items.length }) };
  });

  try {
    const results = await Promise.allSettled([
      listenApi.getPublicProfileTopTracks('isolated-sections-user'),
      listenApi.getPublicProfileLikes('isolated-sections-user'),
      listenApi.getPublicProfilePlaylists('isolated-sections-user'),
    ]);
    assert.equal(results[0].status, 'rejected');
    assert.equal(results[1].status, 'fulfilled');
    assert.equal(results[1].value.items[0].title, 'Independent');
    assert.equal(results[2].status, 'fulfilled');
    assert.deepEqual(results[2].value.items, []);
  } finally {
    fetchState.restore();
  }
});

test('failed profile lookup can be retried and the retry loads the public profile', async () => {
  const fetchState = captureFetch();
  const restoreToken = captureStoredToken();
  let calls = 0;
  let requestedUrl = '';
  fetchState.replace(async (url) => {
    calls += 1;
    requestedUrl = String(url);
    if (calls === 1) return { ok: false, status: 503, text: async () => JSON.stringify({ title: 'Unavailable' }) };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(publicUser('retry-user', 'Retry User')),
    };
  });

  try {
    await assert.rejects(listenApi.getPublicListenUser('retry-user'), /Unavailable/);
    const profile = await listenApi.getPublicListenUser('retry-user');
    assert.equal(new URL(requestedUrl).pathname, '/api/users/retry-user');
    assert.equal(profile.username, 'retry-user');
    assert.equal(calls, 2);

    const failedMarkup = renderToStaticMarkup(createElement(PublicListenUserPage, {
      username: 'retry-user',
      profile: null,
      isLoading: false,
      error: 'Não foi possível carregar este perfil público.',
      currentTrackKey: null,
      isPlaying: false,
      likedIds: new Set(),
      onBack() {},
      onRetry() {},
      onPlayTrack() {},
      onQueueTrack() {},
      onToggleLike() {},
    }));
    assert.match(failedMarkup, /Perfil indisponível/);
    assert.match(failedMarkup, /Tentar novamente/);

    const loadedMarkup = renderToStaticMarkup(createElement(PublicListenUserPage, {
      username: 'retry-user',
      profile,
      isLoading: false,
      error: null,
      currentTrackKey: null,
      isPlaying: false,
      likedIds: new Set(),
      onBack() {},
      onRetry() {},
      onPlayTrack() {},
      onQueueTrack() {},
      onToggleLike() {},
    }));
    assert.match(loadedMarkup, /Retry User/);
  } finally {
    fetchState.restore();
    restoreToken();
  }
});
