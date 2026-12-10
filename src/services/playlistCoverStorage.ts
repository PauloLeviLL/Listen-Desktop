const COVER_STORAGE_PREFIX = 'listen.playlist.cover.';

export function getSavedPlaylistCover(playlistId: string): string | null {
  try {
    return window.localStorage.getItem(`${COVER_STORAGE_PREFIX}${playlistId}`);
  } catch {
    return null;
  }
}

export function setSavedPlaylistCover(playlistId: string, dataUrl: string | null): void {
  try {
    const key = `${COVER_STORAGE_PREFIX}${playlistId}`;
    if (dataUrl) {
      window.localStorage.setItem(key, dataUrl);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignora falha de armazenamento local
  }
}