export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackModality =
  | 'LOCAL'
  | 'LICENSED STREAM'
  | 'YOUTUBE EMBED'
  | 'UNAVAILABLE';

export interface TrackAvailabilityResponse {
  provider: string;
  externalId: string;
  available: boolean;
  modality: PlaybackModality;
  fromLocalDisk?: boolean;
  reason?: string;
}

export interface PlaybackResolutionResponse {
  provider: string;
  externalId: string;
  available?: boolean;
  modality: PlaybackModality;
  streamUrl?: string | null;
  embedVideoId?: string | null;
  expiresAtUtc?: string | null;
  reason?: string | null;
}

export interface CatalogTrack {
  provider: string;
  externalId: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string | null;
  streamUrl: string;
  isLocal?: boolean;
}

export interface LyricLine {
  timeSeconds?: number;
  text: string;
}

export interface TrackLyricsResponse {
  found: boolean;
  synced: boolean;
  lines: LyricLine[];
}

export interface RecommendationShelf {
  id: string;
  title: string;
  subtitle: string;
  tracks: CatalogTrack[];
}

export interface RecommendedAlbum {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  trackCount: number;
  tracks: CatalogTrack[];
}

export interface RecommendationsPayload {
  shelves: RecommendationShelf[];
  albums: RecommendedAlbum[];
}

export interface ArtistCard {
  id: string;
  name: string;
  subtitle: string;
  avatarUrl: string;
}

export interface CatalogSearchOverview {
  query: string;
  artists: ArtistCard[];
  albums: RecommendedAlbum[];
  tracks: CatalogTrack[];
}

export interface CatalogSearchStreamHandlers {
  onTracks?: (tracks: CatalogTrack[]) => void;
  onAlbums?: (albums: RecommendedAlbum[]) => void;
  onArtists?: (artists: ArtistCard[]) => void;
  onDone?: () => void;
}

export interface ArtistProfile {
  name: string;
  subtitle: string;
  bannerUrl: string;
  avatarUrl: string;
  topTracks: CatalogTrack[];
  albums: RecommendedAlbum[];
  singles: CatalogTrack[];
  libraryTracks: CatalogTrack[];
  relatedArtists: ArtistCard[];
}

export interface PlaybackSessionPayload {
  currentTrack: CatalogTrack | null;
  positionSeconds: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  queue: CatalogTrack[];
}

export interface RecordListeningEventPayload {
  track: CatalogTrack;
  listenedSeconds: number;
  totalSeconds: number;
  completed: boolean;
  skippedEarly: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  displayName: string;
  avatarUrl?: string | null;
  hasGoogleLinked?: boolean;
  hasPassword?: boolean;
}

export interface AuthResponse {
  accessToken?: string;
  expiresAtUtc?: string;
  user: AuthUser;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description?: string | null;
  trackCount: number;
  updatedAtUtc: string;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: CatalogTrack[];
}

const TOKEN_STORAGE_KEY = 'listen.auth.token';

export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://listen-api-y1p6.onrender.com'
).replace(/\/+$/, '');

let memoryToken: string | null = null;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 160;

function readCache<T>(key: string): T | undefined {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return undefined;
  }
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

function writeCache<T>(key: string, value: T, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

function invalidateCacheByPrefix(prefix: string): void {
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

export function clearApiCache(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

async function readJsonSafe<T>(res: Response, fallbackMessage: string): Promise<T> {
  if (res.status === 204 || res.status === 205) {
    return null as T;
  }

  const rawText = await res.text();
  if (!res.ok) {
    const cleanText = rawText.trim();
    if (cleanText && !cleanText.startsWith('<')) {
      try {
        const errJson = JSON.parse(cleanText) as {
          message?: string;
          title?: string;
          detail?: string;
        };
        const msg = errJson.message || errJson.detail || errJson.title;
        if (msg) {
          throw new Error(msg);
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && parseErr.name === 'Error') {
          throw parseErr;
        }
        throw new Error(`${cleanText.slice(0, 200)} (${res.status})`, {
          cause: parseErr,
        });
      }
    }
    throw new Error(`${fallbackMessage} (${res.status})`);
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return null as T;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch (parseErr) {
    throw new Error(
      `A API retornou uma resposta em formato inválido (não-JSON) em ${res.url || 'endpoint'}.`,
      { cause: parseErr },
    );
  }
}

async function cachedSingleFlight<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  forceRefresh = false,
): Promise<T> {
  if (!forceRefresh) {
    const cached = readCache<T>(key);
    if (cached !== undefined) {
      return cached;
    }
  }

  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetcher()
    .then((result) => {
      writeCache(key, result, ttlMs);
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, promise);
  return promise;
}

export function getStoredToken(): string | null {
  if (memoryToken) return memoryToken;
  try {
    const localToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (localToken) {
      memoryToken = localToken;
      return localToken;
    }
    const sessionToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (sessionToken) {
      memoryToken = sessionToken;
      return sessionToken;
    }
  } catch {
    // Ignora bloqueio de storage
  }
  return null;
}

export function setStoredToken(token: string | null, rememberMe = true): void {
  memoryToken = token;
  clearApiCache();
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    if (token) {
      if (rememberMe) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      }
    }
  } catch {
    // Ignora bloqueio de storage
  }
}

export function authHeaders(tokenOverride?: string | null): Record<string, string> {
  const token = tokenOverride ?? getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getTrackKey(track: Pick<CatalogTrack, 'provider' | 'externalId'>): string {
  return `${track.provider}:${track.externalId}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function resolveTrackDownloadUrl(
  track: Pick<CatalogTrack, 'externalId' | 'streamUrl'>,
): string {
  const rawUrl = (track.streamUrl || '').trim();
  const externalId = (track.externalId || '').trim();

  if (rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('/'))) {
    try {
      const parsed = new URL(rawUrl, API_BASE_URL);
      if (parsed.pathname.includes('/api/catalog/stream/')) {
        parsed.searchParams.set('download', '1');
        return parsed.toString();
      }
      if (parsed.origin === new URL(API_BASE_URL).origin) {
        return parsed.toString();
      }
      return parsed.toString();
    } catch {
      // Fallback para montagem explícita com externalId
    }
  }

  if (externalId) {
    return `${API_BASE_URL}/api/catalog/stream/${encodeURIComponent(externalId)}?download=1`;
  }

  return '';
}

function buildPlaybackResolveBody(track: CatalogTrack) {
  return {
    provider: track.provider,
    externalId: track.externalId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    durationSeconds: track.durationSeconds,
    streamUrl: track.streamUrl,
  };
}

export async function resolveTrackPlayback(
  track: CatalogTrack,
  signal?: AbortSignal,
): Promise<PlaybackResolutionResponse | null> {
  if (track.isLocal) return null;

  const key = `playback:resolve:${getTrackKey(track)}`;
  const cached = readCache<PlaybackResolutionResponse>(key);
  if (cached) return cached;

  const res = await fetch(`${API_BASE_URL}/api/playback/resolve`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(buildPlaybackResolveBody(track)),
    signal,
  });

  const data = await readJsonSafe<PlaybackResolutionResponse>(
    res,
    'Falha ao resolver reprodução da faixa',
  );
  if (!data) return null;

  writeCache(key, data, 30 * 1000);
  return data;
}

export async function checkRemoteTrackAvailability(
  track: CatalogTrack,
  signal?: AbortSignal,
): Promise<TrackAvailabilityResponse | null> {
  if (track.isLocal) return null;

  const key = `playback:availability:${getTrackKey(track)}`;
  const cached = readCache<TrackAvailabilityResponse>(key);
  if (cached) return cached;

  const res = await fetch(`${API_BASE_URL}/api/playback/availability`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(buildPlaybackResolveBody(track)),
    signal,
  });

  const data = await readJsonSafe<TrackAvailabilityResponse>(
    res,
    'Falha ao checar disponibilidade',
  );
  if (
    !data ||
    typeof data.available !== 'boolean' ||
    !['LOCAL', 'LICENSED STREAM', 'YOUTUBE EMBED', 'UNAVAILABLE'].includes(data.modality) ||
    typeof data.provider !== 'string' ||
    data.provider.trim().toLowerCase() !== track.provider.trim().toLowerCase() ||
    typeof data.externalId !== 'string' ||
    data.externalId.trim() !== track.externalId.trim() ||
    (data.reason !== undefined && data.reason !== null && typeof data.reason !== 'string') ||
    (data.fromLocalDisk !== undefined && typeof data.fromLocalDisk !== 'boolean') ||
    (data.available && data.modality === 'UNAVAILABLE') ||
    (!data.available && data.modality === 'LICENSED STREAM')
  ) {
    throw new Error('A API retornou uma resposta inválida ao verificar a disponibilidade offline.');
  }

  writeCache(key, data, 30 * 1000);
  return data;
}

function normalizeAuthUser(raw: Partial<AuthUser> & { name?: string }): AuthUser {
  const resolvedDisplayName = (
    raw.displayName ??
    raw.name ??
    raw.email?.split('@')[0] ??
    'Conta Listen'
  ).trim();

  return {
    id: raw.id ?? '',
    email: raw.email ?? '',
    name: raw.name ?? resolvedDisplayName,
    displayName: resolvedDisplayName,
    avatarUrl: raw.avatarUrl ?? null,
    hasGoogleLinked: Boolean(raw.hasGoogleLinked),
    hasPassword: Boolean(raw.hasPassword),
  };
}

async function parseAuthResponse(res: Response, fallbackMessage: string): Promise<AuthResponse> {
  const raw = await readJsonSafe<AuthResponse>(res, fallbackMessage);
  return {
    ...raw,
    user: normalizeAuthUser(raw?.user ?? {}),
  };
}

function handleNetworkError(err: unknown, fallbackMessage: string): never {
  if (err instanceof TypeError) {
    throw new Error(
      'Não foi possível conectar à API do Listen. Verifique se o servidor está ativo.',
      { cause: err },
    );
  }
  if (err instanceof Error) {
    throw err;
  }
  throw new Error(fallbackMessage, { cause: err });
}

export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
      }),
    });
    return await parseAuthResponse(res, 'E-mail ou senha inválidos.');
  } catch (err) {
    handleNetworkError(err, 'Falha ao entrar na conta.');
  }
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  confirmPassword?: string,
): Promise<AuthResponse> {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: cleanName,
        displayName: cleanName,
        email: cleanEmail,
        password,
        confirmPassword: confirmPassword ?? password,
      }),
    });
    return await parseAuthResponse(res, 'Não foi possível concluir o cadastro.');
  } catch (err) {
    handleNetworkError(err, 'Falha ao criar conta.');
  }
}

export async function loginWithGoogle(idToken: string): Promise<AuthResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    return await parseAuthResponse(res, 'Falha ao entrar com Google');
  } catch (err) {
    handleNetworkError(err, 'Falha ao entrar com Google');
  }
}

export async function getTrendingTracks(): Promise<CatalogTrack[]> {
  return cachedSingleFlight('catalog:trending', 5 * 60 * 1000, async () => {
    const res = await fetch(`${API_BASE_URL}/api/catalog/trending`);
    const data = await readJsonSafe<CatalogTrack[]>(res, 'Falha ao carregar faixas em alta');
    return Array.isArray(data) ? data : [];
  });
}

export async function searchCatalogTracks(
  query: string,
  signal?: AbortSignal,
): Promise<CatalogTrack[]> {
  const normalized = query.trim().toLowerCase();
  const cacheKey = `catalog:search:${normalized}`;
  const cached = readCache<CatalogTrack[]>(cacheKey);
  if (cached) return cached;

  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search?q=${encodeURIComponent(query)}`,
    { signal },
  );
  const data = await readJsonSafe<CatalogTrack[]>(res, 'Falha na busca do catálogo');
  const list = Array.isArray(data) ? data : [];
  if (list.length > 0) {
    writeCache(cacheKey, list, 3 * 60 * 1000);
  }
  return list;
}

export async function searchCatalogOverview(
  query: string,
  signal?: AbortSignal,
  correlationId?: string,
): Promise<CatalogSearchOverview> {
  const normalized = query.trim().toLowerCase();
  const cacheKey = `catalog:overview:${normalized}`;
  const cached = readCache<CatalogSearchOverview>(cacheKey);
  if (cached) return cached;

  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search/overview?q=${encodeURIComponent(query)}`,
    {
      headers: {
        ...authHeaders(),
        ...(correlationId ? { 'X-Correlation-ID': correlationId } : {}),
      },
      signal,
    },
  );
  const data = await readJsonSafe<CatalogSearchOverview>(
    res,
    'Falha ao buscar artistas, álbuns e músicas',
  );
  const normalizedOverview: CatalogSearchOverview = {
    query: data?.query ?? query.trim(),
    artists: Array.isArray(data?.artists) ? data.artists : [],
    albums: Array.isArray(data?.albums) ? data.albums : [],
    tracks: Array.isArray(data?.tracks) ? data.tracks : [],
  };
  if (normalizedOverview.tracks.length > 0 || normalizedOverview.albums.length > 0) {
    writeCache(cacheKey, normalizedOverview, 3 * 60 * 1000);
  }
  return normalizedOverview;
}

export async function streamCatalogSearch(
  query: string,
  handlers: CatalogSearchStreamHandlers,
  signal?: AbortSignal,
  correlationId?: string,
): Promise<void> {
  const normalized = query.trim().toLowerCase();
  const cacheKey = `catalog:stream:${normalized}`;
  const cached = readCache<CatalogSearchOverview>(cacheKey);
  if (cached) {
    handlers.onTracks?.(cached.tracks);
    handlers.onAlbums?.(cached.albums);
    handlers.onArtists?.(cached.artists);
    handlers.onDone?.();
    return;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search/stream?q=${encodeURIComponent(query)}`,
    {
      headers: {
        ...authHeaders(),
        ...(correlationId ? { 'X-Correlation-ID': correlationId } : {}),
      },
      signal,
    },
  );

  if (!res.ok || !res.body) {
    throw new Error('Falha na busca incremental do catálogo');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const collected: CatalogSearchOverview = {
    query: query.trim(),
    artists: [],
    albums: [],
    tracks: [],
  };
  let completed = false;

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n').trim();
    if (!rawData || (!rawData.startsWith('{') && !rawData.startsWith('['))) {
      return;
    }

    try {
      const parsed = JSON.parse(rawData) as unknown;
      if (eventName === 'tracks' && Array.isArray(parsed)) {
        collected.tracks = parsed as CatalogTrack[];
        handlers.onTracks?.(collected.tracks);
      } else if (eventName === 'albums' && Array.isArray(parsed)) {
        collected.albums = parsed as RecommendedAlbum[];
        handlers.onAlbums?.(collected.albums);
      } else if (eventName === 'artists' && Array.isArray(parsed)) {
        collected.artists = parsed as ArtistCard[];
        handlers.onArtists?.(collected.artists);
      } else if (eventName === 'done') {
        completed = true;
        handlers.onDone?.();
      }
    } catch {
      // Ignora chunk JSON inválido
    }
  };

  while (true) {
    if (signal?.aborted) break;
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      dispatchBlock(part);
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer);
  }

  if (!signal?.aborted && completed && (collected.tracks.length > 0 || collected.albums.length > 0)) {
    writeCache(cacheKey, collected, 3 * 60 * 1000);
  }
}

export async function getArtistProfile(
  artistName: string,
  signal?: AbortSignal,
  seedTracks: CatalogTrack[] = [],
): Promise<ArtistProfile> {
  const normalized = artistName.trim().toLowerCase();
  const cacheKey = `catalog:artist:${normalized}`;
  const cached = readCache<ArtistProfile>(cacheKey);
  if (cached) return cached;

  const existing = inFlightRequests.get(cacheKey);
  if (existing) {
    return existing as Promise<ArtistProfile>;
  }

  const useSeedRequest = seedTracks.length >= 18;
  const promise = fetch(`${API_BASE_URL}/api/catalog/artist/${encodeURIComponent(artistName)}`, {
      method: useSeedRequest ? 'POST' : 'GET',
      headers: useSeedRequest
        ? { 'Content-Type': 'application/json', ...authHeaders() }
        : authHeaders(),
      ...(useSeedRequest ? { body: JSON.stringify({ tracks: seedTracks }) } : {}),
      signal,
    })
    .then(async (res) => {
      const data = await readJsonSafe<ArtistProfile>(
        res,
        'Falha ao carregar página do artista',
      );
      writeCache(cacheKey, data, 10 * 60 * 1000);
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey);
    });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export async function getArtistAlbums(artistName: string, forceRefresh = false): Promise<RecommendedAlbum[]> {
  const normalized = artistName.trim().toLowerCase();
  return cachedSingleFlight(
    `catalog:artist-albums:${normalized}`,
    5 * 60 * 1000,
    async () => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 30_000);
      let res: Response;
      try {
        res = await fetch(`${API_BASE_URL}/api/catalog/artist/${encodeURIComponent(artistName)}/albums`, {
          headers: authHeaders(),
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          const timeoutError = new Error('Tempo limite ao carregar a discografia');
          timeoutError.name = 'TimeoutError';
          throw timeoutError;
        }
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
      const data = await readJsonSafe<RecommendedAlbum[]>(res, 'Falha ao carregar discografia');
      return Array.isArray(data) ? data : [];
    },
    forceRefresh,
  );
}

export function prefetchArtistProfile(artistName: string): void {
  const clean = artistName.trim();
  if (!clean || clean === 'Arquivo Local') return;
  void getArtistProfile(clean).catch(() => {});
}

export async function getTrackLyrics(
  track: Pick<CatalogTrack, 'title' | 'artist' | 'durationSeconds'>,
  signal?: AbortSignal,
): Promise<TrackLyricsResponse> {
  const durationKey = track.durationSeconds > 0 ? Math.round(track.durationSeconds) : 0;
  const cacheKey = `catalog:lyrics:${track.artist.trim().toLowerCase()}::${track.title.trim().toLowerCase()}::${durationKey}`;
  const cached = readCache<TrackLyricsResponse>(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    title: track.title,
    artist: track.artist,
  });

  if (durationKey > 0) {
    params.set('durationSeconds', String(durationKey));
  }

  const res = await fetch(`${API_BASE_URL}/api/catalog/lyrics?${params.toString()}`, {
    signal,
  });

  if (!res.ok) {
    return { found: false, synced: false, lines: [] };
  }

  const data = await readJsonSafe<TrackLyricsResponse>(res, 'Falha ao carregar letras')
    .catch(() => ({ found: false, synced: false, lines: [] }));
  writeCache(cacheKey, data, data?.found ? 30 * 60 * 1000 : 2 * 60 * 1000);
  return data ?? { found: false, synced: false, lines: [] };
}

export async function getCurrentUser(tokenOverride?: string | null): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: authHeaders(tokenOverride),
  });
  const raw = await readJsonSafe<Partial<AuthUser> & { name?: string }>(
    res,
    'Sessão inválida',
  );
  return normalizeAuthUser(raw ?? {});
}

export async function getLikedTracks(forceRefresh = false): Promise<CatalogTrack[]> {
  return cachedSingleFlight(
    'library:likes',
    60 * 1000,
    async () => {
      const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
        headers: authHeaders(),
      });
      const data = await readJsonSafe<CatalogTrack[]>(res, 'Falha ao carregar curtidas');
      return Array.isArray(data) ? data : [];
    },
    forceRefresh,
  );
}

export async function toggleLikeTrack(track: CatalogTrack): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes/toggle`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(track),
  });
  await readJsonSafe<unknown>(res, 'Falha ao atualizar curtida');
  invalidateCacheByPrefix('library:likes');
  invalidateCacheByPrefix('recs:');
  invalidateCacheByPrefix('catalog:artist:');
}

export async function getPlaybackHistory(forceRefresh = false): Promise<CatalogTrack[]> {
  return cachedSingleFlight(
    'library:history',
    30 * 1000,
    async () => {
      const res = await fetch(`${API_BASE_URL}/api/library/history`, {
        headers: authHeaders(),
      });
      const data = await readJsonSafe<CatalogTrack[]>(res, 'Falha ao carregar histórico');
      return Array.isArray(data) ? data : [];
    },
    forceRefresh,
  );
}

export async function recordPlaybackHistory(track: CatalogTrack): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(track),
  });
  await readJsonSafe<unknown>(res, 'Falha ao registrar histórico');
  invalidateCacheByPrefix('library:history');
}

export async function clearPlaybackHistory(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  await readJsonSafe<unknown>(res, 'Falha ao limpar histórico');
  invalidateCacheByPrefix('library:history');
}

export async function getPlaylists(forceRefresh = false): Promise<PlaylistSummary[]> {
  return cachedSingleFlight(
    'playlists:list',
    60 * 1000,
    async () => {
      const res = await fetch(`${API_BASE_URL}/api/playlists`, {
        headers: authHeaders(),
      });
      const data = await readJsonSafe<PlaylistSummary[]>(res, 'Falha ao carregar playlists');
      return Array.isArray(data) ? data : [];
    },
    forceRefresh,
  );
}

export async function getPlaylistDetail(
  playlistId: string,
  forceRefresh = false,
): Promise<PlaylistDetail> {
  return cachedSingleFlight(
    `playlists:detail:${playlistId}`,
    60 * 1000,
    async () => {
      const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
        headers: authHeaders(),
      });
      return await readJsonSafe<PlaylistDetail>(res, 'Falha ao carregar detalhes da playlist');
    },
    forceRefresh,
  );
}

export async function createPlaylist(
  name: string,
  description?: string,
): Promise<PlaylistSummary> {
  const res = await fetch(`${API_BASE_URL}/api/playlists`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ name, description }),
  });
  return await readJsonSafe<PlaylistSummary>(res, 'Falha ao criar playlist');
}

export async function updatePlaylist(
  playlistId: string,
  name: string,
  description?: string,
): Promise<PlaylistSummary> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ name, description }),
  });
  invalidateCacheByPrefix('playlists:');
  return await readJsonSafe<PlaylistSummary>(res, 'Falha ao atualizar playlist');
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  await readJsonSafe<unknown>(res, 'Falha ao excluir playlist');
  invalidateCacheByPrefix('playlists:');
}

export async function addTrackToPlaylist(
  playlistId: string,
  track: CatalogTrack,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}/tracks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(track),
  });
  await readJsonSafe<unknown>(res, 'Falha ao adicionar faixa à playlist');
  invalidateCacheByPrefix('playlists:');
  invalidateCacheByPrefix('recs:');
}

export async function removeTrackFromPlaylist(
  playlistId: string,
  provider: string,
  externalId: string,
): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/api/playlists/${playlistId}/tracks/${encodeURIComponent(provider)}/${encodeURIComponent(externalId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(),
    },
  );
  await readJsonSafe<unknown>(res, 'Falha ao remover faixa da playlist');
  invalidateCacheByPrefix('playlists:');
}

export async function reorderPlaylistTracks(
  playlistId: string,
  tracks: readonly CatalogTrack[],
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}/tracks/reorder`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({
      tracks: tracks.map((t) => ({
        provider: t.provider,
        externalId: t.externalId,
      })),
    }),
  });
  await readJsonSafe<unknown>(res, 'Falha ao reordenar faixas da playlist');
  invalidateCacheByPrefix(`playlists:detail:${playlistId}`);
}

export async function getRecommendations(
  forceRefresh = false,
): Promise<RecommendationsPayload> {
  return cachedSingleFlight(
    'recs:payload',
    5 * 60 * 1000,
    async () => {
      const res = await fetch(`${API_BASE_URL}/api/recommendations`, {
        headers: authHeaders(),
      });
      const data = await readJsonSafe<RecommendationsPayload>(
        res,
        'Falha ao carregar recomendações',
      );
      return {
        shelves: Array.isArray(data?.shelves) ? data.shelves : [],
        albums: Array.isArray(data?.albums) ? data.albums : [],
      };
    },
    forceRefresh,
  );
}

export async function recordListeningEvent(
  payload: RecordListeningEventPayload,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/recommendations/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  await readJsonSafe<unknown>(res, 'Falha ao registrar evento de reprodução');
  invalidateCacheByPrefix('recs:');
}

export async function recordSearchQuery(query: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/recommendations/search-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ query }),
  });
  if (res.status === 404) return;
  await readJsonSafe<unknown>(res, 'Falha ao registrar busca');
}

export async function getPlaybackSession(): Promise<PlaybackSessionPayload | null> {
  const res = await fetch(`${API_BASE_URL}/api/playback/session`, {
    headers: authHeaders(),
  });
  if (res.status === 204 || res.status === 404) return null;
  return await readJsonSafe<PlaybackSessionPayload | null>(
    res,
    'Falha ao carregar sessão de reprodução',
  );
}

export async function savePlaybackSession(
  payload: PlaybackSessionPayload,
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playback/session`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 404) return;
  await readJsonSafe<unknown>(res, 'Falha ao salvar sessão de reprodução');
}
