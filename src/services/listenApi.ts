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
  avatarUrl: string | null;
  hasGoogleLinked: boolean;
}

export interface AuthResponse {
  accessToken: string;
  expiresAtUtc: string;
  user: AuthUser;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description: string | null;
  trackCount: number;
  coverUrl: string | null;
  updatedAtUtc: string;
}

export interface PlaylistDetail {
  id: string;
  name: string;
  description: string | null;
  updatedAtUtc: string;
  tracks: CatalogTrack[];
}

export type RepeatMode = 'off' | 'all' | 'one';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000';
const AUTH_TOKEN_KEY = 'listen_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(AUTH_TOKEN_KEY) ?? sessionStorage.getItem(AUTH_TOKEN_KEY);
}

export function setStoredToken(token: string | null, persist = true): void {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  sessionStorage.removeItem(AUTH_TOKEN_KEY);

  if (!token) return;

  if (persist) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    sessionStorage.setItem(AUTH_TOKEN_KEY, token);
  }
}

function buildAuthHeaders(token?: string | null): Record<string, string> {
  const activeToken = token ?? getStoredToken();
  return activeToken ? { Authorization: `Bearer ${activeToken}` } : {};
}

export function getTrackKey(track: Pick<CatalogTrack, 'provider' | 'externalId'>): string {
  return `${track.provider}:${track.externalId}`;
}

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const safe = Math.floor(totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message ?? 'Falha ao criar conta');
  }
  return data;
}

export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message ?? 'E-mail ou senha inválidos');
  }
  return data;
}

export async function loginWithGoogle(idToken: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message ?? 'Falha ao autenticar com Google');
  }
  return data;
}

export async function getCurrentUser(token?: string | null): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) {
    throw new Error('Sessão inválida ou expirada');
  }
  return res.json();
}

export async function getTrendingTracks(): Promise<CatalogTrack[]> {
  const res = await fetch(`${API_BASE_URL}/api/catalog/trending`);
  if (!res.ok) throw new Error('Falha ao carregar faixas em alta');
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

export async function getLikedTracks(): Promise<CatalogTrack[]> {
  const token = getStoredToken();
  if (!token) return [];
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) throw new Error('Falha ao carregar curtidas');
  return res.json();
}

export async function toggleLikeTrack(
  track: CatalogTrack,
): Promise<{ externalId: string; isLiked: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/library/likes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(),
    },
    body: JSON.stringify(track),
  });
  if (!res.ok) throw new Error('Falha ao atualizar curtida no banco');
  return res.json();
}

export async function getPlaybackHistory(): Promise<CatalogTrack[]> {
  const token = getStoredToken();
  if (!token) return [];
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) throw new Error('Falha ao carregar histórico');
  return res.json();
}

export async function recordPlaybackHistory(track: CatalogTrack): Promise<void> {
  const token = getStoredToken();
  if (!token || track.isLocal) return;
  await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(token),
    },
    body: JSON.stringify(track),
  });
}

export async function clearPlaybackHistory(): Promise<void> {
  const token = getStoredToken();
  if (!token) return;
  const res = await fetch(`${API_BASE_URL}/api/library/history`, {
    method: 'DELETE',
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) throw new Error('Falha ao limpar histórico');
}

export async function getPlaylists(): Promise<PlaylistSummary[]> {
  const token = getStoredToken();
  if (!token) return [];
  const res = await fetch(`${API_BASE_URL}/api/playlists`, {
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) throw new Error('Falha ao carregar playlists');
  return res.json();
}

export async function createPlaylist(
  name: string,
  description?: string | null,
): Promise<PlaylistSummary> {
  const res = await fetch(`${API_BASE_URL}/api/playlists`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(),
    },
    body: JSON.stringify({ name, description: description ?? null }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message ?? 'Falha ao criar playlist');
  return data;
}

export async function getPlaylistDetail(playlistId: string): Promise<PlaylistDetail> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    headers: buildAuthHeaders(),
  });
  if (!res.ok) throw new Error('Falha ao carregar detalhes da playlist');
  return res.json();
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/playlists/${playlistId}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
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
      ...buildAuthHeaders(),
    },
    body: JSON.stringify(track),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message ?? 'Falha ao adicionar faixa na playlist');
  }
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
      headers: buildAuthHeaders(),
    },
  );
  if (!res.ok) throw new Error('Falha ao remover faixa da playlist');
}