import type { CatalogTrack } from './listenApi';
import { getTrackKey, resolveTrackDownloadUrl } from './listenApi';
import { singleFlightByKey, type InFlightOperation } from './singleFlight';

const AUDIO_CACHE_NAME = 'listen-audio-cache-v1';
const META_STORAGE_KEY = 'listen.audio.cache.meta.v1';
const DOWNLOAD_INDEX_STORAGE_KEY = 'listen.audio.downloads.v1';
const OFFLINE_STATE_STORAGE_KEY = 'listen.offline.library.v1';
const MAX_CACHE_BYTES = 512 * 1024 * 1024; // 512 MB
const audioCacheOperations = new Map<string, InFlightOperation<boolean>>();
let cacheMutationQueue: Promise<void> = Promise.resolve();

async function serializeCacheMutation<T>(operation: () => Promise<T>): Promise<T> {
  const previous = cacheMutationQueue;
  let release!: () => void;
  cacheMutationQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

interface CachedAudioMeta {
  key: string;
  title: string;
  artist: string;
  sizeBytes: number;
  cachedAt: number;
  lastAccessedAt: number;
}

export interface DownloadedTrackRecord {
  key: string;
  provider: string;
  externalId: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string | null;
  fileName: string;
  localPath: string;
  sizeBytes: number;
  downloadedAt: number;
  validated?: boolean;
}

export interface RustDownloadProgressEvent {
  downloadId: string;
  key: string;
  status: 'downloading' | 'completed' | 'error' | 'cancelled' | string;
  bytesReceived: number;
  totalBytes: number | null;
  percent: number | null;
  message: string | null;
  record: DownloadedTrackRecord | null;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

function readCacheMeta(): Record<string, CachedAudioMeta> {
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedAudioMeta>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCacheMeta(meta: Record<string, CachedAudioMeta>): void {
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignora falha de quota em storage
  }
}

function readDownloadIndex(): Record<string, DownloadedTrackRecord> {
  try {
    const raw = window.localStorage.getItem(DOWNLOAD_INDEX_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DownloadedTrackRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDownloadIndex(index: Record<string, DownloadedTrackRecord>): void {
  try {
    window.localStorage.setItem(DOWNLOAD_INDEX_STORAGE_KEY, JSON.stringify(index));
  } catch {
    // Ignora falha de quota em storage
  }
}

function inferMimeTypeFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  return 'audio/mpeg';
}

export function downloadedRecordToCatalogTrack(
  record: DownloadedTrackRecord,
): CatalogTrack {
  return {
    provider: record.provider,
    externalId: record.externalId,
    title: record.title,
    artist: record.artist,
    album: record.album || 'Downloads Offline',
    durationSeconds: record.durationSeconds || 0,
    artworkUrl: record.artworkUrl || null,
    streamUrl: '',
    isLocal: true,
  };
}

export async function listDownloadedTracks(): Promise<DownloadedTrackRecord[]> {
  if (!isTauriRuntime()) {
    return Object.values(readDownloadIndex()).filter((r) => r.sizeBytes >= 1024);
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const list = await invoke<DownloadedTrackRecord[]>('list_downloaded_tracks');
    const records = Array.isArray(list)
      ? list.filter((item) => item.validated !== false && item.sizeBytes >= 1024)
      : [];

    const index: Record<string, DownloadedTrackRecord> = {};
    for (const item of records) {
      index[item.key] = item;
    }
    writeDownloadIndex(index);
    return records;
  } catch {
    return Object.values(readDownloadIndex()).filter((r) => r.sizeBytes >= 1024);
  }
}

export async function readPersistedOfflineLibraryJson(): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const diskJson = await invoke<string>('read_offline_library_state');
      if (typeof diskJson === 'string' && diskJson.trim().length > 0) {
        try {
          window.localStorage.setItem(OFFLINE_STATE_STORAGE_KEY, diskJson);
        } catch {
          // Ignora falha de storage
        }
        return diskJson;
      }
    } catch {
      // Fallback para localStorage
    }
  }

  try {
    return window.localStorage.getItem(OFFLINE_STATE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function writePersistedOfflineLibraryJson(json: string): Promise<void> {
  try {
    window.localStorage.setItem(OFFLINE_STATE_STORAGE_KEY, json);
  } catch {
    // Ignora falha de storage
  }

  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('write_offline_library_state', { json });
  }
}

async function readBytesAsBlobUrl(
  localPath: string,
  fileNameHint?: string,
): Promise<string | null> {
  if (!isTauriRuntime() || !localPath) return null;

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const bytes = await invoke<number[]>('read_downloaded_track_bytes', {
      path: localPath,
    });
    if (!Array.isArray(bytes) || bytes.length < 1024) return null;

    const mimeType = inferMimeTypeFromFileName(fileNameHint || localPath);
    const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function getDownloadedAudioObjectUrl(
  track: CatalogTrack,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const key = getTrackKey(track);
  let index = readDownloadIndex();
  let record: DownloadedTrackRecord | undefined = index[key];

  if (!record && track.externalId) {
    record = Object.values(index).find(
      (item) => item.externalId === track.externalId,
    );
  }

  if (!record) {
    const fresh = await listDownloadedTracks();
    index = {};
    for (const item of fresh) {
      index[item.key] = item;
    }
    record =
      index[key] ??
      fresh.find(
        (item) =>
          (track.externalId && item.externalId === track.externalId) ||
          (item.title.toLowerCase() === track.title.toLowerCase() &&
            item.artist.toLowerCase() === track.artist.toLowerCase()),
      );
  }

  if (!record?.localPath || record.sizeBytes < 1024) return null;
  return readBytesAsBlobUrl(record.localPath, record.fileName || record.localPath);
}

async function evictIfNeeded(
  cache: Cache,
  meta: Record<string, CachedAudioMeta>,
  incomingBytes: number,
): Promise<void> {
  const entries = Object.values(meta);
  let totalBytes = entries.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);

  if (totalBytes + incomingBytes <= MAX_CACHE_BYTES) return;

  const sortedByOldest = [...entries].sort(
    (a, b) => (a.lastAccessedAt || a.cachedAt) - (b.lastAccessedAt || b.cachedAt),
  );

  for (const item of sortedByOldest) {
    if (totalBytes + incomingBytes <= MAX_CACHE_BYTES) break;
    await cache
      .delete(`https://listen.local/audio-cache/${encodeURIComponent(item.key)}`)
      .catch(() => {});
    totalBytes = Math.max(0, totalBytes - (item.sizeBytes || 0));
    delete meta[item.key];
  }
}

export async function getCachedAudioObjectUrl(
  track: CatalogTrack,
): Promise<string | null> {
  if (track.isLocal) return getDownloadedAudioObjectUrl(track);
  if (typeof window === 'undefined' || !('caches' in window)) return null;

  const key = getTrackKey(track);
  const meta = readCacheMeta();
  if (!meta[key]) return null;

  try {
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const cacheKeyUrl = `https://listen.local/audio-cache/${encodeURIComponent(key)}`;
    const match = await cache.match(cacheKeyUrl);
    if (!match) {
      delete meta[key];
      writeCacheMeta(meta);
      return null;
    }

    const blob = await match.blob();
    if (!blob || blob.size < 1024) {
      await cache.delete(cacheKeyUrl).catch(() => {});
      delete meta[key];
      writeCacheMeta(meta);
      return null;
    }

    meta[key] = {
      ...meta[key],
      sizeBytes: blob.size,
      lastAccessedAt: Date.now(),
    };
    writeCacheMeta(meta);

    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function getPlaybackAudioObjectUrl(
  track: CatalogTrack,
): Promise<{ url: string; fromLocalDisk: boolean } | null> {
  if (track.isLocal) {
    const raw = (track.streamUrl || '').trim();
    if (raw.startsWith('blob:')) {
      return { url: raw, fromLocalDisk: true };
    }
    const localBlobUrl = await getDownloadedAudioObjectUrl(track);
    return localBlobUrl ? { url: localBlobUrl, fromLocalDisk: true } : null;
  }

  const downloadedUrl = await getDownloadedAudioObjectUrl(track);
  if (downloadedUrl) {
    return { url: downloadedUrl, fromLocalDisk: true };
  }

  const cachedUrl = await getCachedAudioObjectUrl(track);
  if (cachedUrl) {
    return { url: cachedUrl, fromLocalDisk: false };
  }

  return null;
}

export async function cacheAudioFromStream(
  track: CatalogTrack,
  sourceUrl?: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (track.isLocal) return false;
  const targetUrl = resolveTrackDownloadUrl({
    externalId: track.externalId,
    streamUrl: sourceUrl || track.streamUrl || '',
  });
  if (!targetUrl) return false;
  if (typeof window === 'undefined' || !('caches' in window)) return false;

  const key = getTrackKey(track);

  return singleFlightByKey(audioCacheOperations, key, signal, async (sharedSignal) => {
    try {
      const cache = await window.caches.open(AUDIO_CACHE_NAME);
      const cacheKeyUrl = `https://listen.local/audio-cache/${encodeURIComponent(key)}`;
      const existing = await cache.match(cacheKeyUrl);
      if (existing) {
        const meta = readCacheMeta();
        if (meta[key]) return true;

        const cachedSize = Number(existing.headers.get('Content-Length'));
        if (cachedSize >= 1024) {
          const now = Date.now();
          meta[key] = {
            key,
            title: track.title,
            artist: track.artist,
            sizeBytes: cachedSize,
            cachedAt: now,
            lastAccessedAt: now,
          };
          await serializeCacheMutation(async () => {
            const latestMeta = readCacheMeta();
            latestMeta[key] = meta[key];
            writeCacheMeta(latestMeta);
          });
          return true;
        }
      }

      const res = await fetch(targetUrl, {
        signal: sharedSignal,
        cache: 'no-store',
      });
      if (!res.ok || sharedSignal.aborted) return false;

      const blob = await res.blob();
      if (!blob || blob.size < 1024 || sharedSignal.aborted) return false;

      return await serializeCacheMutation(async () => {
        if (sharedSignal.aborted) return false;

        const meta = readCacheMeta();
        const existing = await cache.match(cacheKeyUrl);
        if (existing) {
          const cachedSize = Number(existing.headers.get('Content-Length'));
          if (cachedSize >= 1024) {
            const now = Date.now();
            meta[key] = {
              key,
              title: track.title,
              artist: track.artist,
              sizeBytes: cachedSize,
              cachedAt: now,
              lastAccessedAt: now,
            };
            writeCacheMeta(meta);
            return true;
          }
        }

        await evictIfNeeded(cache, meta, blob.size);
        if (sharedSignal.aborted) return false;

        const contentType = blob.type || 'audio/mpeg';
        await cache.put(
          cacheKeyUrl,
          new Response(blob, {
            headers: {
              'Content-Type': contentType,
              'Content-Length': String(blob.size),
            },
          }),
        );

        const now = Date.now();
        meta[key] = {
          key,
          title: track.title,
          artist: track.artist,
          sizeBytes: blob.size,
          cachedAt: now,
          lastAccessedAt: now,
        };
        writeCacheMeta(meta);
        return true;
      });
    } catch {
      return false;
    }
  }).then((result) => result ?? false);
}

export function sanitizeDownloadFilename(title: string, artist: string): string {
  const base = `${artist} - ${title}`
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return `${base || 'faixa-listen'}.mp3`;
}

export async function cancelActiveTrackDownload(downloadId: string): Promise<boolean> {
  if (!isTauriRuntime() || !downloadId) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('cancel_track_download', { downloadId });
  } catch {
    return false;
  }
}

export async function downloadTrackToDevice(
  track: CatalogTrack,
  options?: {
    downloadId?: string;
    signal?: AbortSignal;
    subfolder?: string | null;
  },
): Promise<{
  mode: 'tauri' | 'browser';
  fileName: string;
  record?: DownloadedTrackRecord;
}> {
  const fileName = sanitizeDownloadFilename(track.title, track.artist);
  const downloadUrl = resolveTrackDownloadUrl(track);
  const downloadId =
    options?.downloadId ||
    `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (!downloadUrl) {
    throw new Error('URL de download indisponível para esta faixa.');
  }

  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const payload = {
      track: {
        downloadId,
        provider: track.provider,
        externalId: track.externalId,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationSeconds: track.durationSeconds,
        artworkUrl: track.artworkUrl,
        streamUrl: downloadUrl,
        fileName,
      },
    };
    const validateRecord = (
      record: DownloadedTrackRecord | null,
    ): DownloadedTrackRecord => {
      if (
        !record ||
        record.validated !== true ||
        !Number.isSafeInteger(record.sizeBytes) ||
        record.sizeBytes < 1024 ||
        record.key !== getTrackKey(track) ||
        record.provider !== track.provider ||
        record.externalId !== track.externalId ||
        !record.fileName?.trim() ||
        !record.localPath?.trim()
      ) {
        throw new Error('Arquivo de áudio inválido ou incompleto.');
      }
      return record;
    };

    let record: DownloadedTrackRecord;
    try {
      // Preferencial nesta máquina: yt-dlp + FFmpeg locais (IP residencial),
      // convertido para MP3 192 kbps pelo comando Rust dedicado.
      record = validateRecord(
        await invoke<DownloadedTrackRecord>('download_track_audio_local', {
          ...payload,
          subfolder: options?.subfolder ?? null,
        }),
      );
    } catch (localError) {
      const localFailure =
        localError instanceof Error ? localError.message : String(localError);
      // Cancelamento do usuário cancela de verdade: sem fallback silencioso.
      if (/cancelado/i.test(localFailure)) {
        throw localError;
      }
      try {
        record = validateRecord(
          await invoke<DownloadedTrackRecord>('download_track_audio', payload),
        );
      } catch (apiError) {
        const apiFailure =
          apiError instanceof Error ? apiError.message : String(apiError);
        throw new Error(
          `Download local falhou (${localFailure}); via API também falhou: ${apiFailure}`,
          { cause: apiError },
        );
      }
    }

    const index = readDownloadIndex();
    index[record.key] = record;
    writeDownloadIndex(index);

    return { mode: 'tauri', fileName: record.fileName, record };
  }

  let audioBlob: Blob;
  const cachedUrl = await getCachedAudioObjectUrl(track);

  try {
    const fetchUrl = cachedUrl || downloadUrl;
    const res = await fetch(fetchUrl, { signal: options?.signal });
    if (!res.ok) {
      throw new Error('Não foi possível baixar o arquivo de áudio.');
    }
    audioBlob = await res.blob();
  } finally {
    if (cachedUrl && cachedUrl.startsWith('blob:')) {
      URL.revokeObjectURL(cachedUrl);
    }
  }

  if (!audioBlob || audioBlob.size < 1024) {
    throw new Error('O fluxo de áudio retornado está vazio ou incompleto.');
  }

  const blobUrl = URL.createObjectURL(audioBlob);
  try {
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  }

  return { mode: 'browser', fileName };
}
