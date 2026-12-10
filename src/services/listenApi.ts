export type RepeatMode = 'off' | 'all' | 'one';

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
  'http://localhost:5000'
).replace(/\/+$/, '');

let memoryToken: string | null = null;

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

function normalizeAuthUser(raw: Partial<AuthUser> & { name?: string }): AuthUser {
  const resolvedDisplayName =
    (raw.displayName ?? raw.name ?? raw.email?.split('@')[0] ?? 'Conta Listen').trim();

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

async function parseErrorMessage(res: Response, fallbackMessage: string): Promise<string> {
  try {
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json') || contentType.includes('application/problem+json')) {
      const data = (await res.json()) as {
        message?: string;
        title?: string;
        detail?: string;
        errors?: Record<string, string[]>;
      };
      if (data?.message) return data.message;
      if (data?.detail) return data.detail;
      if (data?.errors) {
        const firstFieldErrors = Object.values(data.errors).flat();
        if (firstFieldErrors.length > 0 && firstFieldErrors[0]) {
          return firstFieldErrors[0];
        }
      }
      if (data?.title && res.status !== 400 && res.status !== 401) {
        return data.title;
      }
    } else {
      const text = (await res.text()).trim();
      if (text && text.length <= 240 && !text.startsWith('<')) {
        return text;
      }
    }
  } catch {
    // Mantém mensagem padrão
  }

  if (res.status === 429) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
  }
  if (res.status >= 500) {
    return 'O servidor encontrou um erro interno. Tente novamente em instantes.';
  }
  return fallbackMessage;
}

async function parseAuthResponse(res: Response, fallbackMessage: string): Promise<AuthResponse> {
  if (!res.ok) {
    const message = await parseErrorMessage(res, fallbackMessage);
    throw new Error(message);
  }

  const raw = (await res.json()) as AuthResponse;
  return {
    ...raw,
    user: normalizeAuthUser(raw.user ?? {}),
  };
}

function handleNetworkError(err: unknown, fallbackMessage: string): never {
  if (err instanceof TypeError) {
    throw new Error('Não foi possível conectar à API do Listen. Verifique se o servidor está ativo.');
  }
  if (err instanceof Error) {
    throw err;
  }
  throw new Error(fallbackMessage);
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
  const res = await fetch(`${API_BASE_URL}/api/catalog/trending`);
  if (!res.ok) throw new Error('Falha ao carregar faixas em alta');
  return (await res.json()) as CatalogTrack[];
}

export async function searchCatalogTracks(
  query: string,
  signal?: AbortSignal,
): Promise<CatalogTrack[]> {
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search?q=${encodeURIComponent(query)}`,
    { signal },
  );
  if (!res.ok) throw new Error('Falha na busca do catálogo');
  return (await res.json()) as CatalogTrack[];
}

export async function searchCatalogOverview(
  query: string,
  signal?: AbortSignal,
): Promise<CatalogSearchOverview> {
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search/overview?q=${encodeURIComponent(query)}`,
    {
      headers: authHeaders(),
      signal,
    },
  );
  if (!res.ok) throw new Error('Falha ao buscar artistas, álbuns e músicas');
  return (await res.json()) as CatalogSearchOverview;
}

export async function streamCatalogSearch(
  query: string,
  handlers: CatalogSearchStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search/stream?q=${encodeURIComponent(query)}`,
    {
      headers: authHeaders(),
      signal,
    },
  );

  if (!res.ok || !res.body) {
    throw new Error('Falha na busca incremental do catálogo');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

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
    const rawData = dataLines.join('\n');

    try {
      const parsed = JSON.parse(rawData) as unknown;
      if (eventName === 'tracks' && Array.isArray(parsed)) {
        handlers.onTracks?.(parsed as CatalogTrack[]);
      } else if (eventName === 'albums' && Array.isArray(parsed)) {
        handlers.onAlbums?.(parsed as RecommendedAlbum[]);
      } else if (eventName === 'artists' && Array.isArray(parsed)) {
        handlers.onArtists?.(parsed as ArtistCard[]);
      } else if (eventName === 'done') {
        handlers.onDone?.();
      }
    } catch {
      // Ignora chunk JSON incompleto ou inválido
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
  handlers.onDone?.();
}

export async function getArtistProfile(
  artistName: string,
  signal?: AbortSignal,
): Promise<ArtistProfile> {
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/artist/${encodeURIComponent(artistName)}`,
    {
      headers: authHeaders(),
      signal,
    },
  );
  if (!res.ok) throw new Error('Falha ao carregar página do artista');
  return (await res.json()) as ArtistProfile;
}

export async function getTrackLyrics(
  track: Pick<CatalogTrack, 'title' | 'artist' | 'durationSeconds'>,
  signal?: AbortSignal,
): Promise<TrackLyricsResponse> {
  const params = new URLSearchParams({
    title: track.title,
    artist: track.artist,
  });

  if (track.durationSeconds > 0) {
    params.set('durationSeconds', String(Math.round(track.durationSeconds)));
  }

  const res = await fetch(`${API_BASE_URL}/api/catalog/lyrics?${params.toString()}`, {
    signal,
  });

  if (!res.ok) {
    return { found: false, synced: false, lines: [] };
  }

  return (await res.json()) as TrackLyricsResponse;
}

export async function getCurrentUser(tokenOverride?: string | null): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: authHeaders(tokenOverride),
  });
  if (!res.ok) throw new Error('Sessão inválida');
  const raw = (await res.json()) as Partial<AuthUser> & { name?: string };
  return normalizeAuthUser(raw);
}

export async function getLikedTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar curtidas');
  return (await res.json()) as CatalogTrack[];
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
  if (!res.ok) throw new Error('Falha ao atualizar curtida');
}

export async function getPlaybackHistory(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar histórico');
  return (await res.json()) as CatalogTrack[];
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
  if (!res.ok) throw new Error('Falha ao registrar histórico');
}

export async function clearPlaybackHistory(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao limpar histórico');
}

export async function getPlaylists(): Promise<PlaylistSummary[]> {
  const res = await fetch(`${API_BASE_URL}/api/playlists`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar playlists');
  return (await res.json()) as PlaylistSummary[];
}

export async function getPlaylistDetail(playlistId: string): Promise<PlaylistDetail> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar detalhes da playlist');
  return (await res.json()) as PlaylistDetail;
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
  if (!res.ok) throw new Error('Falha ao criar playlist');
  return (await res.json()) as PlaylistSummary;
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
  if (!res.ok) throw new Error('Falha ao atualizar playlist');
  return (await res.json()) as PlaylistSummary;
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao excluir playlist');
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
  if (!res.ok) throw new Error('Falha ao adicionar faixa à playlist');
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
  if (!res.ok) throw new Error('Falha ao remover faixa da playlist');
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
    body: JSON.stringify({ tracks }),
  });
  if (!res.ok) throw new Error('Falha ao reordenar faixas da playlist');
}

export async function getRecommendations(): Promise<RecommendationsPayload> {
  const res = await fetch(`${API_BASE_URL}/api/recommendations`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar recomendações');
  return (await res.json()) as RecommendationsPayload;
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
  if (!res.ok) throw new Error('Falha ao registrar evento de reprodução');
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
  if (!res.ok) throw new Error('Falha ao registrar busca');
}

export async function getPlaybackSession(): Promise<PlaybackSessionPayload | null> {
  const res = await fetch(`${API_BASE_URL}/api/playback/session`, {
    headers: authHeaders(),
  });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error('Falha ao carregar sessão de reprodução');
  return (await res.json()) as PlaybackSessionPayload;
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
  if (!res.ok) throw new Error('Falha ao salvar sessão de reprodução');
}