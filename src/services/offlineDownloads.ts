import {
  checkRemoteTrackAvailability,
  getTrackKey,
  type CatalogTrack,
  type PlaylistDetail,
  type RecommendedAlbum,
  type TrackAvailabilityResponse,
} from './listenApi';
import {
  cancelActiveTrackDownload,
  downloadedRecordToCatalogTrack,
  downloadTrackToDevice,
  isTauriRuntime,
  listDownloadedTracks,
  readPersistedOfflineLibraryJson,
  writePersistedOfflineLibraryJson,
  type DownloadedTrackRecord,
  type RustDownloadProgressEvent,
} from './mediaStorage';

export type TrackDownloadStatus =
  | 'queued'
  | 'downloading'
  | 'completed'
  | 'error'
  | 'cancelled';

export type DownloadErrorKind = 'unsupported' | 'technical';

export type CollectionKind = 'album' | 'playlist';

export type CollectionAggregateStatus =
  | 'queued'
  | 'downloading'
  | 'partial'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface TrackDownloadEntry {
  trackKey: string;
  downloadId: string;
  track: CatalogTrack;
  status: TrackDownloadStatus;
  percent: number | null;
  bytesReceived: number;
  totalBytes: number | null;
  errorMessage: string | null;
  errorKind?: DownloadErrorKind | null;
  record: DownloadedTrackRecord | null;
  updatedAt: number;
}

export interface OfflineCollectionEntry {
  id: string;
  kind: CollectionKind;
  title: string;
  subtitle: string;
  artworkUrl: string | null;
  trackKeys: string[];
  tracksByKey: Record<string, CatalogTrack>;
  updatedAt: number;
}

export interface CollectionProgressSummary {
  completedCount: number;
  totalCount: number;
  failedCount: number;
  activeCount: number;
  status: CollectionAggregateStatus;
  label: string;
}

export interface OfflineLibrarySnapshot {
  standaloneTrackKeys: string[];
  importedTracks: CatalogTrack[];
  trackEntries: Record<string, TrackDownloadEntry>;
  collections: Record<string, OfflineCollectionEntry>;
  downloadedRecords: Record<string, DownloadedTrackRecord>;
}

interface PersistedOfflineState {
  version: 1;
  standaloneTrackKeys: string[];
  trackEntries: Record<string, TrackDownloadEntry>;
  collections: Record<string, OfflineCollectionEntry>;
}

export interface DownloadEligibility {
  eligible: boolean;
  reason: string | null;
}

// Decisão de elegibilidade de download offline a partir da resposta da API.
// Contrato novo: a API declara explicitamente downloadAvailable/downloadReason
// (sem alterar modality, que segue governando a reprodução online).
// Fallback retrocompatível para APIs antigas sem o novo campo: faixa disponível
// via LICENSED STREAM ou YOUTUBE EMBED pode ser baixada pelo proxy de stream.
export function resolveDownloadEligibility(
  availability: TrackAvailabilityResponse | null,
): DownloadEligibility {
  if (!availability) {
    return {
      eligible: false,
      reason: 'A API não confirmou se esta faixa pode ser baixada offline.',
    };
  }

  if (typeof availability.downloadAvailable === 'boolean') {
    if (availability.downloadAvailable) {
      return { eligible: true, reason: null };
    }
    return {
      eligible: false,
      reason:
        availability.downloadReason ||
        availability.reason ||
        'A fonte atual não permite o download para reprodução offline.',
    };
  }

  const legacyEligible =
    availability.available &&
    (availability.modality === 'LICENSED STREAM' ||
      availability.modality === 'YOUTUBE EMBED');
  if (legacyEligible) {
    return { eligible: true, reason: null };
  }
  return {
    eligible: false,
    reason:
      availability.reason ||
      'A fonte atual não permite o download para reprodução offline.',
  };
}

const MAX_CONCURRENT_DOWNLOADS = 2;

function createDownloadId(trackKey: string): string {
  return `dl-${trackKey.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function getAlbumCollectionId(
  album: Pick<RecommendedAlbum, 'id' | 'title' | 'artist'>,
): string {
  const normArtist = (album.artist || 'artista').trim().toLowerCase();
  const normTitle = (album.title || 'album').trim().toLowerCase();
  return `album:${normArtist}::${normTitle}`;
}

export function getPlaylistCollectionId(playlistId: string): string {
  return `playlist:${playlistId.trim()}`;
}

export function computeCollectionSummary(
  collection: OfflineCollectionEntry,
  trackEntries: Record<string, TrackDownloadEntry>,
  downloadedRecords: Record<string, DownloadedTrackRecord>,
): CollectionProgressSummary {
  const uniqueKeys = Array.from(new Set(collection.trackKeys));
  const totalCount = uniqueKeys.length;
  let completedCount = 0;
  let failedCount = 0;
  let activeCount = 0;
  let cancelledCount = 0;

  for (const key of uniqueKeys) {
    const entry = trackEntries[key];
    const hasValidRecord = Boolean(
      downloadedRecords[key] && downloadedRecords[key].sizeBytes >= 1024,
    );

    if (entry?.status === 'completed' || hasValidRecord) {
      completedCount += 1;
    } else if (entry?.status === 'downloading' || entry?.status === 'queued') {
      activeCount += 1;
    } else if (entry?.status === 'error') {
      failedCount += 1;
    } else if (entry?.status === 'cancelled') {
      cancelledCount += 1;
    }
  }

  let status: CollectionAggregateStatus = 'queued';
  if (totalCount > 0 && completedCount === totalCount && activeCount === 0 && failedCount === 0) {
    status = 'completed';
  } else if (activeCount > 0) {
    status = 'downloading';
  } else if (completedCount > 0 && failedCount > 0) {
    status = 'partial';
  } else if (completedCount > 0) {
    status = 'partial';
  } else if (failedCount > 0) {
    status = 'error';
  } else if (cancelledCount > 0) {
    status = 'cancelled';
  }

  return {
    completedCount,
    totalCount,
    failedCount,
    activeCount,
    status,
    label: `${completedCount} de ${totalCount} músicas baixadas`,
  };
}

export class OfflineDownloadManager {
  private standaloneTrackKeys = new Set<string>();
  private importedTracks: CatalogTrack[] = [];
  private trackEntries = new Map<string, TrackDownloadEntry>();
  private collections = new Map<string, OfflineCollectionEntry>();
  private downloadedRecords = new Map<string, DownloadedTrackRecord>();

  private queueOrder: string[] = [];
  private activeDownloadIdsByKey = new Map<string, string>();
  private abortControllersByKey = new Map<string, AbortController>();
  private listeners = new Set<() => void>();
  private unlistenTauriEvent: (() => void) | null = null;
  private initialized = false;
  private persistTimer: number | null = null;

  private markTrackUnsupported(key: string, downloadId: string, message: string): void {
    const currentEntry = this.trackEntries.get(key);
    if (!currentEntry || currentEntry.downloadId !== downloadId || currentEntry.status === 'cancelled') {
      return;
    }
    this.trackEntries.set(key, {
      ...currentEntry,
      status: 'error',
      percent: null,
      errorMessage: message,
      errorKind: 'unsupported',
      record: null,
      updatedAt: Date.now(),
    });
    this.emitChange();
    this.schedulePersist();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer !== null) {
      window.clearTimeout(this.persistTimer);
    }
    this.persistTimer = window.setTimeout(() => {
      this.persistTimer = null;
      void this.persistNow();
    }, 180);
  }

  public async persistNow(): Promise<void> {
    const serializedTrackEntries: Record<string, TrackDownloadEntry> = {};
    for (const [k, v] of this.trackEntries.entries()) {
      serializedTrackEntries[k] = v;
    }
    const serializedCollections: Record<string, OfflineCollectionEntry> = {};
    for (const [k, v] of this.collections.entries()) {
      serializedCollections[k] = v;
    }

    const payload: PersistedOfflineState = {
      version: 1,
      standaloneTrackKeys: Array.from(this.standaloneTrackKeys),
      trackEntries: serializedTrackEntries,
      collections: serializedCollections,
    };

    await writePersistedOfflineLibraryJson(JSON.stringify(payload)).catch(() => {});
  }

  public getSnapshot(): OfflineLibrarySnapshot {
    const trackEntriesObj: Record<string, TrackDownloadEntry> = {};
    for (const [k, v] of this.trackEntries.entries()) {
      trackEntriesObj[k] = v;
    }
    const collectionsObj: Record<string, OfflineCollectionEntry> = {};
    for (const [k, v] of this.collections.entries()) {
      collectionsObj[k] = v;
    }
    const recordsObj: Record<string, DownloadedTrackRecord> = {};
    for (const [k, v] of this.downloadedRecords.entries()) {
      recordsObj[k] = v;
    }

    return {
      standaloneTrackKeys: Array.from(this.standaloneTrackKeys),
      importedTracks: [...this.importedTracks],
      trackEntries: trackEntriesObj,
      collections: collectionsObj,
      downloadedRecords: recordsObj,
    };
  }

  public isTrackAvailableOffline(track: CatalogTrack): boolean {
    if (track.isLocal && track.provider === 'local') {
      return Boolean(track.streamUrl);
    }
    const key = getTrackKey(track);
    const rec = this.downloadedRecords.get(key);
    const entry = this.trackEntries.get(key);
    return Boolean(
      rec &&
        rec.sizeBytes >= 1024 &&
        (!entry || entry.status === 'completed'),
    );
  }

  public getTrackEntry(trackOrKey: CatalogTrack | string): TrackDownloadEntry | null {
    const key = typeof trackOrKey === 'string' ? trackOrKey : getTrackKey(trackOrKey);
    return this.trackEntries.get(key) ?? null;
  }

  public async initialize(): Promise<void> {
    if (!this.unlistenTauriEvent && isTauriRuntime()) {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        this.unlistenTauriEvent = await listen<RustDownloadProgressEvent>(
          'listen-download-progress',
          (event) => {
            this.handleRustProgressEvent(event.payload);
          },
        );
      } catch {
        // Ignora erro de registro de evento
      }
    }

    const [diskRecords, rawPersisted] = await Promise.all([
      listDownloadedTracks(),
      readPersistedOfflineLibraryJson(),
    ]);

    this.downloadedRecords.clear();
    for (const rec of diskRecords) {
      if (rec.sizeBytes >= 1024) {
        this.downloadedRecords.set(rec.key, { ...rec, validated: true });
      }
    }

    this.trackEntries.clear();
    this.collections.clear();
    this.standaloneTrackKeys.clear();

    if (rawPersisted) {
      try {
        const parsed = JSON.parse(rawPersisted) as Partial<PersistedOfflineState>;
        if (Array.isArray(parsed.standaloneTrackKeys)) {
          for (const k of parsed.standaloneTrackKeys) {
            if (typeof k === 'string') this.standaloneTrackKeys.add(k);
          }
        }
        if (parsed.collections && typeof parsed.collections === 'object') {
          for (const [cid, col] of Object.entries(parsed.collections)) {
            if (col && Array.isArray(col.trackKeys)) {
              this.collections.set(cid, col);
            }
          }
        }
        if (parsed.trackEntries && typeof parsed.trackEntries === 'object') {
          for (const [key, rawEntry] of Object.entries(parsed.trackEntries)) {
            if (!rawEntry || !rawEntry.track) continue;
            const diskRec = this.downloadedRecords.get(key) ?? null;

            if (diskRec && diskRec.sizeBytes >= 1024) {
              this.trackEntries.set(key, {
                ...rawEntry,
                trackKey: key,
                status: 'completed',
                percent: 100,
                bytesReceived: diskRec.sizeBytes,
                totalBytes: diskRec.sizeBytes,
                errorMessage: null,
                record: diskRec,
                updatedAt: Date.now(),
              });
            } else if (
              rawEntry.status === 'downloading' ||
              rawEntry.status === 'queued'
            ) {
              this.trackEntries.set(key, {
                ...rawEntry,
                trackKey: key,
                status: 'error',
                percent: null,
                bytesReceived: 0,
                errorMessage:
                  'Download interrompido após fechamento do app. Clique para tentar novamente.',
                record: null,
                updatedAt: Date.now(),
              });
            } else {
              this.trackEntries.set(key, {
                ...rawEntry,
                trackKey: key,
                record: null,
              });
            }
          }
        }
      } catch {
        // Ignora JSON corrompido
      }
    }

    for (const [key, rec] of this.downloadedRecords.entries()) {
      if (!this.trackEntries.has(key)) {
        const asTrack = downloadedRecordToCatalogTrack(rec);
        this.trackEntries.set(key, {
          trackKey: key,
          downloadId: createDownloadId(key),
          track: asTrack,
          status: 'completed',
          percent: 100,
          bytesReceived: rec.sizeBytes,
          totalBytes: rec.sizeBytes,
          errorMessage: null,
          record: rec,
          updatedAt: rec.downloadedAt * 1000 || Date.now(),
        });
        this.standaloneTrackKeys.add(key);
      }
    }

    this.initialized = true;
    this.emitChange();
    this.schedulePersist();
  }

  public dispose(): void {
    if (this.unlistenTauriEvent) {
      this.unlistenTauriEvent();
      this.unlistenTauriEvent = null;
    }
    if (this.persistTimer !== null) {
      window.clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
  }

  public addImportedFiles(files: FileList): CatalogTrack[] {
    const imported: CatalogTrack[] = Array.from(files).map((file, index) => ({
      provider: 'local',
      externalId: `${file.name}-${file.size}-${Date.now()}-${index}`,
      title: file.name.replace(/\.[^/.]+$/, ''),
      artist: 'Arquivo Local',
      album: 'Biblioteca Local',
      durationSeconds: 0,
      artworkUrl: null,
      streamUrl: URL.createObjectURL(file),
      isLocal: true,
    }));

    if (imported.length === 0) return [];
    this.importedTracks = [...imported, ...this.importedTracks];
    this.emitChange();
    return imported;
  }

  private handleRustProgressEvent(ev: RustDownloadProgressEvent): void {
    const entry = this.trackEntries.get(ev.key);
    if (!entry) return;
    if (entry.downloadId !== ev.downloadId) return;

    if (ev.status === 'downloading') {
      this.trackEntries.set(ev.key, {
        ...entry,
        status: 'downloading',
        bytesReceived: ev.bytesReceived ?? entry.bytesReceived,
        totalBytes: ev.totalBytes ?? entry.totalBytes,
        percent:
          typeof ev.percent === 'number'
            ? ev.percent
            : ev.totalBytes && ev.totalBytes > 0
              ? Math.min(99, (ev.bytesReceived / ev.totalBytes) * 100)
              : entry.percent,
        errorMessage: null,
        updatedAt: Date.now(),
      });
      this.emitChange();
      return;
    }

    if (ev.status === 'completed' && ev.record && ev.record.sizeBytes >= 1024) {
      const validRec: DownloadedTrackRecord = { ...ev.record, validated: true };
      this.downloadedRecords.set(ev.key, validRec);
      this.trackEntries.set(ev.key, {
        ...entry,
        status: 'completed',
        percent: 100,
        bytesReceived: validRec.sizeBytes,
        totalBytes: validRec.sizeBytes,
        errorMessage: null,
        record: validRec,
        updatedAt: Date.now(),
      });
      this.emitChange();
      this.schedulePersist();
    }
  }

  private enqueueTrackKey(key: string, track: CatalogTrack, forceRestart = false): void {
    const existingRec = this.downloadedRecords.get(key);
    if (!forceRestart && existingRec && existingRec.sizeBytes >= 1024) {
      this.trackEntries.set(key, {
        trackKey: key,
        downloadId: this.trackEntries.get(key)?.downloadId || createDownloadId(key),
        track: { ...track, isLocal: false },
        status: 'completed',
        percent: 100,
        bytesReceived: existingRec.sizeBytes,
        totalBytes: existingRec.sizeBytes,
        errorMessage: null,
        record: existingRec,
        updatedAt: Date.now(),
      });
      this.emitChange();
      this.schedulePersist();
      return;
    }

    const activeId = this.activeDownloadIdsByKey.get(key);
    if (activeId && !forceRestart) {
      return;
    }

    const downloadId = createDownloadId(key);
    this.activeDownloadIdsByKey.set(key, downloadId);

    this.trackEntries.set(key, {
      trackKey: key,
      downloadId,
      track: { ...track, isLocal: false },
      status: 'queued',
      percent: 0,
      bytesReceived: 0,
      totalBytes: null,
      errorMessage: null,
      record: null,
      updatedAt: Date.now(),
    });

    if (!this.queueOrder.includes(key)) {
      this.queueOrder.push(key);
    }

    this.emitChange();
    this.schedulePersist();
    void this.drainQueue();
  }

  public enqueueStandaloneTrack(track: CatalogTrack, forceRestart = false): void {
    if (track.isLocal) return;
    const key = getTrackKey(track);
    this.standaloneTrackKeys.add(key);
    this.enqueueTrackKey(key, track, forceRestart);
  }

  public enqueueAlbum(album: RecommendedAlbum, retryFailedOnly = false): void {
    const tracks = Array.isArray(album.tracks)
      ? album.tracks.filter((t) => !t.isLocal)
      : [];
    if (tracks.length === 0) return;

    const collectionId = getAlbumCollectionId(album);
    const existing = this.collections.get(collectionId);
    const tracksByKey: Record<string, CatalogTrack> = {
      ...(existing?.tracksByKey ?? {}),
    };
    const trackKeys: string[] = [];

    for (const track of tracks) {
      const k = getTrackKey(track);
      trackKeys.push(k);
      tracksByKey[k] = { ...track, isLocal: false };
    }

    this.collections.set(collectionId, {
      id: collectionId,
      kind: 'album',
      title: album.title,
      subtitle: album.artist,
      artworkUrl: album.artworkUrl || null,
      trackKeys,
      tracksByKey,
      updatedAt: Date.now(),
    });

    for (const track of tracks) {
      const k = getTrackKey(track);
      const currentEntry = this.trackEntries.get(k);
      const hasRec = Boolean(this.downloadedRecords.get(k));

      if (retryFailedOnly) {
        if (!hasRec && (currentEntry?.status === 'error' || currentEntry?.status === 'cancelled')) {
          this.enqueueTrackKey(k, track, true);
        }
      } else if (!hasRec && currentEntry?.status !== 'downloading' && currentEntry?.status !== 'queued') {
        this.enqueueTrackKey(k, track, false);
      }
    }

    this.emitChange();
    this.schedulePersist();
  }

  public enqueuePlaylist(playlist: PlaylistDetail, retryFailedOnly = false): void {
    const tracks = Array.isArray(playlist.tracks)
      ? playlist.tracks.filter((t) => !t.isLocal)
      : [];
    if (tracks.length === 0) return;

    const collectionId = getPlaylistCollectionId(playlist.id);
    const existing = this.collections.get(collectionId);
    const tracksByKey: Record<string, CatalogTrack> = {
      ...(existing?.tracksByKey ?? {}),
    };
    const trackKeys: string[] = [];

    for (const track of tracks) {
      const k = getTrackKey(track);
      trackKeys.push(k);
      tracksByKey[k] = { ...track, isLocal: false };
    }

    this.collections.set(collectionId, {
      id: collectionId,
      kind: 'playlist',
      title: playlist.name,
      subtitle: `${tracks.length} ${tracks.length === 1 ? 'faixa' : 'faixas'}`,
      artworkUrl: tracks[0]?.artworkUrl ?? existing?.artworkUrl ?? null,
      trackKeys,
      tracksByKey,
      updatedAt: Date.now(),
    });

    for (const track of tracks) {
      const k = getTrackKey(track);
      const currentEntry = this.trackEntries.get(k);
      const hasRec = Boolean(this.downloadedRecords.get(k));

      if (retryFailedOnly) {
        if (!hasRec && (currentEntry?.status === 'error' || currentEntry?.status === 'cancelled')) {
          this.enqueueTrackKey(k, track, true);
        }
      } else if (!hasRec && currentEntry?.status !== 'downloading' && currentEntry?.status !== 'queued') {
        this.enqueueTrackKey(k, track, false);
      }
    }

    this.emitChange();
    this.schedulePersist();
  }

  public async cancelTrackDownload(trackOrKey: CatalogTrack | string): Promise<void> {
    const key = typeof trackOrKey === 'string' ? trackOrKey : getTrackKey(trackOrKey);
    const entry = this.trackEntries.get(key);
    if (!entry) return;

    this.queueOrder = this.queueOrder.filter((k) => k !== key);

    const controller = this.abortControllersByKey.get(key);
    if (controller) {
      controller.abort();
      this.abortControllersByKey.delete(key);
    }

    await cancelActiveTrackDownload(entry.downloadId).catch(() => {});
    this.activeDownloadIdsByKey.delete(key);

    this.trackEntries.set(key, {
      ...entry,
      status: 'cancelled',
      percent: null,
      bytesReceived: 0,
      errorMessage: 'Download cancelado.',
      record: null,
      updatedAt: Date.now(),
    });

    this.emitChange();
    this.schedulePersist();
    void this.drainQueue();
  }

  public async cancelCollectionDownloads(collectionId: string): Promise<void> {
    const col = this.collections.get(collectionId);
    if (!col) return;
    for (const key of col.trackKeys) {
      const entry = this.trackEntries.get(key);
      if (entry && (entry.status === 'queued' || entry.status === 'downloading')) {
        await this.cancelTrackDownload(key);
      }
    }
  }

  public retryFailedInCollection(collectionId: string): void {
    const col = this.collections.get(collectionId);
    if (!col) return;

    for (const key of col.trackKeys) {
      const track = col.tracksByKey[key];
      const entry = this.trackEntries.get(key);
      const hasRec = Boolean(this.downloadedRecords.get(key));
      if (
        track &&
        !hasRec &&
        (entry?.status === 'error' || entry?.status === 'cancelled')
      ) {
        this.enqueueTrackKey(key, track, true);
      }
    }
  }

  private async drainQueue(): Promise<void> {
    while (this.queueOrder.length > 0) {
      const runningCount = Array.from(this.trackEntries.values()).filter(
        (e) => e.status === 'downloading',
      ).length;

      if (runningCount >= MAX_CONCURRENT_DOWNLOADS) {
        break;
      }

      const nextKey = this.queueOrder.shift();
      if (!nextKey) break;

      const entry = this.trackEntries.get(nextKey);
      if (!entry || entry.status !== 'queued') continue;

      const controller = new AbortController();
      this.abortControllersByKey.set(nextKey, controller);

      this.trackEntries.set(nextKey, {
        ...entry,
        status: 'downloading',
        percent: entry.percent ?? 0,
        errorMessage: null,
        updatedAt: Date.now(),
      });
      this.emitChange();

      void this.executeSingleDownload(
        nextKey,
        entry.downloadId,
        entry.track,
        controller.signal,
      );
    }
  }

  private async executeSingleDownload(
    key: string,
    downloadId: string,
    track: CatalogTrack,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      const availability = await checkRemoteTrackAvailability(track, signal);
      if (signal.aborted) return;

      if (!availability) {
        throw new Error('A API não confirmou se esta faixa pode ser baixada offline.');
      }
      const eligibility = resolveDownloadEligibility(availability);
      if (!eligibility.eligible) {
        this.markTrackUnsupported(
          key,
          downloadId,
          eligibility.reason ||
            'A fonte atual não permite o download para reprodução offline.',
        );
        return;
      }

      const collection = [...this.collections.values()].find((candidate) =>
        candidate.trackKeys.includes(key),
      );
      const result = await downloadTrackToDevice(track, {
        downloadId,
        signal,
        subfolder: collection?.title ?? null,
      });

      const currentEntry = this.trackEntries.get(key);
      if (!currentEntry || currentEntry.downloadId !== downloadId) {
        return;
      }

      if (currentEntry.status === 'cancelled') {
        return;
      }

      if (result.record && result.record.sizeBytes >= 1024) {
        const validRec: DownloadedTrackRecord = {
          ...result.record,
          validated: true,
        };
        this.downloadedRecords.set(key, validRec);
        this.trackEntries.set(key, {
          ...currentEntry,
          status: 'completed',
          percent: 100,
          bytesReceived: validRec.sizeBytes,
          totalBytes: validRec.sizeBytes,
          errorMessage: null,
          errorKind: null,
          record: validRec,
          updatedAt: Date.now(),
        });
      } else {
        this.trackEntries.set(key, {
          ...currentEntry,
          status: 'completed',
          percent: 100,
          errorMessage: null,
          errorKind: null,
          updatedAt: Date.now(),
        });
      }

      this.emitChange();
      this.schedulePersist();
    } catch (err) {
      const currentEntry = this.trackEntries.get(key);
      if (!currentEntry || currentEntry.downloadId !== downloadId) {
        return;
      }

      if (signal.aborted || currentEntry.status === 'cancelled') {
        this.trackEntries.set(key, {
          ...currentEntry,
          status: 'cancelled',
          percent: null,
          bytesReceived: 0,
          errorMessage: 'Download cancelado.',
          record: null,
          updatedAt: Date.now(),
        });
      } else {
        this.trackEntries.set(key, {
          ...currentEntry,
          status: 'error',
          percent: null,
          errorMessage:
            err instanceof Error ? err.message : 'Falha ao baixar faixa.',
          errorKind: 'technical',
          record: null,
          updatedAt: Date.now(),
        });
      }

      this.emitChange();
      this.schedulePersist();
    } finally {
      this.abortControllersByKey.delete(key);
      if (this.trackEntries.get(key)?.downloadId === downloadId) {
        this.activeDownloadIdsByKey.delete(key);
      }
      void this.drainQueue();
    }
  }

  public isInitialized(): boolean {
    return this.initialized;
  }
}

export const offlineDownloadManager = new OfflineDownloadManager();
