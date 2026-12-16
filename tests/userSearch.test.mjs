import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const listenApi = await import('../src/services/listenApi.ts');
const { CatalogFeed } = await import('../src/components/CatalogFeed.tsx');
const { SEARCH_RESULT_TABS, getVisibleSearchCategories } = await import('../src/utils/searchResultTabs.ts');
const { UserProfileSidebar } = await import('../src/components/ui/menu.tsx');
const { PublicListenUserPage, PublicProfileSectionFrame, PublicPlaylistsSection, ProfileLikesView } = await import('../src/components/PublicListenUserPage.tsx');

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
  assert.match(html, /size-11[^>]*>AN<\/span>/);

  const filterLabels = [...html.matchAll(/<button[^>]*class="[^"]*h-9 shrink-0 rounded-full[^"]*"[^>]*>(.*?)<\/button>/g)]
    .map(([, label]) => label);
  assert.deepEqual(filterLabels, ['Tudo', 'Contas', 'Artistas', 'Músicas', 'Álbuns']);
  assert.deepEqual(SEARCH_RESULT_TABS, ['Tudo', 'Contas', 'Artistas', 'Músicas', 'Álbuns']);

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

test('global search filters expose all categories under Tudo and isolate each selected category', () => {
  assert.deepEqual(getVisibleSearchCategories('Tudo'), {
    Contas: true,
    Artistas: true,
    Músicas: true,
    Álbuns: true,
  });

  for (const category of ['Contas', 'Artistas', 'Músicas', 'Álbuns']) {
    const visibility = getVisibleSearchCategories(category);
    assert.equal(Object.values(visibility).filter(Boolean).length, 1);
    assert.equal(visibility[category], true);
  }
});

test('public user navigation displays and identifies the profile by username', () => {
  const html = renderToStaticMarkup(createElement(PublicListenUserPage, {
    username: 'ana_listen',
    profile: { ...publicUser('ana_listen', 'Ana Souza'), avatarUrl: 'https://lh3.googleusercontent.com/a/profile=s96-c' },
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
  assert.match(html, /src=\"https:\/\/lh3\.googleusercontent\.com\/a\/profile=s512-c\"/);
  assert.match(html, /class=\"size-full object-cover\"/);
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
    assert.ok(requests.every((url) => url.searchParams.get('offset') === '0'));
    assert.ok(requests.filter((url) => url.pathname.endsWith('/top-tracks')).every((url) => url.searchParams.get('limit') === '5'));
    assert.ok(requests.filter((url) => !url.pathname.endsWith('/top-tracks')).every((url) => url.searchParams.get('limit') === '50'));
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

test('user search excludes the authenticated user by username without removing similar users', async () => {
  const fetchState = captureFetch();
  fetchState.replace(async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({
      users: [
        publicUser('ana_listen', 'Ana Souza'),
        publicUser('anapaula', 'Ana Paula'),
        publicUser('ana_01', 'Ana Souza'),
      ],
      offset: 0,
      limit: 20,
    }),
  }));

  try {
    const filtered = await listenApi.searchListenUsers('ana-exclude-unique', undefined, 'ANA_LISTEN');
    assert.deepEqual(filtered.map((user) => user.username), ['anapaula', 'ana_01']);

    const unfiltered = await listenApi.searchListenUsers('ana-exclude-unique');
    assert.deepEqual(unfiltered.map((user) => user.username), ['ana_listen', 'anapaula', 'ana_01']);
  } finally {
    fetchState.restore();
  }
});

test('getMyPublicProfile uses the authenticated users/me endpoint', async () => {
  const fetchState = captureFetch();
  const restoreToken = captureStoredToken();
  listenApi.setStoredToken('my-profile-token');
  let requestedUrl = '';
  let authorization = '';
  fetchState.replace(async (url, options) => {
    requestedUrl = String(url);
    authorization = options.headers.Authorization;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(publicUser('me_user', 'Me User')),
    };
  });

  try {
    const profile = await listenApi.getMyPublicProfile();
    assert.equal(new URL(requestedUrl).pathname, '/api/users/me');
    assert.equal(authorization, 'Bearer my-profile-token');
    assert.equal(profile.username, 'me_user');
  } finally {
    fetchState.restore();
    restoreToken();
  }
});

test('follow services read status and toggle following through the real endpoints', async () => {
  const fetchState = captureFetch();
  const restoreToken = captureStoredToken();
  listenApi.setStoredToken('follow-token');
  const requests = [];
  fetchState.replace(async (url, options) => {
    requests.push({ url: new URL(String(url)), method: options.method ?? 'GET' });
    if ((options.method ?? 'GET') === 'GET') {
      return { ok: true, status: 200, text: async () => JSON.stringify({ isFollowing: true }) };
    }
    return { ok: true, status: 204, text: async () => '' };
  });

  try {
    assert.equal(await listenApi.getFollowStatus('someone'), true);
    await listenApi.followListenUser('someone');
    await listenApi.unfollowListenUser('someone');
    assert.deepEqual(requests.map(({ url }) => url.pathname), [
      '/api/users/someone/follow',
      '/api/users/someone/follow',
      '/api/users/someone/follow',
    ]);
    assert.deepEqual(requests.map(({ method }) => method), ['GET', 'POST', 'DELETE']);
  } finally {
    fetchState.restore();
    restoreToken();
  }
});

test('top tracks request asks the API for exactly five and likes paginate with totalCount', async () => {
  const fetchState = captureFetch();
  const allTopTracks = Array.from({ length: 7 }, (_, index) => ({
    provider: 'youtube', externalId: `top-${index}`, title: `Top ${index}`, artist: 'Artist', album: '', durationSeconds: 180, artworkUrl: null,
  }));
  const allLikes = Array.from({ length: 5 }, (_, index) => ({
    provider: 'youtube', externalId: `like-${index}`, title: `Like ${index}`, artist: 'Artist', album: '', durationSeconds: 180, artworkUrl: null,
  }));
  const requests = [];
  fetchState.replace(async (url) => {
    const parsed = new URL(String(url));
    requests.push(parsed);
    const offset = Number(parsed.searchParams.get('offset') ?? 0);
    const limit = Number(parsed.searchParams.get('limit') ?? 50);
    const dataset = parsed.pathname.endsWith('/top-tracks') ? allTopTracks : allLikes;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        items: dataset.slice(offset, offset + limit),
        offset,
        limit,
        totalCount: dataset.length,
      }),
    };
  });

  try {
    const topTracks = await listenApi.getPublicProfileTopTracks('paginate-user');
    assert.equal(topTracks.items.length, 5);
    assert.ok(requests.some((url) => url.pathname.endsWith('/top-tracks') && url.searchParams.get('limit') === '5'));

    const firstPage = await listenApi.getPublicProfileLikes('paginate-user', 0, 2);
    const secondPage = await listenApi.getPublicProfileLikes('paginate-user', 2, 2);
    assert.deepEqual(firstPage.items.map((track) => track.externalId), ['like-0', 'like-1']);
    assert.deepEqual(secondPage.items.map((track) => track.externalId), ['like-2', 'like-3']);
    assert.equal(secondPage.totalCount, 5);
  } finally {
    fetchState.restore();
  }
});

const renderPublicPage = (overrides = {}) => renderToStaticMarkup(createElement(PublicListenUserPage, {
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
  ...overrides,
}));

test('missing profile and account avatars render their existing initials fallback', () => {
  const profile = renderPublicPage({
    profile: { ...publicUser('ana_listen', 'Ana Souza'), avatarUrl: null },
  });
  assert.match(profile, /text-4xl font-bold text-zinc-400[^>]*>AS<\/span>/);
  assert.doesNotMatch(profile, /src=\"https:\/\/lh3\.googleusercontent\.com/);

  const accountSidebar = renderToStaticMarkup(createElement(UserProfileSidebar, {
    user: { name: 'Ana Souza', email: 'ana@example.test', initials: 'AS' },
    navItems: [],
    logoutItem: { icon: null, label: 'Sair', onClick() {} },
  }));
  assert.match(accountSidebar, /size-10 shrink-0 items-center[^>]*>AS<\/span>/);
});

test('follow button shows a loading state for other profiles and is absent otherwise', () => {
  const otherProfile = renderPublicPage({ isAuthenticated: true, isOwnProfile: false });
  assert.match(otherProfile, /Carregando…/);
  assert.doesNotMatch(otherProfile, />Seguir</);
  assert.doesNotMatch(otherProfile, />Seguindo</);

  const ownProfile = renderPublicPage({ isAuthenticated: true, isOwnProfile: true });
  assert.doesNotMatch(ownProfile, /Carregando…/);
  assert.doesNotMatch(ownProfile, />Seguir</);
  assert.doesNotMatch(ownProfile, />Seguindo</);
  assert.doesNotMatch(ownProfile, />Tentar novamente</);

  const anonymous = renderPublicPage({ isAuthenticated: false, isOwnProfile: false });
  assert.doesNotMatch(anonymous, /Carregando…/);
  assert.doesNotMatch(anonymous, />Seguir</);
});

test('liked pages only append when the late response still matches the current profile, version and offset', () => {
  const loaded = { username: 'ana_listen', version: 2, status: 'loaded', items: [{}, {}] };

  assert.equal(listenApi.canAppendPublicProfileLikesPage(loaded, 'ana_listen', 2, 2), true);

  // Delayed response from a previous profile must not append.
  assert.equal(listenApi.canAppendPublicProfileLikesPage(loaded, 'other_user', 2, 2), false);

  // Delayed response from before a first-page retry must not append.
  assert.equal(listenApi.canAppendPublicProfileLikesPage(loaded, 'ana_listen', 1, 2), false);

  // A page that arrives after the list already grew would duplicate entries.
  assert.equal(listenApi.canAppendPublicProfileLikesPage({ ...loaded, items: [{}, {}, {}] }, 'ana_listen', 2, 2), false);

  // An out-of-order page ahead of the loaded items must not append.
  assert.equal(listenApi.canAppendPublicProfileLikesPage(loaded, 'ana_listen', 2, 4), false);

  assert.equal(listenApi.canAppendPublicProfileLikesPage({ ...loaded, status: 'loading' }, 'ana_listen', 2, 2), false);
  assert.equal(listenApi.canAppendPublicProfileLikesPage({ ...loaded, status: 'error' }, 'ana_listen', 2, 2), false);
});

test('follow status failure surfaces for retry and follow toggles surface API failures', async () => {
  const fetchState = captureFetch();
  const restoreToken = captureStoredToken();
  listenApi.setStoredToken('follow-failure-token');
  let statusCalls = 0;
  fetchState.replace(async (_url, options) => {
    const method = options.method ?? 'GET';
    if (method === 'GET') {
      statusCalls += 1;
      if (statusCalls === 1) {
        return { ok: false, status: 503, text: async () => JSON.stringify({ title: 'Unavailable' }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ isFollowing: true }) };
    }
    return { ok: false, status: 503, text: async () => JSON.stringify({ title: 'Unavailable' }) };
  });

  try {
    await assert.rejects(listenApi.getFollowStatus('someone'), /Unavailable/);
    assert.equal(await listenApi.getFollowStatus('someone'), true);
    await assert.rejects(listenApi.followListenUser('someone'), /Unavailable/);
    await assert.rejects(listenApi.unfollowListenUser('someone'), /Unavailable/);
  } finally {
    fetchState.restore();
    restoreToken();
  }
});

test('profile main page keeps the top tracks title without the old liked section heading', () => {
  const html = renderPublicPage({ isAuthenticated: true, isOwnProfile: false });
  assert.match(html, /Músicas mais ouvidas/);
  assert.doesNotMatch(html, /Músicas mais tocadas este mês/);
  assert.doesNotMatch(html, /<h2[^>]*>Músicas curtidas<\/h2>/);
  assert.match(html, /Playlists públicas/);
  assert.match(html, /Seguidores/);
});

test('public playlists include the liked collection card with a heart cover', () => {
  const withPlaylist = renderToStaticMarkup(createElement(PublicPlaylistsSection, {
    state: {
      status: 'loaded',
      items: [{ id: 'pl-1', name: 'Public Mix', description: null, trackCount: 4, coverUrl: null, updatedAtUtc: '2026-11-01T00:00:00Z' }],
    },
    onRetry() {},
    onOpenLikes() {},
    likesCount: 42,
  }));
  assert.match(withPlaylist, /Músicas curtidas/);
  assert.match(withPlaylist, /42 faixas/);
  assert.match(withPlaylist, /lucide-heart/);
  assert.match(withPlaylist, /Public Mix/);
  assert.match(withPlaylist, /<button[^>]*>[\s\S]*Músicas curtidas/);

  const withoutPlaylists = renderToStaticMarkup(createElement(PublicPlaylistsSection, {
    state: { status: 'loaded', items: [] },
    onRetry() {},
    onOpenLikes() {},
    likesCount: null,
  }));
  assert.match(withoutPlaylists, /Músicas curtidas/);
  assert.match(withoutPlaylists, /Coleção/);
});

test('liked collection view renders its title and loading state', () => {
  const html = renderToStaticMarkup(createElement(ProfileLikesView, {
    username: 'ana_listen',
    currentTrackKey: null,
    isPlaying: false,
    likedIds: new Set(),
    onPlayTrack() {},
    onQueueTrack() {},
    onToggleLike() {},
  }));
  assert.match(html, /<h2[^>]*>Músicas curtidas<\/h2>/);
  assert.match(html, /Carregando músicas curtidas/);
});

test('other profiles render the overflow menu next to the follow button in the header', () => {
  const html = renderPublicPage({ isAuthenticated: true, isOwnProfile: false });
  const followIndex = html.indexOf('Carregando…');
  const menuIndex = html.indexOf('Mais opções');
  const contentIndex = html.indexOf('Músicas mais ouvidas');
  assert.notEqual(followIndex, -1);
  assert.notEqual(menuIndex, -1);
  assert.ok(menuIndex > followIndex, 'overflow menu should follow the follow button');
  assert.ok(menuIndex < contentIndex, 'overflow menu should stay in the profile header');
  assert.doesNotMatch(html, /Configurações da conta/);
});

test('own profile renders the account settings gear instead of follow controls', () => {
  let opens = 0;
  const html = renderPublicPage({
    isAuthenticated: true,
    isOwnProfile: true,
    onOpenAccountSettings: () => { opens += 1; },
  });
  assert.match(html, /aria-label="Configurações da conta"/);
  assert.match(html, /Configurações/);
  assert.doesNotMatch(html, /Mais opções/);
  assert.doesNotMatch(html, /Carregando…/);
  assert.equal(opens, 0);

  const withoutHandler = renderPublicPage({ isAuthenticated: true, isOwnProfile: true });
  assert.doesNotMatch(withoutHandler, /Configurações da conta/);

  const anonymous = renderPublicPage({ isAuthenticated: false, isOwnProfile: false });
  assert.doesNotMatch(anonymous, /Mais opções/);
  assert.doesNotMatch(anonymous, /Configurações da conta/);
});

test('compact header background starts at the panel top and its content remains below the app top bar', () => {
  const html = renderPublicPage({ isAuthenticated: true, isOwnProfile: false });
  assert.match(html, /<div class="relative flex min-h-0 min-w-0 flex-1 flex-col"><main/);
  assert.match(html, /<main[^>]*class="[^"]*overflow-y-auto/);
  assert.doesNotMatch(html, /\bsticky\b/);
  const bandIndex = html.indexOf('absolute inset-x-0 top-0');
  assert.notEqual(bandIndex, -1);
  assert.ok(bandIndex > html.indexOf('</main>'), 'compact band should be a sibling of the scroller, not a child');
  assert.match(html, /absolute inset-x-0 top-0[^"]*bg-\[#0B0B0D\]/);
  assert.match(html, /<div class="flex w-full items-center justify-between px-6 pt-15\.5 pb-3\.5">/);
  assert.doesNotMatch(html, /bg-\[#0B0B0D\]\/80/);
});
