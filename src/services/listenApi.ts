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

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
}

export interface AuthResponse {
  token?: string;
  accessToken?: string;
  user: AuthUser;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description?: string | null;
  trackCount: number;
  coverUrl?: string | null;
  updatedAtUtc: string;
}

export interface PlaylistDetail {
  id: string;
  name: string;
  description?: string | null;
  updatedAtUtc: string;
  tracks: CatalogTrack[];
}

export interface RecommendationShelf {
  id: string;
  title: string;
  subtitle: string;
  tracks: CatalogTrack[];
}

export interface RecommendationsResponse {
  shelves: RecommendationShelf[];
}

export interface PlaybackSessionState {
  currentTrack: CatalogTrack | null;
  positionSeconds: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  queue: CatalogTrack[];
}

export interface ListeningEventPayload {
  track: CatalogTrack;
  listenedSeconds: number;
  totalSeconds: number;
  completed: boolean;
  skippedEarly: boolean;
}

export interface RecommendedAlbum {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  trackCount: number;
  tracks: CatalogTrack[];
}

export interface RecommendationsResponse {
  shelves: RecommendationShelf[];
  albums: RecommendedAlbum[];
}

const TOKEN_STORAGE_KEY = 'listen_auth_token';

const envApiUrl =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_URL;

export const API_BASE_URL = (envApiUrl || 'http://localhost:5000').replace(/\/+$/, '');

function resolveAuthToken(auth: AuthResponse): string {
  const token = auth.accessToken || auth.token || '';
  if (token && !auth.accessToken) {
    auth.accessToken = token;
  }
  return token;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null, rememberMe = true): void {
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
    // Ignora falha de storage em ambientes restritos
  }
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    ...(extra ?? {}),
  };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function getTrackKey(track: Pick<CatalogTrack, 'provider' | 'externalId'>): string {
  return `${track.provider}:${track.externalId}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export async function loginWithEmail(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Falha ao entrar');
  }
  const data: AuthResponse = await res.json();
  const token = resolveAuthToken(data);
  if (token) setStoredToken(token, true);
  return data;
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Falha ao criar conta');
  }
  const data: AuthResponse = await res.json();
  const token = resolveAuthToken(data);
  if (token) setStoredToken(token, true);
  return data;
}

export async function loginWithGoogle(idToken: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Falha ao entrar com Google');
  }
  const data: AuthResponse = await res.json();
  const token = resolveAuthToken(data);
  if (token) setStoredToken(token, true);
  return data;
}

export const loginUser = loginWithEmail;
export const registerUser = registerWithEmail;

export async function getCurrentUser(token?: string): Promise<AuthUser> {
  const headers: Record<string, string> = {};
  const activeToken = token || getStoredToken();
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, { headers });
  if (!res.ok) throw new Error('Sessão inválida');
  return res.json();
}

export async function getTrendingTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/catalog/trending`);
  if (!res.ok) throw new Error('Falha ao carregar tendências');
  return res.json();
}

export async function searchCatalogTracks(
  query: string,
  signal?: AbortSignal,
): Promise<CatalogTrack[]> {
  if (!query.trim()) return [];
  const res = await fetch(
    `${API_BASE_URL}/api/catalog/search?q=${encodeURIComponent(query.trim())}`,
    { signal },
  );
  if (!res.ok) throw new Error('Falha ao buscar músicas');
  return res.json();
}

export async function recordSearchQuery(query: string): Promise<void> {
  if (!getStoredToken() || query.trim().length < 2) return;
  await fetch(`${API_BASE_URL}/api/library/searches`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ query: query.trim() }),
  });
}

export async function getLikedTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar curtidas');
  return res.json();
}

export async function toggleLikeTrack(track: CatalogTrack): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(track),
  });
  if (!res.ok) throw new Error('Falha ao atualizar curtida');
}

export async function getPlaybackHistory(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar histórico');
  return res.json();
}

export async function recordPlaybackHistory(track: CatalogTrack): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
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
  return res.json();
}

export async function createPlaylist(
  name: string,
  description?: string,
): Promise<PlaylistSummary> {
  const res = await fetch(`${API_BASE_URL}/api/playlists`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name, description }),
  });
  if (!res.ok) throw new Error('Falha ao criar playlist');
  return res.json();
}

export async function updatePlaylist(
  playlistId: string,
  name: string,
  description?: string,
): Promise<PlaylistSummary> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name, description }),
  });
  if (!res.ok) throw new Error('Falha ao editar playlist');
  return res.json();
}

export async function getPlaylistDetail(playlistId: string): Promise<PlaylistDetail> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao abrir playlist');
  return res.json();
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
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(track),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Falha ao adicionar faixa');
  }
}

export async function reorderPlaylistTracks(
  playlistId: string,
  tracks: readonly CatalogTrack[],
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}/tracks/reorder`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      tracks: tracks.map((t) => ({
        provider: t.provider,
        externalId: t.externalId,
      })),
    }),
  });
  if (!res.ok) throw new Error('Falha ao reordenar faixas');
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
  if (!res.ok) throw new Error('Falha ao remover faixa');
}

export async function recordListeningEvent(payload: ListeningEventPayload): Promise<void> {
  if (!getStoredToken() || payload.track.isLocal) return;
  await fetch(`${API_BASE_URL}/api/recommendations/events`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
}

export async function getRecommendations(): Promise<{
  shelves: RecommendationShelf[];
  albums: RecommendedAlbum[];
}> {
  const token = getStoredToken();
  if (!token) return { shelves: [], albums: [] };

  const res = await fetch(`${API_BASE_URL}/api/recommendations`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { shelves: [], albums: [] };

  const data = await res.json();
  return {
    shelves: Array.isArray(data?.shelves) ? data.shelves : [],
    albums: Array.isArray(data?.albums) ? data.albums : [],
  };
}

export async function getPlaybackSession(): Promise<PlaybackSessionState> {
  const res = await fetch(`${API_BASE_URL}/api/library/session`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar sessão');
  const raw = await res.json();
  const mode: RepeatMode =
    raw.repeatMode === 'all' || raw.repeatMode === 'one' ? raw.repeatMode : 'off';
  return {
    currentTrack: raw.currentTrack ?? null,
    positionSeconds: Number(raw.positionSeconds) || 0,
    shuffle: Boolean(raw.shuffle),
    repeatMode: mode,
    queue: Array.isArray(raw.queue) ? raw.queue : [],
  };
}

export async function savePlaybackSession(session: PlaybackSessionState): Promise<void> {
  if (!getStoredToken()) return;
  await fetch(`${API_BASE_URL}/api/library/session`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(session),
  });
}